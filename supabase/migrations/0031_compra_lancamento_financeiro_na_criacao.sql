-- O lançamento financeiro de uma compra não depende mais de "receber": se
-- for à vista, o pagamento é registrado na hora que a compra é criada
-- (gera contas_pagar já como 'pago' + a movimentação financeira, igual
-- uma baixa manual); se for a prazo, a(s) conta(s) a pagar pendente(s) já
-- nascem na criação, com vencimento normal. "Receber compra" passa a
-- cuidar só do estoque (entrada + atualização de custo/preço).
--
-- `criar_compra` substitui a criação direta via supabase-js em
-- src/server/actions/compras/compras.ts — compra, itens e lançamento
-- financeiro acontecem numa transação só.
create or replace function public.criar_compra(
  p_fornecedor_id uuid,
  p_itens jsonb,
  p_observacao text,
  p_forma_pagamento text,
  p_vencimento_pagamento date,
  p_parcelas integer,
  p_valor_frete numeric,
  p_conta_financeira_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_fornecedor_nome text;
  v_descricao text;
  v_compra_id uuid;
  v_item jsonb;
  v_total numeric := 0;
  v_valor_parcela numeric;
  v_resto numeric;
  v_i integer;
  v_conta_pagar_id uuid;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente', 'estoquista') then
    raise exception 'Sem permissão para criar compras';
  end if;

  if p_forma_pagamento = 'a_vista' and p_conta_financeira_id is null then
    raise exception 'Selecione a conta financeira usada no pagamento';
  end if;
  if p_forma_pagamento = 'a_prazo' and p_vencimento_pagamento is null then
    raise exception 'Informe o vencimento da compra a prazo';
  end if;
  if jsonb_array_length(p_itens) = 0 then
    raise exception 'Adicione ao menos um item';
  end if;

  select nome into v_fornecedor_nome from public.fornecedores where id = p_fornecedor_id;
  if v_fornecedor_nome is null then
    raise exception 'Fornecedor não encontrado';
  end if;
  v_descricao := 'Compra de ' || v_fornecedor_nome;

  insert into public.compras
    (fornecedor_id, observacao, forma_pagamento, vencimento_pagamento, parcelas, valor_frete, user_id)
  values (
    p_fornecedor_id, p_observacao, p_forma_pagamento, p_vencimento_pagamento,
    coalesce(p_parcelas, 1), coalesce(p_valor_frete, 0), v_user_id
  )
  returning id into v_compra_id;

  for v_item in select * from jsonb_array_elements(p_itens)
  loop
    if not exists (select 1 from public.produto_variantes where id = (v_item ->> 'variante_id')::uuid) then
      raise exception 'Um dos produtos selecionados não existe mais (pode ter sido excluído). Atualize a página e selecione de novo.';
    end if;

    insert into public.itens_compra (compra_id, variante_id, quantidade, custo_unitario)
    values (
      v_compra_id,
      (v_item ->> 'variante_id')::uuid,
      (v_item ->> 'quantidade')::integer,
      (v_item ->> 'custo_unitario')::numeric
    );

    v_total := v_total + (v_item ->> 'quantidade')::integer * (v_item ->> 'custo_unitario')::numeric;
  end loop;

  v_total := v_total + coalesce(p_valor_frete, 0);

  if p_forma_pagamento = 'a_vista' then
    insert into public.contas_pagar
      (descricao, categoria, valor, vencimento, status, compra_id, fornecedor_id, conta_financeira_id, pago_em, user_id)
    values (
      v_descricao, 'fornecedor', v_total, current_date, 'pago',
      v_compra_id, p_fornecedor_id, p_conta_financeira_id, now(), v_user_id
    )
    returning id into v_conta_pagar_id;

    insert into public.movimentacoes_financeiras
      (conta_id, tipo, categoria, valor, descricao, conta_pagar_id, user_id)
    values (p_conta_financeira_id, 'saida', 'pagamento', v_total, v_descricao, v_conta_pagar_id, v_user_id);
  else
    v_valor_parcela := round(v_total / coalesce(p_parcelas, 1), 2);
    v_resto := round(v_total - (v_valor_parcela * coalesce(p_parcelas, 1)), 2);

    for v_i in 1..coalesce(p_parcelas, 1) loop
      insert into public.contas_pagar (descricao, categoria, valor, vencimento, compra_id, fornecedor_id, user_id)
      values (
        v_descricao ||
          case when p_parcelas > 1 then ' - Parcela ' || v_i || '/' || p_parcelas else '' end,
        'fornecedor',
        v_valor_parcela + case when v_i = p_parcelas then v_resto else 0 end,
        (p_vencimento_pagamento + ((v_i - 1) * interval '30 days'))::date,
        v_compra_id,
        p_fornecedor_id,
        v_user_id
      );
    end loop;
  end if;

  insert into public.audit_logs (user_id, action, entity, entity_id)
  values (v_user_id, 'create', 'compras', v_compra_id::text);

  return v_compra_id;
end;
$$;

grant execute on function public.criar_compra(uuid, jsonb, text, text, date, integer, numeric, uuid) to authenticated;

-- Cancelar uma compra (só é possível em rascunho, antes de receber o
-- estoque) agora também desfaz o que já tiver sido lançado no financeiro:
-- conta a pagar pendente é cancelada direto; se já tinha sido paga à
-- vista, estorna o lançamento (devolve o saldo da conta) antes de
-- cancelar.
create or replace function public.cancelar_compra(p_compra_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_compra record;
  v_conta record;
  v_fin record;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente', 'estoquista') then
    raise exception 'Sem permissão para cancelar compras';
  end if;

  select * into v_compra from public.compras where id = p_compra_id and status = 'rascunho' for update;
  if v_compra.id is null then
    raise exception 'Compra não encontrada ou já recebida/cancelada';
  end if;

  for v_conta in
    select * from public.contas_pagar where compra_id = p_compra_id and status <> 'cancelado'
  loop
    if v_conta.status = 'pago' then
      select * into v_fin
        from public.movimentacoes_financeiras
        where conta_pagar_id = v_conta.id and estorno_de_id is null
        order by created_at desc limit 1;

      if v_fin.id is not null then
        insert into public.movimentacoes_financeiras
          (conta_id, tipo, categoria, valor, descricao, conta_pagar_id, estorno_de_id, autorizado_por, user_id)
        values (
          v_fin.conta_id, 'entrada', 'pagamento', v_fin.valor,
          'Estorno: compra cancelada — ' || v_fin.descricao,
          v_conta.id, v_fin.id, v_user_id, v_user_id
        );
      end if;
    end if;

    update public.contas_pagar set status = 'cancelado' where id = v_conta.id;
  end loop;

  update public.compras set status = 'cancelada' where id = p_compra_id;

  insert into public.audit_logs (user_id, action, entity, entity_id)
  values (v_user_id, 'cancelar', 'compras', p_compra_id::text);
end;
$$;

grant execute on function public.cancelar_compra(uuid) to authenticated;

-- receber_compra agora só cuida de estoque (entrada + custo/preço) — o
-- lançamento financeiro já aconteceu na criação da compra (criar_compra).
create or replace function public.receber_compra(p_compra_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item record;
  v_user_id uuid := auth.uid();
  v_compra record;
  v_fornecedor_nome text;
  v_descricao text;
  v_margem numeric;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente', 'estoquista') then
    raise exception 'Sem permissão para receber compras';
  end if;

  select * into v_compra from public.compras where id = p_compra_id for update;
  if v_compra.id is null then
    raise exception 'Compra não encontrada';
  end if;
  if v_compra.status <> 'rascunho' then
    raise exception 'Compra já foi recebida ou cancelada';
  end if;

  if not exists (select 1 from public.itens_compra where compra_id = p_compra_id) then
    raise exception 'Compra sem itens';
  end if;

  select nome into v_fornecedor_nome from public.fornecedores where id = v_compra.fornecedor_id;
  v_descricao := 'Compra de ' || coalesce(v_fornecedor_nome, 'fornecedor');

  select coalesce(margem_padrao_preco_venda, 150) into v_margem
    from public.configuracoes_empresa limit 1;
  v_margem := coalesce(v_margem, 150);

  for v_item in
    select variante_id, quantidade, custo_unitario
      from public.itens_compra where compra_id = p_compra_id
  loop
    insert into public.movimentacoes_estoque (variante_id, tipo, quantidade, motivo, origem, user_id)
    values (v_item.variante_id, 'entrada', v_item.quantidade, v_descricao, 'compra', v_user_id);

    update public.produto_variantes
    set custo = v_item.custo_unitario,
        preco_venda = case
          when preco_venda = 0 then round(v_item.custo_unitario * (1 + v_margem / 100), 2)
          else preco_venda
        end
    where id = v_item.variante_id;
  end loop;

  update public.compras
  set status = 'recebida', recebida_em = now(), recebida_por = v_user_id
  where id = p_compra_id;

  insert into public.audit_logs (user_id, action, entity, entity_id)
  values (v_user_id, 'receber', 'compras', p_compra_id::text);
end;
$$;

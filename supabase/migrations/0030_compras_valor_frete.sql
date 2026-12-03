-- Valor do frete da nota/pedido, informado na criação da compra (manual ou
-- importada). Entra no total que gera a conta a pagar ao receber a compra,
-- pra bater com o valor total da nota (produtos + frete), não só os itens.
alter table public.compras
  add column valor_frete numeric(12, 2) not null default 0 check (valor_frete >= 0);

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
  v_total numeric := 0;
  v_valor_parcela numeric;
  v_resto numeric;
  v_i integer;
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
    select variante_id, quantidade, custo_unitario, subtotal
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

    v_total := v_total + v_item.subtotal;
  end loop;

  v_total := v_total + coalesce(v_compra.valor_frete, 0);

  update public.compras
  set status = 'recebida', recebida_em = now(), recebida_por = v_user_id
  where id = p_compra_id;

  if v_compra.forma_pagamento = 'a_prazo' then
    if v_compra.vencimento_pagamento is null then
      raise exception 'Compra a prazo precisa de vencimento para gerar a conta a pagar';
    end if;

    v_valor_parcela := round(v_total / v_compra.parcelas, 2);
    v_resto := round(v_total - (v_valor_parcela * v_compra.parcelas), 2);

    for v_i in 1..v_compra.parcelas loop
      insert into public.contas_pagar (descricao, categoria, valor, vencimento, compra_id, fornecedor_id, user_id)
      values (
        v_descricao ||
          case when v_compra.parcelas > 1 then ' - Parcela ' || v_i || '/' || v_compra.parcelas else '' end,
        'fornecedor',
        v_valor_parcela + case when v_i = v_compra.parcelas then v_resto else 0 end,
        (v_compra.vencimento_pagamento + ((v_i - 1) * interval '30 days'))::date,
        p_compra_id,
        v_compra.fornecedor_id,
        v_user_id
      );
    end loop;
  end if;

  insert into public.audit_logs (user_id, action, entity, entity_id)
  values (v_user_id, 'receber', 'compras', p_compra_id::text);
end;
$$;

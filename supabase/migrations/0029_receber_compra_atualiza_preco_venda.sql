-- Ao receber uma compra, além de atualizar o custo da variação (já fazia
-- isso), agora também calcula um preço de venda padrão quando a variação
-- ainda não tem preço nenhum definido (preco_venda = 0) — caso de produtos
-- cadastrados só com código interno/categoria/marca antes da primeira
-- compra. Produtos que já têm preço definido (por essa mesma regra ou
-- editado manualmente) nunca são sobrescritos por uma compra seguinte.
-- A margem usada vem de configuracoes_empresa.margem_padrao_preco_venda
-- (percentual configurável em Configurações > Geral).
alter table public.configuracoes_empresa
  add column margem_padrao_preco_venda numeric not null default 150;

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

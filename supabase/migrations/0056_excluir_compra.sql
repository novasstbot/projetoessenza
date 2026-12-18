-- Exclusão definitiva de compra (diferente de cancelar, que só marca status
-- e estorna o pagamento mantendo tudo no banco). Remove a compra, os itens
-- e o lançamento financeiro por completo; reverte o estoque já recebido.
--
-- Se o lote dessa compra ainda existe (compra recebida depois da 0032),
-- só o que ainda estava disponível (quantidade_restante) é retirado — o
-- que já foi vendido continua vendido, sem mexer no histórico da venda.
-- Isso nunca pode deixar o saldo negativo, pois quantidade_restante nunca
-- passa do que está realmente disponível.
--
-- Para compras antigas recebidas antes da 0032 (sem lote associado), não
-- há como saber com precisão quanto já foi vendido — nesse caso a retirada
-- é limitada ao saldo atual da variação (nunca deixa negativo, só zera).
-- resumo_exclusao_compra é chamado pela UI antes, pra avisar quando isso
-- vai acontecer.

create or replace function public.resumo_exclusao_compra(p_compra_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_valor_financeiro numeric;
  v_itens jsonb := '[]'::jsonb;
  v_item record;
  v_lote_restante integer;
  v_saldo_atual integer;
  v_quantidade_remover integer;
  v_negativo boolean;
begin
  if auth.uid() is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para excluir compras';
  end if;

  if not exists (select 1 from public.compras where id = p_compra_id) then
    raise exception 'Compra não encontrada';
  end if;

  select coalesce(sum(valor), 0) into v_valor_financeiro
    from public.contas_pagar where compra_id = p_compra_id;

  for v_item in
    select ic.variante_id, sum(ic.quantidade)::integer as quantidade, p.nome as produto_nome
    from public.itens_compra ic
    join public.produto_variantes pv on pv.id = ic.variante_id
    join public.produtos p on p.id = pv.produto_id
    where ic.compra_id = p_compra_id
    group by ic.variante_id, p.nome
  loop
    select quantidade_restante into v_lote_restante
      from public.lotes_estoque
      where compra_id = p_compra_id and variante_id = v_item.variante_id
      limit 1;

    select coalesce(quantidade_atual, 0) into v_saldo_atual
      from public.estoque_atual where variante_id = v_item.variante_id;

    if v_lote_restante is not null then
      v_quantidade_remover := v_lote_restante;
      v_negativo := false;
    else
      v_quantidade_remover := least(v_item.quantidade, greatest(v_saldo_atual, 0));
      v_negativo := v_item.quantidade > v_saldo_atual;
    end if;

    v_itens := v_itens || jsonb_build_array(jsonb_build_object(
      'produtoNome', v_item.produto_nome,
      'quantidadeRemover', v_quantidade_remover,
      'ficariaNegativo', v_negativo
    ));
  end loop;

  return jsonb_build_object('valorFinanceiro', v_valor_financeiro, 'itens', v_itens);
end;
$$;

grant execute on function public.resumo_exclusao_compra(uuid) to authenticated;

create or replace function public.excluir_compra(p_compra_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_item record;
  v_lote record;
  v_saldo_atual integer;
  v_quantidade_remover integer;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para excluir compras';
  end if;

  if not exists (select 1 from public.compras where id = p_compra_id) then
    raise exception 'Compra não encontrada';
  end if;

  for v_item in
    select ic.variante_id, sum(ic.quantidade)::integer as quantidade
    from public.itens_compra ic
    where ic.compra_id = p_compra_id
    group by ic.variante_id
  loop
    select * into v_lote
      from public.lotes_estoque
      where compra_id = p_compra_id and variante_id = v_item.variante_id
      limit 1;

    if v_lote.id is not null then
      -- Desvincula o lote da compra (que está prestes a ser excluída) sem
      -- apagá-lo — itens_venda_lotes de vendas já concluídas continuam
      -- apontando pra ele normalmente.
      update public.lotes_estoque set compra_id = null, quantidade_restante = 0 where id = v_lote.id;

      if v_lote.quantidade_restante > 0 then
        insert into public.movimentacoes_estoque (variante_id, tipo, quantidade, motivo, origem, user_id)
        values (v_item.variante_id, 'saida', v_lote.quantidade_restante, 'Compra excluída', 'ajuste_inventario', v_user_id);

        perform public.sincronizar_preco_custo_vigente(v_item.variante_id);
      end if;
    else
      select coalesce(quantidade_atual, 0) into v_saldo_atual
        from public.estoque_atual where variante_id = v_item.variante_id;

      v_quantidade_remover := least(v_item.quantidade, greatest(v_saldo_atual, 0));

      if v_quantidade_remover > 0 then
        insert into public.movimentacoes_estoque (variante_id, tipo, quantidade, motivo, origem, user_id)
        values (v_item.variante_id, 'saida', v_quantidade_remover, 'Compra excluída', 'ajuste_inventario', v_user_id);
      end if;
    end if;
  end loop;

  delete from public.movimentacoes_financeiras where conta_pagar_id in (
    select id from public.contas_pagar where compra_id = p_compra_id
  );
  delete from public.contas_pagar where compra_id = p_compra_id;
  delete from public.itens_compra where compra_id = p_compra_id;
  delete from public.compras where id = p_compra_id;

  insert into public.audit_logs (user_id, action, entity, entity_id)
  values (v_user_id, 'delete', 'compras', p_compra_id::text);
end;
$$;

grant execute on function public.excluir_compra(uuid) to authenticated;

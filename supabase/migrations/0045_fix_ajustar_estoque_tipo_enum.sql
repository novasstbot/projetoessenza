-- Corrige bug em ajustar_estoque (migration 0032): p_tipo é text e estava
-- sendo inserido direto na coluna tipo, que é enum (movimentacao_tipo).
-- Postgres só converte literal pra enum implicitamente, não variável text
-- — daí o erro "column tipo is of type movimentacao_tipo but expression
-- is of type text" ao usar "Nova movimentação" no Estoque. Resto da
-- função idêntico ao de 0032.
create or replace function public.ajustar_estoque(
  p_variante_id uuid,
  p_tipo text,
  p_quantidade integer,
  p_motivo text,
  p_origem text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_variante record;
  v_estoque_atual integer;
  v_movimentacao_id uuid;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente', 'estoquista') then
    raise exception 'Sem permissão para ajustar estoque';
  end if;
  if p_tipo not in ('entrada', 'saida') then
    raise exception 'Tipo de movimentação inválido';
  end if;
  if p_quantidade <= 0 then
    raise exception 'Quantidade deve ser maior que zero';
  end if;

  select custo, preco_venda into v_variante from public.produto_variantes where id = p_variante_id;
  if v_variante is null then
    raise exception 'Produto não encontrado';
  end if;

  if p_tipo = 'saida' then
    select coalesce(sum(case when tipo = 'entrada' then quantidade else -quantidade end), 0)
      into v_estoque_atual
      from public.movimentacoes_estoque
      where variante_id = p_variante_id;

    if p_quantidade > v_estoque_atual then
      raise exception 'Estoque insuficiente (disponível: %)', v_estoque_atual;
    end if;

    perform public.consumir_estoque_fifo(p_variante_id, p_quantidade);
  else
    insert into public.lotes_estoque
      (variante_id, custo_unitario, preco_venda, quantidade_inicial, quantidade_restante)
    values (p_variante_id, v_variante.custo, v_variante.preco_venda, p_quantidade, p_quantidade);
  end if;

  insert into public.movimentacoes_estoque (variante_id, tipo, quantidade, motivo, origem, user_id)
  values (p_variante_id, p_tipo::public.movimentacao_tipo, p_quantidade, p_motivo, p_origem, v_user_id)
  returning id into v_movimentacao_id;

  perform public.sincronizar_preco_custo_vigente(p_variante_id);

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, p_tipo, 'movimentacoes_estoque', v_movimentacao_id::text,
    jsonb_build_object('variante_id', p_variante_id, 'quantidade', p_quantidade));

  return v_movimentacao_id;
end;
$$;

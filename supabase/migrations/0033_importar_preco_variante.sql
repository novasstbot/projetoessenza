-- Importação de lista de preços (CSV): diferente de ajustar_preco_vigente
-- (que só corrige o lote vigente), aqui o preço novo precisa valer pra TODO
-- lote ainda ativo da variação — senão, quando o lote vigente esgotar, o
-- preço "voltaria" sozinho pro valor antigo do próximo lote em fila.
-- custo_unitario de cada lote não é tocado: isso é só reajuste de preço de
-- venda, não um evento de compra.
create or replace function public.importar_preco_variante(
  p_variante_id uuid,
  p_preco_venda numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para editar produtos';
  end if;

  if p_preco_venda is null or p_preco_venda <= 0 then
    raise exception 'Preço de venda inválido';
  end if;

  update public.lotes_estoque
  set preco_venda = p_preco_venda
  where variante_id = p_variante_id and quantidade_restante > 0;

  update public.produto_variantes
  set preco_venda = p_preco_venda
  where id = p_variante_id;
end;
$$;

grant execute on function public.importar_preco_variante(uuid, numeric) to authenticated;

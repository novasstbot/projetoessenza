-- Exclusão definitiva de produto (diferente de inativar, que só esconde do
-- catálogo mantendo tudo no banco). Só remove o produto e seu estoque — os
-- valores já lançados em vendas/compras (financeiro, recebíveis, total da
-- compra) nunca são alterados, pois ficam fora de itens_venda/itens_compra.
-- A confirmação com os vínculos (vendas/compras/estoque) é responsabilidade
-- da UI, que chama primeiro uma leitura comum e só então esta função.

create or replace function public.excluir_produto(p_produto_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para excluir produtos';
  end if;

  if not exists (select 1 from public.produtos where id = p_produto_id) then
    raise exception 'Produto não encontrado';
  end if;

  delete from public.lotes_estoque
  where variante_id in (select id from public.produto_variantes where produto_id = p_produto_id);

  delete from public.movimentacoes_estoque
  where variante_id in (select id from public.produto_variantes where produto_id = p_produto_id);

  delete from public.itens_venda
  where variante_id in (select id from public.produto_variantes where produto_id = p_produto_id);

  delete from public.itens_compra
  where variante_id in (select id from public.produto_variantes where produto_id = p_produto_id);

  -- produto_codigos_barra, produto_variante_atributos e variante_imagens
  -- saem em cascata junto com a variação; produto_imagens em cascata com o
  -- produto logo abaixo.
  delete from public.produto_variantes where produto_id = p_produto_id;

  delete from public.produtos where id = p_produto_id;

  insert into public.audit_logs (user_id, action, entity, entity_id)
  values (v_user_id, 'delete', 'produtos', p_produto_id::text);
end;
$$;

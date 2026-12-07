-- Importação de custo via planilha, espelhando importar_preco_variante
-- (0033): custo também precisa valer pra todo lote ainda ativo da
-- variação, senão volta sozinho pro valor antigo quando o lote vigente
-- esgotar (sincronizar_preco_custo_vigente releria o lote na próxima
-- depleção e desfaria o ajuste manual).
create or replace function public.importar_custo_variante(
  p_variante_id uuid,
  p_custo numeric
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

  if p_custo is null or p_custo < 0 then
    raise exception 'Custo inválido';
  end if;

  update public.lotes_estoque
  set custo_unitario = p_custo
  where variante_id = p_variante_id and quantidade_restante > 0;

  update public.produto_variantes
  set custo = p_custo
  where id = p_variante_id;
end;
$$;

grant execute on function public.importar_custo_variante(uuid, numeric) to authenticated;

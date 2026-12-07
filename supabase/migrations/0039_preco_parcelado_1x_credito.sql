-- O "preço à vista" (preco_venda) vira especificamente Pix/Dinheiro na UI.
-- Crédito agora tem sua própria faixa, começando em 1x (sem juros, mas
-- ainda assim um valor que pode ser diferente do Pix/Dinheiro) até 10x —
-- por isso o parcela 1 passa a ser uma chave válida em precos_parcelados,
-- junto dos 2 a 10 que já existiam.

create or replace function public.atualizar_preco_parcelado(
  p_variante_id uuid,
  p_parcela integer,
  p_valor numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para alterar preço parcelado';
  end if;

  if p_parcela < 1 or p_parcela > 10 then
    raise exception 'Parcela inválida';
  end if;

  update public.produto_variantes
  set precos_parcelados = case
    when p_valor is null then precos_parcelados - p_parcela::text
    else jsonb_set(precos_parcelados, array[p_parcela::text], to_jsonb(p_valor), true)
  end
  where id = p_variante_id;
end;
$$;

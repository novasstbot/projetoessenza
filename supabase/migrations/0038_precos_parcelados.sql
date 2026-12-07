-- Preço parcelado manual por variação: de 2 a 10 parcelas, cada uma com
-- um valor final definido à mão pelo admin/gerente (não é calculado com
-- juros automaticamente). Guardado como jsonb (chave = número de parcelas
-- em texto, valor = preço) em vez de 9 colunas, já que o conjunto de
-- parcelas é esparso (pode faltar configurar algumas) e sempre lido/escrito
-- por inteiro.

alter table public.produto_variantes
  add column if not exists precos_parcelados jsonb not null default '{}'::jsonb;

-- Mutação sempre via função security definer (como o resto do projeto)
-- pra evitar condição de corrida entre duas células sendo salvas quase
-- juntas (um update direto client-side teria que ler, mesclar e escrever
-- de volta o jsonb inteiro).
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

  if p_parcela < 2 or p_parcela > 10 then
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

grant execute on function public.atualizar_preco_parcelado(uuid, integer, numeric) to authenticated;

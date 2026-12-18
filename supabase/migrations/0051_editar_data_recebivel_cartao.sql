-- Faltava: (1) dar baixa/marcar divergência/antecipar num recebível direto
-- pela aba "Completo" do Financeiro (só existia na aba Recebíveis), e (2)
-- qualquer jeito de editar a data prevista de um recebível (ex.: corrigir
-- uma previsão calculada errada). Só permite editar enquanto ainda não foi
-- totalmente recebido nem marcado como divergente — depois disso vira
-- histórico.

create or replace function public.atualizar_recebivel_cartao(
  p_recebivel_id uuid, p_data_prevista_recebimento date
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para editar recebíveis';
  end if;
  if not exists (
    select 1 from public.recebiveis_cartao
    where id = p_recebivel_id and situacao in ('pendente', 'recebido_parcial')
  ) then
    raise exception 'Recebível não encontrado ou já foi recebido/divergente';
  end if;

  update public.recebiveis_cartao
  set data_prevista_recebimento = p_data_prevista_recebimento
  where id = p_recebivel_id;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (
    v_user_id, 'update', 'recebiveis_cartao', p_recebivel_id::text,
    jsonb_build_object('data_prevista_recebimento', p_data_prevista_recebimento)
  );
end;
$$;

grant execute on function public.atualizar_recebivel_cartao(uuid, date) to authenticated;

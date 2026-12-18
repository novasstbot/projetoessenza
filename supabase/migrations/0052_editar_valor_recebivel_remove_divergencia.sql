-- Usuário achou confuso ter uma ação "Divergência" separada (só marca um
-- texto, não mexe em valor/data) quando "Editar" já existia pra data. Decisão:
-- Editar passa a cobrir valor E data, sempre com motivo obrigatório (fica no
-- audit log) — cobre o caso de "o valor vai ser diferente do previsto" sem
-- precisar de uma ação própria. "Divergência" (marcar_recebivel_divergente)
-- não é mais chamada pela UI; a função fica no banco sem uso (histórico de
-- recebíveis já marcados como divergente no passado continua válido).

drop function if exists public.atualizar_recebivel_cartao(uuid, date);

create function public.atualizar_recebivel_cartao(
  p_recebivel_id uuid, p_data_prevista_recebimento date, p_valor_liquido numeric, p_motivo text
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
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo da edição';
  end if;
  if p_valor_liquido < 0 then
    raise exception 'Valor não pode ser negativo';
  end if;
  if not exists (
    select 1 from public.recebiveis_cartao
    where id = p_recebivel_id and situacao in ('pendente', 'recebido_parcial')
  ) then
    raise exception 'Recebível não encontrado ou já foi recebido/divergente';
  end if;

  update public.recebiveis_cartao
  set data_prevista_recebimento = p_data_prevista_recebimento,
      valor_liquido = p_valor_liquido
  where id = p_recebivel_id;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (
    v_user_id, 'update', 'recebiveis_cartao', p_recebivel_id::text,
    jsonb_build_object(
      'data_prevista_recebimento', p_data_prevista_recebimento,
      'valor_liquido', p_valor_liquido,
      'motivo', p_motivo
    )
  );
end;
$$;

grant execute on function public.atualizar_recebivel_cartao(uuid, date, numeric, text) to authenticated;

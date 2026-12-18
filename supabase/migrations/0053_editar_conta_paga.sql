-- Editar uma conta a pagar/receber que já foi paga/recebida (antes só dava
-- pra editar enquanto pendente). Se o valor mudar depois de paga, sincroniza
-- a movimentação financeira já lançada (só existe uma ativa nesse estado —
-- estornar a baixa sempre volta o status pra 'pendente'), senão o extrato da
-- conta ficaria com um valor e a conta com outro.

create or replace function public.atualizar_conta_pagar(
  p_id uuid, p_descricao text, p_categoria text, p_valor numeric, p_vencimento date,
  p_fornecedor_id uuid default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_conta record;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para editar contas a pagar';
  end if;

  select * into v_conta from public.contas_pagar where id = p_id and status in ('pendente', 'pago');
  if v_conta.id is null then
    raise exception 'Conta não encontrada ou cancelada';
  end if;

  update public.contas_pagar
  set descricao = p_descricao, categoria = p_categoria, valor = p_valor,
      vencimento = p_vencimento, fornecedor_id = p_fornecedor_id
  where id = p_id;

  if v_conta.status = 'pago' then
    update public.movimentacoes_financeiras
    set valor = p_valor, descricao = p_descricao
    where conta_pagar_id = p_id;
  end if;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'update', 'contas_pagar', p_id::text, jsonb_build_object('valor', p_valor));
end;
$$;

create or replace function public.atualizar_conta_receber(
  p_id uuid, p_descricao text, p_valor numeric, p_vencimento date, p_cliente_id uuid default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_conta record;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para editar contas a receber';
  end if;

  select * into v_conta from public.contas_receber where id = p_id and status in ('pendente', 'recebido');
  if v_conta.id is null then
    raise exception 'Conta não encontrada ou cancelada';
  end if;

  update public.contas_receber
  set descricao = p_descricao, valor = p_valor, vencimento = p_vencimento, cliente_id = p_cliente_id
  where id = p_id;

  if v_conta.status = 'recebido' then
    update public.movimentacoes_financeiras
    set valor = p_valor, descricao = p_descricao
    where conta_receber_id = p_id;
  end if;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'update', 'contas_receber', p_id::text, jsonb_build_object('valor', p_valor));
end;
$$;

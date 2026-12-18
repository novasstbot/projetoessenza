-- Faltava editar/cancelar conta a pagar/receber ainda pendente (só existia
-- "dar baixa" e, depois de paga, "estornar baixa") e estornar a baixa de um
-- recebível de cartão fora do extrato de conta (pela própria aba de
-- Recebíveis / lançamentos). Editar só é permitido enquanto pendente —
-- depois de paga/recebida vira histórico, só dá pra estornar a baixa.

create or replace function public.atualizar_conta_pagar(
  p_id uuid, p_descricao text, p_categoria text, p_valor numeric, p_vencimento date,
  p_fornecedor_id uuid default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para editar contas a pagar';
  end if;
  if not exists (select 1 from public.contas_pagar where id = p_id and status = 'pendente') then
    raise exception 'Conta não encontrada ou já não está pendente';
  end if;

  update public.contas_pagar
  set descricao = p_descricao, categoria = p_categoria, valor = p_valor,
      vencimento = p_vencimento, fornecedor_id = p_fornecedor_id
  where id = p_id;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'update', 'contas_pagar', p_id::text, jsonb_build_object('valor', p_valor));
end;
$$;

create or replace function public.cancelar_conta_pagar(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para cancelar contas a pagar';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do cancelamento';
  end if;
  if not exists (select 1 from public.contas_pagar where id = p_id and status = 'pendente') then
    raise exception 'Conta não encontrada ou já não está pendente';
  end if;

  update public.contas_pagar set status = 'cancelado' where id = p_id;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'cancel', 'contas_pagar', p_id::text, jsonb_build_object('motivo', p_motivo));
end;
$$;

create or replace function public.atualizar_conta_receber(
  p_id uuid, p_descricao text, p_valor numeric, p_vencimento date, p_cliente_id uuid default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para editar contas a receber';
  end if;
  if not exists (select 1 from public.contas_receber where id = p_id and status = 'pendente') then
    raise exception 'Conta não encontrada ou já não está pendente';
  end if;

  update public.contas_receber
  set descricao = p_descricao, valor = p_valor, vencimento = p_vencimento, cliente_id = p_cliente_id
  where id = p_id;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'update', 'contas_receber', p_id::text, jsonb_build_object('valor', p_valor));
end;
$$;

create or replace function public.cancelar_conta_receber(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para cancelar contas a receber';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do cancelamento';
  end if;
  if not exists (select 1 from public.contas_receber where id = p_id and status = 'pendente') then
    raise exception 'Conta não encontrada ou já não está pendente';
  end if;

  update public.contas_receber set status = 'cancelado' where id = p_id;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'cancel', 'contas_receber', p_id::text, jsonb_build_object('motivo', p_motivo));
end;
$$;

-- Estorna a última baixa (manual ou automática) de um recebível de cartão,
-- a partir do próprio recebível — não precisa saber o id do lançamento
-- financeiro gerado por ela. Mesma lógica do branch de recebível que já
-- existia dentro de estornar_movimentacao_financeira (0048); agora vira
-- função própria e a outra passa a delegar pra essa, evitando duplicar.
create or replace function public.estornar_baixa_recebivel_cartao(p_recebivel_id uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_recebivel record;
  v_fin record;
  v_novo_valor_recebido numeric;
  v_novo_mov_id uuid;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para estornar baixas';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do estorno';
  end if;

  select * into v_recebivel from public.recebiveis_cartao where id = p_recebivel_id;
  if v_recebivel.id is null or v_recebivel.situacao not in ('recebido', 'recebido_parcial') then
    raise exception 'Recebível não encontrado ou não está recebido';
  end if;

  select * into v_fin
    from public.movimentacoes_financeiras
    where recebivel_cartao_id = p_recebivel_id and estorno_de_id is null
    order by created_at desc limit 1;
  if v_fin.id is null then
    raise exception 'Lançamento original da baixa não encontrado';
  end if;
  if exists (select 1 from public.movimentacoes_financeiras where estorno_de_id = v_fin.id) then
    raise exception 'Esta baixa já foi estornada';
  end if;

  insert into public.movimentacoes_financeiras
    (conta_id, tipo, categoria, valor, descricao, recebivel_cartao_id, estorno_de_id, autorizado_por, user_id)
  values (
    v_fin.conta_id, 'saida', v_fin.categoria, v_fin.valor,
    'Estorno: ' || v_fin.descricao || ' — ' || p_motivo,
    p_recebivel_id, v_fin.id, v_user_id, v_user_id
  )
  returning id into v_novo_mov_id;

  v_novo_valor_recebido := greatest(v_recebivel.valor_recebido - v_fin.valor, 0);

  update public.recebiveis_cartao
  set valor_recebido = v_novo_valor_recebido,
      situacao = case when v_novo_valor_recebido <= 0 then 'pendente' else 'recebido_parcial' end,
      antecipado = false,
      data_recebimento = case when v_novo_valor_recebido <= 0 then null else data_recebimento end
  where id = p_recebivel_id;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'estorno', 'recebiveis_cartao', p_recebivel_id::text, jsonb_build_object('motivo', p_motivo, 'valor', v_fin.valor));

  return v_novo_mov_id;
end;
$$;

-- Simplifica o branch de recebível pra delegar na função acima, em vez de
-- duplicar a lógica (mesmo padrão já usado pros branches de conta a
-- pagar/receber nesta função).
create or replace function public.estornar_movimentacao_financeira(p_movimentacao_id uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_mov record;
  v_perna record;
  v_novo_mov_id uuid;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para estornar movimentações';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do estorno';
  end if;

  select * into v_mov from public.movimentacoes_financeiras where id = p_movimentacao_id;
  if v_mov.id is null then
    raise exception 'Movimentação não encontrada';
  end if;
  if v_mov.categoria = 'venda' then
    raise exception 'Vendas são canceladas pela própria venda, não estornadas aqui';
  end if;
  if v_mov.movimentacao_caixa_id is not null then
    raise exception 'Essa movimentação veio do caixa; estorne por lá';
  end if;
  if v_mov.estorno_de_id is not null then
    raise exception 'Não é possível estornar um estorno';
  end if;
  if exists (select 1 from public.movimentacoes_financeiras where estorno_de_id = p_movimentacao_id) then
    raise exception 'Esta movimentação já foi estornada';
  end if;

  if v_mov.conta_pagar_id is not null then
    perform public.estornar_baixa_conta_pagar(v_mov.conta_pagar_id, p_motivo);
    return v_mov.conta_pagar_id;
  end if;

  if v_mov.conta_receber_id is not null then
    perform public.estornar_baixa_conta_receber(v_mov.conta_receber_id, p_motivo);
    return v_mov.conta_receber_id;
  end if;

  if v_mov.recebivel_cartao_id is not null then
    return public.estornar_baixa_recebivel_cartao(v_mov.recebivel_cartao_id, p_motivo);
  end if;

  if v_mov.transferencia_grupo_id is not null then
    for v_perna in
      select * from public.movimentacoes_financeiras
      where transferencia_grupo_id = v_mov.transferencia_grupo_id and estorno_de_id is null
    loop
      if exists (select 1 from public.movimentacoes_financeiras where estorno_de_id = v_perna.id) then
        raise exception 'Esta transferência já foi estornada';
      end if;

      insert into public.movimentacoes_financeiras
        (conta_id, tipo, categoria, valor, descricao, transferencia_grupo_id, estorno_de_id, autorizado_por, user_id)
      values (
        v_perna.conta_id,
        case when v_perna.tipo = 'entrada' then 'saida' else 'entrada' end,
        v_perna.categoria, v_perna.valor,
        'Estorno: ' || v_perna.descricao || ' — ' || p_motivo,
        v_perna.transferencia_grupo_id, v_perna.id, v_user_id, v_user_id
      )
      returning id into v_novo_mov_id;
    end loop;

    insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
    values (v_user_id, 'estorno', 'movimentacoes_financeiras', v_mov.transferencia_grupo_id::text, jsonb_build_object('motivo', p_motivo, 'valor', v_mov.valor));

    return v_mov.transferencia_grupo_id;
  end if;

  insert into public.movimentacoes_financeiras
    (conta_id, tipo, categoria, valor, descricao, estorno_de_id, autorizado_por, user_id)
  values (
    v_mov.conta_id,
    case when v_mov.tipo = 'entrada' then 'saida' else 'entrada' end,
    v_mov.categoria, v_mov.valor,
    'Estorno: ' || v_mov.descricao || ' — ' || p_motivo,
    v_mov.id, v_user_id, v_user_id
  )
  returning id into v_novo_mov_id;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'estorno', 'movimentacoes_financeiras', p_movimentacao_id::text, jsonb_build_object('motivo', p_motivo, 'valor', v_mov.valor));

  return v_novo_mov_id;
end;
$$;

grant execute on function public.atualizar_conta_pagar(uuid, text, text, numeric, date, uuid) to authenticated;
grant execute on function public.cancelar_conta_pagar(uuid, text) to authenticated;
grant execute on function public.atualizar_conta_receber(uuid, text, numeric, date, uuid) to authenticated;
grant execute on function public.cancelar_conta_receber(uuid, text) to authenticated;
grant execute on function public.estornar_baixa_recebivel_cartao(uuid, text) to authenticated;

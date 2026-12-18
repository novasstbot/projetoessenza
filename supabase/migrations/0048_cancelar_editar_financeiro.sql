-- Extrato de conta bancária (movimentacoes_financeiras) ganha cancelar.
-- "Editar" não existe como UPDATE direto — quebraria a auditoria já
-- construída (nada é apagado/alterado, só estornado); a tela faz
-- editar = estornar + abrir o formulário de novo lançamento preenchido.

-- Falta ligar a baixa de recebível de cartão (manual ou automática) ao
-- lançamento financeiro que ela gera, senão não dá pra saber depois qual
-- recebível reverter ao estornar.
alter table public.movimentacoes_financeiras
  add column recebivel_cartao_id uuid references public.recebiveis_cartao (id);

create or replace function public.baixar_recebivel_cartao(
  p_recebivel_id uuid, p_valor_recebido numeric, p_conta_destino_id uuid default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid := auth.uid();
  v_recebivel record;
  v_conta_destino uuid;
  v_novo_recebido numeric;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para dar baixa em recebível';
  end if;
  if p_valor_recebido <= 0 then
    raise exception 'Valor inválido';
  end if;

  select * into v_recebivel from public.recebiveis_cartao where id = p_recebivel_id;
  if v_recebivel.id is null then
    raise exception 'Recebível não encontrado';
  end if;
  if v_recebivel.situacao not in ('pendente', 'recebido_parcial') then
    raise exception 'Recebível já foi quitado, antecipado ou está marcado como divergente';
  end if;

  v_conta_destino := coalesce(p_conta_destino_id, v_recebivel.conta_destino_id);
  v_novo_recebido := v_recebivel.valor_recebido + p_valor_recebido;

  insert into public.movimentacoes_financeiras (conta_id, tipo, categoria, valor, descricao, recebivel_cartao_id, user_id)
  values (v_conta_destino, 'entrada', 'recebimento', p_valor_recebido, 'Recebimento de cartão', p_recebivel_id, v_user_id);

  update public.recebiveis_cartao
  set valor_recebido = v_novo_recebido,
      situacao = case when v_novo_recebido >= valor_liquido then 'recebido' else 'recebido_parcial' end,
      data_recebimento = now()
  where id = p_recebivel_id;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'baixa', 'recebiveis_cartao', p_recebivel_id::text, jsonb_build_object('valor', p_valor_recebido));
end;
$$;

create or replace function public.antecipar_recebivel(
  p_recebivel_id uuid, p_motivo text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid := auth.uid();
  v_recebivel record;
  v_valor_antecipado numeric;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para antecipar recebível';
  end if;

  select * into v_recebivel from public.recebiveis_cartao where id = p_recebivel_id;
  if v_recebivel.id is null then
    raise exception 'Recebível não encontrado';
  end if;
  if v_recebivel.situacao <> 'pendente' then
    raise exception 'Só é possível antecipar um recebível ainda pendente';
  end if;
  if v_recebivel.taxa_antecipacao_percentual is null then
    raise exception 'Essa modalidade não tem antecipação configurada';
  end if;

  v_valor_antecipado := v_recebivel.valor_liquido * (1 - v_recebivel.taxa_antecipacao_percentual / 100);

  insert into public.movimentacoes_financeiras (conta_id, tipo, categoria, valor, descricao, recebivel_cartao_id, user_id)
  values (v_recebivel.conta_destino_id, 'entrada', 'recebimento', v_valor_antecipado, 'Antecipação de recebível: ' || coalesce(p_motivo, ''), p_recebivel_id, v_user_id);

  update public.recebiveis_cartao
  set situacao = 'recebido', antecipado = true, valor_recebido = v_valor_antecipado, data_recebimento = now()
  where id = p_recebivel_id;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'antecipacao', 'recebiveis_cartao', p_recebivel_id::text, jsonb_build_object('valor', v_valor_antecipado, 'motivo', p_motivo));
end;
$$;

create or replace function public.processar_baixas_automaticas_cartao()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recebivel record;
  v_valor_restante numeric;
  v_total integer := 0;
begin
  for v_recebivel in
    select rc.*
    from public.recebiveis_cartao rc
    join public.operadoras_cartao oc on oc.id = rc.operadora_id
    where oc.baixa_automatica = true
      and rc.situacao in ('pendente', 'recebido_parcial')
      and rc.data_prevista_recebimento <= (now() at time zone 'America/Sao_Paulo')::date
  loop
    v_valor_restante := v_recebivel.valor_liquido - v_recebivel.valor_recebido;
    if v_valor_restante <= 0 then
      continue;
    end if;

    insert into public.movimentacoes_financeiras (conta_id, tipo, categoria, valor, descricao, recebivel_cartao_id, user_id)
    values (
      v_recebivel.conta_destino_id, 'entrada', 'recebimento', v_valor_restante,
      'Recebimento de cartão (baixa automática)', v_recebivel.id, null
    );

    update public.recebiveis_cartao
    set valor_recebido = valor_recebido + v_valor_restante,
        situacao = 'recebido',
        data_recebimento = now()
    where id = v_recebivel.id;

    insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
    values (
      null, 'baixa_automatica', 'recebiveis_cartao', v_recebivel.id::text,
      jsonb_build_object('valor', v_valor_restante)
    );

    v_total := v_total + 1;
  end loop;

  return v_total;
end;
$$;

-- Estorna um lançamento de conta bancária. Venda e lançamento vindo do
-- caixa físico têm fluxo próprio (cancelar_venda / estornar_movimentacao_caixa,
-- que já estorna a financeira ligada) e são recusados aqui; baixa de conta a
-- pagar/receber delega pra quem já existe, pra manter o status da conta
-- certo; transferência estorna as duas pernas juntas.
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
  v_valor_restante numeric;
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
    select greatest(valor_recebido - v_mov.valor, 0) into v_valor_restante
      from public.recebiveis_cartao where id = v_mov.recebivel_cartao_id;

    insert into public.movimentacoes_financeiras
      (conta_id, tipo, categoria, valor, descricao, recebivel_cartao_id, estorno_de_id, autorizado_por, user_id)
    values (
      v_mov.conta_id, 'saida', v_mov.categoria, v_mov.valor,
      'Estorno: ' || v_mov.descricao || ' — ' || p_motivo,
      v_mov.recebivel_cartao_id, v_mov.id, v_user_id, v_user_id
    )
    returning id into v_novo_mov_id;

    update public.recebiveis_cartao
    set valor_recebido = v_valor_restante,
        situacao = case when v_valor_restante <= 0 then 'pendente' else 'recebido_parcial' end,
        antecipado = false,
        data_recebimento = case when v_valor_restante <= 0 then null else data_recebimento end
    where id = v_mov.recebivel_cartao_id;

    insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
    values (v_user_id, 'estorno', 'recebiveis_cartao', v_mov.recebivel_cartao_id::text, jsonb_build_object('motivo', p_motivo, 'valor', v_mov.valor));

    return v_novo_mov_id;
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

grant execute on function public.estornar_movimentacao_financeira(uuid, text) to authenticated;

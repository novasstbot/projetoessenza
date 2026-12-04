-- Duas lacunas na simetria abertura/fechamento de caixa:
--
-- 1) fechar_caixa só marcava o status e gravava o valor contado — o dinheiro
--    físico contado na hora do fechamento não voltava pra lugar nenhum no
--    ledger financeiro. Agora credita a conta Cofre com o valor informado,
--    simétrico ao que abrir_caixa já debita dela.
--
-- 2) abrir_caixa não bloqueia a abertura quando o Cofre não tem saldo
--    suficiente (decisão de produto: não travar o operador), mas isso
--    precisa deixar rastro em algum lugar — guarda o saldo do Cofre no
--    momento da abertura pra mostrar um aviso na hora do fechamento.
alter type public.movimentacao_categoria add value if not exists 'fechamento';

alter table public.caixas add column if not exists saldo_cofre_na_abertura numeric;

create or replace function public.abrir_caixa(p_valor_abertura numeric)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_caixa_id uuid;
  v_conta_cofre_id uuid;
  v_saldo_cofre numeric;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente', 'vendedor') then
    raise exception 'Sem permissão para abrir caixa';
  end if;
  if p_valor_abertura < 0 then
    raise exception 'Valor inválido';
  end if;
  if exists (select 1 from public.caixas where status = 'aberto') then
    raise exception 'Já existe um caixa aberto';
  end if;

  insert into public.caixas (valor_abertura, aberto_por)
  values (p_valor_abertura, v_user_id)
  returning id into v_caixa_id;

  if p_valor_abertura > 0 then
    select id into v_conta_cofre_id
    from public.contas_financeiras
    where tipo = 'cofre'::conta_financeira_tipo
    limit 1;

    if v_conta_cofre_id is not null then
      select coalesce(sum(case when tipo = 'entrada' then valor else -valor end), 0)
        into v_saldo_cofre
        from public.movimentacoes_financeiras
        where conta_id = v_conta_cofre_id;

      update public.caixas set saldo_cofre_na_abertura = v_saldo_cofre where id = v_caixa_id;

      insert into public.movimentacoes_financeiras
        (conta_id, tipo, categoria, valor, descricao, user_id)
      values (v_conta_cofre_id, 'saida', 'abertura', p_valor_abertura, 'Abertura de caixa', v_user_id);
    end if;
  end if;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'abrir', 'caixas', v_caixa_id::text,
    jsonb_build_object('valor_abertura', p_valor_abertura));

  return v_caixa_id;
end;
$$;

grant execute on function public.abrir_caixa(numeric) to authenticated;

create or replace function public.fechar_caixa(
  p_caixa_id uuid,
  p_valor_informado numeric,
  p_contagem jsonb,
  p_observacao text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_abertura numeric;
  v_entradas numeric;
  v_saidas numeric;
  v_esperado numeric;
  v_conta_cofre_id uuid;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente', 'vendedor') then
    raise exception 'Sem permissão para fechar caixa';
  end if;

  select valor_abertura into v_abertura
    from public.caixas where id = p_caixa_id and status = 'aberto';
  if v_abertura is null then
    raise exception 'Caixa não encontrado ou não está aberto';
  end if;

  select
    coalesce(sum(case when tipo = 'entrada' then valor else 0 end), 0),
    coalesce(sum(case when tipo = 'saida' then valor else 0 end), 0)
    into v_entradas, v_saidas
    from public.movimentacoes_caixa
    where caixa_id = p_caixa_id;

  v_esperado := v_abertura + v_entradas - v_saidas;

  if abs(p_valor_informado - v_esperado) > 0.01 and coalesce(trim(p_observacao), '') = '' then
    raise exception 'Diferença de % entre esperado e informado — justificativa obrigatória',
      round(p_valor_informado - v_esperado, 2);
  end if;

  update public.caixas
  set status = 'fechado',
    fechado_em = now(),
    fechado_por = v_user_id,
    valor_fechamento_informado = p_valor_informado,
    contagem_cedulas = p_contagem,
    observacao_fechamento = nullif(trim(p_observacao), '')
  where id = p_caixa_id;

  if p_valor_informado > 0 then
    select id into v_conta_cofre_id
    from public.contas_financeiras
    where tipo = 'cofre'::conta_financeira_tipo
    limit 1;

    if v_conta_cofre_id is not null then
      insert into public.movimentacoes_financeiras
        (conta_id, tipo, categoria, valor, descricao, user_id)
      values (v_conta_cofre_id, 'entrada', 'fechamento', p_valor_informado, 'Fechamento de caixa', v_user_id);
    end if;
  end if;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'fechar', 'caixas', p_caixa_id::text,
    jsonb_build_object('esperado', v_esperado, 'informado', p_valor_informado));
end;
$$;

grant execute on function public.fechar_caixa(uuid, numeric, jsonb, text) to authenticated;

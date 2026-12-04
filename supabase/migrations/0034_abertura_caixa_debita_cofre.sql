-- Abertura de caixa: o valor de abertura precisa vir de algum lugar. Hoje o
-- valor só era gravado em caixas.valor_abertura, sem nenhum lançamento
-- financeiro — o dinheiro "aparecia" do nada no ledger. Na prática esse
-- valor sempre sai do Cofre (troco do fechamento anterior), então a
-- abertura agora debita a conta Cofre automaticamente, no mesmo padrão do
-- suprimento (que debita uma conta escolhida) e da sangria (que credita
-- Cofre/Trânsito).
alter type public.movimentacao_categoria add value if not exists 'abertura';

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

  -- valor_abertura continua sem linha em movimentacoes_caixa (de propósito:
  -- o saldo do caixa é sempre valor_abertura + soma das movimentações da
  -- sessão, duplicaria se abertura também entrasse ali). O lançamento abaixo
  -- é só a contrapartida no ledger financeiro, debitando de onde o dinheiro
  -- realmente saiu.
  if p_valor_abertura > 0 then
    select id into v_conta_cofre_id
    from public.contas_financeiras
    where tipo = 'cofre'::conta_financeira_tipo
    limit 1;

    if v_conta_cofre_id is not null then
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

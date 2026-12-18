-- Baixa automática de recebíveis de cartão: por operadora, o admin pode
-- ligar um parâmetro que faz o sistema dar baixa sozinho (via cron diário)
-- em todo recebível pendente cuja data prevista de recebimento já chegou,
-- creditando a conta de destino sem conferência manual contra o extrato.
alter table public.operadoras_cartao
  add column baixa_automatica boolean not null default false;

-- Chamada só pelo cron (service role, sem auth.uid()) — por isso não tem o
-- bloqueio de "Sem permissão" que as funções de baixa manual têm, e não tem
-- grant de execute pra authenticated.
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

    insert into public.movimentacoes_financeiras (conta_id, tipo, categoria, valor, descricao, user_id)
    values (
      v_recebivel.conta_destino_id, 'entrada', 'recebimento', v_valor_restante,
      'Recebimento de cartão (baixa automática)', null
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

-- Hoje só admin/gerente cancela venda, e o único lugar com esse botão é
-- /caixa — que o vendedor nem acessa. Isso deixa o operador de caixa sem
-- nenhum jeito de cancelar uma venda errada direto no PDV.
--
-- Solução: o vendedor também pode cancelar, mas só com um código de
-- liberação de 4 dígitos, de uso único e validade curta (10 min), gerado
-- por um admin/gerente — o mesmo princípio do token de autorização de
-- desconto (0028), só que por código curto em vez do admin digitar a
-- própria senha (permite autorizar por telefone, sem estar no terminal).

create table public.autorizacoes_cancelamento (
  id uuid primary key default gen_random_uuid(),
  codigo text not null,
  aprovado_por uuid not null references public.profiles (id),
  criado_em timestamptz not null default now(),
  usado boolean not null default false
);

alter table public.autorizacoes_cancelamento enable row level security;

-- Sem policy de select/insert direta — só as funções security definer
-- abaixo mexem aqui, igual autorizacoes_desconto.

create or replace function public.gerar_codigo_cancelamento()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_codigo text;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para gerar código de liberação';
  end if;

  v_codigo := lpad(floor(random() * 10000)::text, 4, '0');

  insert into public.autorizacoes_cancelamento (codigo, aprovado_por)
  values (v_codigo, v_user_id);

  return v_codigo;
end;
$$;

grant execute on function public.gerar_codigo_cancelamento() to authenticated;

-- Adiciona p_codigo_autorizacao — precisa dropar a assinatura antiga (2
-- args) senão ela continua chamável sem a checagem nova pro vendedor.
drop function if exists public.cancelar_venda(uuid, text);

create or replace function public.cancelar_venda(
  p_venda_id uuid,
  p_motivo text,
  p_codigo_autorizacao text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_user_role public.user_role;
  v_autorizado_por uuid;
  v_autorizacao_id uuid;
  v_venda record;
  v_item record;
  v_lote record;
  v_mov record;
  v_caixa_aberto_id uuid;
begin
  v_user_role := public.current_user_role();
  if v_user_id is null or v_user_role not in ('admin', 'gerente', 'vendedor') then
    raise exception 'Sem permissão para cancelar vendas';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do cancelamento';
  end if;

  v_autorizado_por := v_user_id;

  if v_user_role = 'vendedor' then
    if coalesce(trim(p_codigo_autorizacao), '') = '' then
      raise exception 'Cancelamento precisa de um código de liberação de um admin ou gerente.';
    end if;

    select id, aprovado_por into v_autorizacao_id, v_autorizado_por
      from public.autorizacoes_cancelamento
      where codigo = p_codigo_autorizacao and not usado and criado_em > now() - interval '10 minutes'
      order by criado_em desc
      limit 1;

    if v_autorizacao_id is null then
      raise exception 'Código de liberação inválido ou expirado.';
    end if;

    update public.autorizacoes_cancelamento set usado = true where id = v_autorizacao_id;
  end if;

  select * into v_venda from public.vendas where id = p_venda_id and status = 'concluida';
  if v_venda.id is null then
    raise exception 'Venda não encontrada ou já cancelada';
  end if;

  if exists (
    select 1 from public.movimentacoes_caixa
    where venda_id = p_venda_id and tipo = 'entrada' and categoria = 'venda'
  ) then
    select id into v_caixa_aberto_id from public.caixas where status = 'aberto' limit 1;
    if v_caixa_aberto_id is null then
      raise exception 'Nenhum caixa aberto para registrar a devolução em dinheiro';
    end if;
  end if;

  for v_item in select id, variante_id, quantidade from public.itens_venda where venda_id = p_venda_id
  loop
    for v_lote in select lote_id, quantidade from public.itens_venda_lotes where item_venda_id = v_item.id
    loop
      update public.lotes_estoque
      set quantidade_restante = quantidade_restante + v_lote.quantidade
      where id = v_lote.lote_id;
    end loop;

    insert into public.movimentacoes_estoque (variante_id, tipo, quantidade, motivo, origem, user_id)
    values (
      v_item.variante_id, 'entrada', v_item.quantidade,
      'Cancelamento venda ' || p_venda_id || ': ' || p_motivo, 'venda', v_user_id
    );

    perform public.sincronizar_preco_custo_vigente(v_item.variante_id);
  end loop;

  for v_mov in
    select * from public.movimentacoes_caixa
    where venda_id = p_venda_id and tipo = 'entrada' and categoria = 'venda'
  loop
    insert into public.movimentacoes_caixa
      (caixa_id, tipo, categoria, valor, descricao, forma_pagamento_id, venda_id, estorno_de_id, autorizado_por, user_id)
    values (
      v_caixa_aberto_id, 'saida', 'devolucao', v_mov.valor,
      'Cancelamento venda ' || p_venda_id || ': ' || p_motivo,
      v_mov.forma_pagamento_id, p_venda_id, v_mov.id, v_autorizado_por, v_user_id
    );
  end loop;

  for v_mov in
    select * from public.movimentacoes_financeiras
    where venda_id = p_venda_id and tipo = 'entrada' and categoria = 'venda'
  loop
    insert into public.movimentacoes_financeiras
      (conta_id, tipo, categoria, valor, descricao, venda_id, estorno_de_id, autorizado_por, user_id)
    values (
      v_mov.conta_id, 'saida', 'devolucao', v_mov.valor,
      'Cancelamento venda ' || p_venda_id || ': ' || p_motivo,
      p_venda_id, v_mov.id, v_autorizado_por, v_user_id
    );
  end loop;

  update public.vendas set status = 'cancelada' where id = p_venda_id;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (
    v_user_id, 'cancel', 'vendas', p_venda_id::text,
    jsonb_build_object('motivo', p_motivo, 'total', v_venda.total, 'autorizado_por', v_autorizado_por)
  );
end;
$$;

grant execute on function public.cancelar_venda(uuid, text, text) to authenticated;

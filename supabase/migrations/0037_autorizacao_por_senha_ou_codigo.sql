-- Dois canais de autorização, iguais pros dois casos (desconto acima do
-- limite e cancelamento de venda):
--   - Senha: admin/gerente precisa estar fisicamente no terminal, escolhe
--     o próprio nome e digita a própria senha (como já era pro desconto).
--   - Código: admin/gerente gera um código de 4 dígitos (de longe, por
--     telefone) e o vendedor digita no terminal — sem precisar do admin
--     presente (como já era só pro cancelamento).
-- Esta migration completa a simetria: adiciona código pro desconto e
-- senha pro cancelamento.

-- --- Desconto: adiciona canal por código (senha já existia) ---

alter table public.autorizacoes_desconto add column if not exists codigo text;

create or replace function public.gerar_codigo_desconto()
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

  insert into public.autorizacoes_desconto (aprovado_por, codigo) values (v_user_id, v_codigo);

  return v_codigo;
end;
$$;

grant execute on function public.gerar_codigo_desconto() to authenticated;

-- Resolve o código digitado pro id que finalizar_venda já sabe validar
-- (não marca usado aqui — finalizar_venda marca no momento real do uso,
-- igual já acontece com a autorização por senha).
create or replace function public.resolver_codigo_desconto(p_codigo text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sem permissão';
  end if;

  select id into v_id from public.autorizacoes_desconto
    where codigo = p_codigo and not usado and criado_em > now() - interval '5 minutes'
    order by criado_em desc
    limit 1;

  if v_id is null then
    raise exception 'Código de liberação inválido ou expirado.';
  end if;

  return v_id;
end;
$$;

grant execute on function public.resolver_codigo_desconto(text) to authenticated;

-- --- Cancelamento: adiciona canal por senha (código já existia) ---

alter table public.autorizacoes_cancelamento alter column codigo drop not null;

create or replace function public.criar_autorizacao_cancelamento(p_aprovado_por uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not exists (
    select 1 from public.profiles
    where id = p_aprovado_por and role in ('admin', 'gerente') and ativo
  ) then
    raise exception 'Esse usuário não pode autorizar cancelamento.';
  end if;

  insert into public.autorizacoes_cancelamento (aprovado_por) values (p_aprovado_por)
  returning id into v_id;

  return v_id;
end;
$$;

grant execute on function public.criar_autorizacao_cancelamento(uuid) to authenticated;

-- cancelar_venda passa a aceitar autorização por id (senha) além do
-- código — precisa dropar a assinatura de 3 args senão ela fica chamável
-- sem o novo parâmetro.
drop function if exists public.cancelar_venda(uuid, text, text);

create or replace function public.cancelar_venda(
  p_venda_id uuid,
  p_motivo text,
  p_codigo_autorizacao text default null,
  p_autorizacao_id uuid default null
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
    if p_autorizacao_id is not null then
      select id, aprovado_por into v_autorizacao_id, v_autorizado_por
        from public.autorizacoes_cancelamento
        where id = p_autorizacao_id and not usado and criado_em > now() - interval '10 minutes';
    elsif coalesce(trim(p_codigo_autorizacao), '') <> '' then
      select id, aprovado_por into v_autorizacao_id, v_autorizado_por
        from public.autorizacoes_cancelamento
        where codigo = p_codigo_autorizacao and not usado and criado_em > now() - interval '10 minutes'
        order by criado_em desc
        limit 1;
    end if;

    if v_autorizacao_id is null then
      raise exception 'Cancelamento precisa de autorização de um admin ou gerente (senha ou código).';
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

grant execute on function public.cancelar_venda(uuid, text, text, uuid) to authenticated;

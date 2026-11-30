-- Limites de desconto no PDV: teto geral, cota diária acumulada por
-- vendedor, override por vendedor e datas especiais (ex. Black Friday).
-- Ao estourar o teto que vale pro vendedor logado, a venda é bloqueada e
-- precisa de autorização de um admin/gerente (senha), via token de uso
-- único em `autorizacoes_desconto`.

-- Singleton (no máximo 1 linha) — separado do limite por vendedor pra
-- poder usar upsert com ON CONFLICT normal (unique parcial não dá pra
-- usar como alvo de ON CONFLICT via supabase-js).
create table public.limite_desconto_geral (
  id uuid primary key default gen_random_uuid(),
  limite_tipo text not null check (limite_tipo in ('percentual', 'valor_fixo')),
  limite_valor numeric not null,
  cota_diaria_tipo text check (cota_diaria_tipo in ('percentual', 'valor_fixo')), -- null = sem cota diária
  cota_diaria_valor numeric,
  ativo boolean not null default true
);

alter table public.limite_desconto_geral enable row level security;

create policy "limite_desconto_geral_select_authenticated"
  on public.limite_desconto_geral for select
  using (auth.uid() is not null);

create policy "limite_desconto_geral_manage_admin"
  on public.limite_desconto_geral for all
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

create table public.limite_desconto_vendedor (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id),
  limite_tipo text not null check (limite_tipo in ('percentual', 'valor_fixo')),
  limite_valor numeric not null,
  cota_diaria_tipo text check (cota_diaria_tipo in ('percentual', 'valor_fixo')),
  cota_diaria_valor numeric,
  ativo boolean not null default true
);

alter table public.limite_desconto_vendedor enable row level security;

create policy "limite_desconto_vendedor_select_authenticated"
  on public.limite_desconto_vendedor for select
  using (auth.uid() is not null);

create policy "limite_desconto_vendedor_manage_admin"
  on public.limite_desconto_vendedor for all
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

create table public.datas_especiais_desconto (
  id uuid primary key default gen_random_uuid(),
  data date not null unique,
  descricao text not null,
  limite_tipo text not null check (limite_tipo in ('percentual', 'valor_fixo')),
  limite_valor numeric not null,
  ativo boolean not null default true
);

alter table public.datas_especiais_desconto enable row level security;

create policy "datas_especiais_desconto_select_authenticated"
  on public.datas_especiais_desconto for select
  using (auth.uid() is not null);

create policy "datas_especiais_desconto_manage_admin"
  on public.datas_especiais_desconto for all
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

-- Token de autorização de uso único (expira em 5 min) — sem policy de
-- select/insert/update direta; só as funções security definer abaixo
-- (e o finalizar_venda) mexem aqui, bypassando RLS.
create table public.autorizacoes_desconto (
  id uuid primary key default gen_random_uuid(),
  aprovado_por uuid not null references public.profiles (id),
  criado_em timestamptz not null default now(),
  usado boolean not null default false
);

alter table public.autorizacoes_desconto enable row level security;

create or replace function public.criar_autorizacao_desconto(p_aprovado_por uuid)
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
    raise exception 'Esse usuário não pode autorizar desconto.';
  end if;

  insert into public.autorizacoes_desconto (aprovado_por) values (p_aprovado_por)
  returning id into v_id;

  return v_id;
end;
$$;

grant execute on function public.criar_autorizacao_desconto(uuid) to authenticated;

-- Pra escolher quem autorizar no PDV, qualquer logado precisa ver nomes
-- e e-mails de admin/gerente (email não está em profiles, fica em
-- auth.users) — leitura pontual, sem exigir papel admin do chamador.
create or replace function public.listar_autorizadores()
returns table (id uuid, full_name text, email text)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
    select p.id, p.full_name, u.email::text
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.role in ('admin', 'gerente') and p.ativo
    order by p.full_name;
end;
$$;

grant execute on function public.listar_autorizadores() to authenticated;

-- finalizar_venda: mesma lógica da 0026 + checagem de limite de desconto
-- antes de criar a venda, e novo parâmetro p_autorizacao_id. Precisa
-- dropar a assinatura antiga (4 args) porque adicionar um parâmetro cria
-- uma sobrecarga nova em vez de substituir — ficaria uma versão sem a
-- checagem de limite ainda chamável.
drop function if exists public.finalizar_venda(jsonb, jsonb, numeric, uuid);

create or replace function public.finalizar_venda(
  p_itens jsonb,
  p_pagamentos jsonb,
  p_desconto numeric default 0,
  p_cliente_id uuid default null,
  p_autorizacao_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caixa_id uuid;
  v_venda_id uuid;
  v_subtotal numeric := 0;
  v_total numeric;
  v_total_pagamentos numeric;
  v_item jsonb;
  v_pagamento jsonb;
  v_variante record;
  v_conta record;
  v_forma record;
  v_modalidade record;
  v_venda_pagamento_id uuid;
  v_valor_liquido numeric;
  v_estoque_atual integer;
  v_user_id uuid := auth.uid();
  v_user_role public.user_role;
  v_cliente_nome text;
  v_descricao text;
  v_regra_geral record;
  v_regra_vendedor record;
  v_regra_data record;
  v_limite_venda_reais numeric := null;
  v_cota_tipo text;
  v_cota_valor numeric;
  v_cota_reais numeric;
  v_desconto_hoje numeric;
  v_subtotal_hoje numeric;
  v_precisa_autorizacao boolean := false;
  v_autorizacao record;
begin
  v_user_role := public.current_user_role();
  if v_user_id is null or v_user_role not in ('admin', 'gerente', 'vendedor') then
    raise exception 'Sem permissão para registrar vendas';
  end if;

  select id into v_caixa_id from public.caixas where status = 'aberto' limit 1;
  if v_caixa_id is null then
    raise exception 'Nenhum caixa aberto';
  end if;

  if p_itens is null or jsonb_array_length(p_itens) = 0 then
    raise exception 'Venda sem itens';
  end if;

  for v_item in select * from jsonb_array_elements(p_itens)
  loop
    select pv.id, pv.preco_venda, pv.custo into v_variante
      from public.produto_variantes pv
      join public.produtos p on p.id = pv.produto_id
      where pv.id = (v_item ->> 'variante_id')::uuid and pv.ativo = true and p.ativo = true
      for update of pv;

    if v_variante.id is null then
      raise exception 'Produto inválido ou inativo';
    end if;

    select coalesce(sum(case when tipo = 'entrada' then quantidade else -quantidade end), 0)
      into v_estoque_atual
      from public.movimentacoes_estoque
      where variante_id = v_variante.id;

    if (v_item ->> 'quantidade')::integer > v_estoque_atual then
      raise exception 'Estoque insuficiente para um dos produtos (disponível: %)', v_estoque_atual;
    end if;

    v_subtotal := v_subtotal + (v_variante.preco_venda * (v_item ->> 'quantidade')::integer);
  end loop;

  v_total := v_subtotal - coalesce(p_desconto, 0);
  if v_total < 0 then
    raise exception 'Desconto maior que o subtotal da venda';
  end if;

  -- Limite de desconto — admin sempre ilimitado.
  if p_desconto > 0 and v_user_role <> 'admin' then
    select * into v_regra_geral from public.limite_desconto_geral where ativo limit 1;
    select * into v_regra_vendedor from public.limite_desconto_vendedor
      where user_id = v_user_id and ativo limit 1;
    select * into v_regra_data from public.datas_especiais_desconto
      where data = current_date and ativo limit 1;

    if v_regra_geral.id is not null then
      v_limite_venda_reais := case when v_regra_geral.limite_tipo = 'percentual'
        then v_subtotal * v_regra_geral.limite_valor / 100 else v_regra_geral.limite_valor end;
    end if;

    if v_regra_vendedor.id is not null then
      v_limite_venda_reais := greatest(
        coalesce(v_limite_venda_reais, 0),
        case when v_regra_vendedor.limite_tipo = 'percentual'
          then v_subtotal * v_regra_vendedor.limite_valor / 100 else v_regra_vendedor.limite_valor end
      );
    end if;

    if v_regra_data.id is not null then
      v_limite_venda_reais := greatest(
        coalesce(v_limite_venda_reais, 0),
        case when v_regra_data.limite_tipo = 'percentual'
          then v_subtotal * v_regra_data.limite_valor / 100 else v_regra_data.limite_valor end
      );
    end if;

    if v_limite_venda_reais is not null and p_desconto > v_limite_venda_reais then
      v_precisa_autorizacao := true;
    end if;

    -- Cota diária acumulada: override do vendedor tem prioridade sobre a geral.
    if v_regra_vendedor.id is not null and v_regra_vendedor.cota_diaria_tipo is not null then
      v_cota_tipo := v_regra_vendedor.cota_diaria_tipo;
      v_cota_valor := v_regra_vendedor.cota_diaria_valor;
    elsif v_regra_geral.id is not null and v_regra_geral.cota_diaria_tipo is not null then
      v_cota_tipo := v_regra_geral.cota_diaria_tipo;
      v_cota_valor := v_regra_geral.cota_diaria_valor;
    end if;

    if v_cota_tipo is not null then
      select coalesce(sum(desconto), 0), coalesce(sum(subtotal), 0)
        into v_desconto_hoje, v_subtotal_hoje
        from public.vendas
        where user_id = v_user_id and status <> 'cancelada' and created_at::date = current_date;

      v_cota_reais := case when v_cota_tipo = 'percentual'
        then (v_subtotal_hoje + v_subtotal) * v_cota_valor / 100
        else v_cota_valor end;

      if (v_desconto_hoje + p_desconto) > v_cota_reais then
        v_precisa_autorizacao := true;
      end if;
    end if;
  end if;

  if v_precisa_autorizacao then
    if p_autorizacao_id is null then
      raise exception 'Desconto acima do limite permitido. Peça autorização de um admin ou gerente.';
    end if;

    select * into v_autorizacao from public.autorizacoes_desconto
      where id = p_autorizacao_id and not usado and criado_em > now() - interval '5 minutes';

    if v_autorizacao.id is null then
      raise exception 'Desconto acima do limite permitido. Peça autorização de um admin ou gerente.';
    end if;

    update public.autorizacoes_desconto set usado = true where id = p_autorizacao_id;
  end if;

  select coalesce(sum((p ->> 'valor')::numeric), 0) into v_total_pagamentos
    from jsonb_array_elements(p_pagamentos) p;

  if round(v_total_pagamentos, 2) <> round(v_total, 2) then
    raise exception 'A soma dos pagamentos não corresponde ao total da venda';
  end if;

  insert into public.vendas (caixa_id, cliente_id, subtotal, desconto, total, user_id)
  values (v_caixa_id, p_cliente_id, v_subtotal, coalesce(p_desconto, 0), v_total, v_user_id)
  returning id into v_venda_id;

  if p_cliente_id is not null then
    select full_name into v_cliente_nome from public.customers where id = p_cliente_id;
  end if;
  v_descricao := 'Venda' || case when v_cliente_nome is not null then ' - ' || v_cliente_nome else ' avulsa' end;

  for v_item in select * from jsonb_array_elements(p_itens)
  loop
    select preco_venda, custo into v_variante
      from public.produto_variantes where id = (v_item ->> 'variante_id')::uuid;

    insert into public.itens_venda (venda_id, variante_id, quantidade, preco_unitario, custo_unitario, subtotal)
    values (
      v_venda_id,
      (v_item ->> 'variante_id')::uuid,
      (v_item ->> 'quantidade')::integer,
      v_variante.preco_venda,
      v_variante.custo,
      v_variante.preco_venda * (v_item ->> 'quantidade')::integer
    );

    insert into public.movimentacoes_estoque (variante_id, tipo, quantidade, motivo, origem, user_id)
    values (
      (v_item ->> 'variante_id')::uuid,
      'saida',
      (v_item ->> 'quantidade')::integer,
      v_descricao,
      'venda',
      v_user_id
    );
  end loop;

  for v_pagamento in select * from jsonb_array_elements(p_pagamentos)
  loop
    select id, usa_operadora, conta_financeira_id into v_forma
      from public.formas_pagamento where id = (v_pagamento ->> 'forma_pagamento_id')::uuid;

    if v_forma.id is null then
      raise exception 'Forma de pagamento inválida';
    end if;

    if v_forma.usa_operadora then
      if v_pagamento ->> 'operadora_modalidade_id' is null then
        raise exception 'Selecione a operadora/modalidade dessa forma de pagamento';
      end if;

      select id, operadora_id, taxa_percentual, taxa_antecipacao_percentual, prazo_dias, conta_destino_id, parcelas
        into v_modalidade
        from public.operadora_modalidades
        where id = (v_pagamento ->> 'operadora_modalidade_id')::uuid and ativo = true;

      if v_modalidade.id is null then
        raise exception 'Modalidade inválida ou inativa';
      end if;

      v_valor_liquido := (v_pagamento ->> 'valor')::numeric * (1 - v_modalidade.taxa_percentual / 100);

      insert into public.venda_pagamentos
        (venda_id, forma_pagamento_id, valor, operadora_modalidade_id, parcelas, taxa_percentual, taxa_antecipacao_percentual, valor_liquido)
      values (
        v_venda_id, (v_pagamento ->> 'forma_pagamento_id')::uuid, (v_pagamento ->> 'valor')::numeric,
        v_modalidade.id, v_modalidade.parcelas, v_modalidade.taxa_percentual, v_modalidade.taxa_antecipacao_percentual, v_valor_liquido
      )
      returning id into v_venda_pagamento_id;

      insert into public.recebiveis_cartao
        (venda_pagamento_id, operadora_id, operadora_modalidade_id, venda_id, valor_bruto, taxa_percentual,
         valor_liquido, taxa_antecipacao_percentual, parcelas, data_venda, data_prevista_recebimento, conta_destino_id)
      values (
        v_venda_pagamento_id, v_modalidade.operadora_id, v_modalidade.id, v_venda_id, (v_pagamento ->> 'valor')::numeric,
        v_modalidade.taxa_percentual, v_valor_liquido, v_modalidade.taxa_antecipacao_percentual, v_modalidade.parcelas,
        now(), (current_date + v_modalidade.prazo_dias), v_modalidade.conta_destino_id
      );
    else
      if v_forma.conta_financeira_id is null then
        raise exception 'Forma de pagamento "%" ainda não tem conta de destino configurada (Configurações)', (
          select nome from public.formas_pagamento where id = v_forma.id
        );
      end if;

      insert into public.venda_pagamentos (venda_id, forma_pagamento_id, valor)
      values (v_venda_id, (v_pagamento ->> 'forma_pagamento_id')::uuid, (v_pagamento ->> 'valor')::numeric);

      select cf.id as conta_id, cf.tipo into v_conta
        from public.contas_financeiras cf
        where cf.id = v_forma.conta_financeira_id;

      if v_conta.tipo = 'caixa_fisico' then
        insert into public.movimentacoes_caixa
          (caixa_id, tipo, categoria, valor, descricao, forma_pagamento_id, venda_id, user_id)
        values (
          v_caixa_id, 'entrada', 'venda', (v_pagamento ->> 'valor')::numeric,
          v_descricao, (v_pagamento ->> 'forma_pagamento_id')::uuid, v_venda_id, v_user_id
        );
      else
        insert into public.movimentacoes_financeiras (conta_id, tipo, categoria, valor, descricao, venda_id, user_id)
        values (
          v_conta.conta_id, 'entrada', 'venda', (v_pagamento ->> 'valor')::numeric,
          v_descricao, v_venda_id, v_user_id
        );
      end if;
    end if;
  end loop;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'create', 'vendas', v_venda_id::text, jsonb_build_object('total', v_total));

  return v_venda_id;
end;
$$;

grant execute on function public.finalizar_venda(jsonb, jsonb, numeric, uuid, uuid) to authenticated;

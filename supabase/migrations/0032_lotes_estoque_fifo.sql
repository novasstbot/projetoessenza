-- Estoque por lote (FIFO): cada compra recebida cria um lote com seu
-- próprio custo/preço; vendas consomem dos lotes mais antigos primeiro.
-- produto_variantes.custo/preco_venda deixam de ser editados direto nas
-- operações de estoque e passam a ser um CACHE sincronizado = valores do
-- lote mais antigo com saldo > 0 — assim PDV, relatórios e o editor de
-- produto continuam lendo essas duas colunas sem precisar de nenhuma
-- mudança. A partir desta migration, só as funções abaixo (security
-- definer) escrevem em movimentacoes_estoque — é o que garante que
-- lotes_estoque nunca saia de sincronia com o saldo real.

create table public.lotes_estoque (
  id uuid primary key default gen_random_uuid(),
  variante_id uuid not null references public.produto_variantes (id),
  custo_unitario numeric(12, 2) not null,
  preco_venda numeric(12, 2) not null,
  quantidade_inicial integer not null check (quantidade_inicial > 0),
  quantidade_restante integer not null check (quantidade_restante >= 0),
  compra_id uuid references public.compras (id),
  created_at timestamptz not null default now()
);

create index lotes_estoque_variante_fifo_idx
  on public.lotes_estoque (variante_id, created_at)
  where quantidade_restante > 0;

alter table public.lotes_estoque enable row level security;

create policy "lotes_estoque_select_authenticated"
  on public.lotes_estoque for select
  using (auth.uid() is not null);

-- Backfill: estoque recebido antes desta migration não tem lote nenhum —
-- sem isso, consumir_estoque_fifo acusaria "sem estoque" numa venda mesmo
-- com saldo disponível em estoque_atual. Cria um lote "legado" por
-- variação com saldo > 0, usando o custo/preço atuais dela.
insert into public.lotes_estoque (variante_id, custo_unitario, preco_venda, quantidade_inicial, quantidade_restante)
select ea.variante_id, pv.custo, pv.preco_venda, ea.quantidade_atual, ea.quantidade_atual
from public.estoque_atual ea
join public.produto_variantes pv on pv.id = ea.variante_id
where ea.quantidade_atual > 0;

-- De qual(is) lote(s) uma linha de venda consumiu — necessário pra devolver
-- certinho ao lote certo quando a venda é cancelada (sem isso, cancelar uma
-- venda deixaria lotes_estoque fora de sincronia com o saldo real).
create table public.itens_venda_lotes (
  id uuid primary key default gen_random_uuid(),
  item_venda_id uuid not null references public.itens_venda (id) on delete cascade,
  lote_id uuid not null references public.lotes_estoque (id),
  quantidade integer not null check (quantidade > 0)
);

alter table public.itens_venda_lotes enable row level security;

create policy "itens_venda_lotes_select_authenticated"
  on public.itens_venda_lotes for select
  using (auth.uid() is not null);

-- Preço de venda escolhido pro lote dessa compra especificamente (null =
-- usa a regra padrão: margem configurada se o produto nunca teve preço, ou
-- mantém o preço vigente). Preenchido pela tela de conferência da compra
-- quando o custo vem diferente do atual e o cliente decide a sugestão ou
-- manter o preço.
alter table public.itens_compra
  add column preco_venda_definido numeric(12, 2);

-- criar_compra passa a gravar preco_venda_definido (escolha do usuário na
-- tela de conferência quando o custo vier diferente do atual) junto do
-- item — o resto da função é idêntico ao da migration anterior.
create or replace function public.criar_compra(
  p_fornecedor_id uuid,
  p_itens jsonb,
  p_observacao text,
  p_forma_pagamento text,
  p_vencimento_pagamento date,
  p_parcelas integer,
  p_valor_frete numeric,
  p_conta_financeira_id uuid
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_fornecedor_nome text;
  v_descricao text;
  v_compra_id uuid;
  v_item jsonb;
  v_total numeric := 0;
  v_valor_parcela numeric;
  v_resto numeric;
  v_i integer;
  v_conta_pagar_id uuid;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente', 'estoquista') then
    raise exception 'Sem permissão para criar compras';
  end if;
  if p_forma_pagamento = 'a_vista' and p_conta_financeira_id is null then
    raise exception 'Selecione a conta financeira usada no pagamento';
  end if;
  if p_forma_pagamento = 'a_prazo' and p_vencimento_pagamento is null then
    raise exception 'Informe o vencimento da compra a prazo';
  end if;
  if jsonb_array_length(p_itens) = 0 then
    raise exception 'Adicione ao menos um item';
  end if;

  select nome into v_fornecedor_nome from public.fornecedores where id = p_fornecedor_id;
  if v_fornecedor_nome is null then
    raise exception 'Fornecedor não encontrado';
  end if;
  v_descricao := 'Compra de ' || v_fornecedor_nome;

  insert into public.compras (fornecedor_id, observacao, forma_pagamento, vencimento_pagamento, parcelas, valor_frete, user_id)
  values (p_fornecedor_id, p_observacao, p_forma_pagamento, p_vencimento_pagamento, coalesce(p_parcelas, 1), coalesce(p_valor_frete, 0), v_user_id)
  returning id into v_compra_id;

  for v_item in select * from jsonb_array_elements(p_itens)
  loop
    if not exists (select 1 from public.produto_variantes where id = (v_item ->> 'variante_id')::uuid) then
      raise exception 'Um dos produtos selecionados não existe mais (pode ter sido excluído). Atualize a página e selecione de novo.';
    end if;

    insert into public.itens_compra (compra_id, variante_id, quantidade, custo_unitario, preco_venda_definido)
    values (
      v_compra_id,
      (v_item ->> 'variante_id')::uuid,
      (v_item ->> 'quantidade')::integer,
      (v_item ->> 'custo_unitario')::numeric,
      (v_item ->> 'preco_venda_definido')::numeric
    );

    v_total := v_total + (v_item ->> 'quantidade')::integer * (v_item ->> 'custo_unitario')::numeric;
  end loop;

  v_total := v_total + coalesce(p_valor_frete, 0);

  if p_forma_pagamento = 'a_vista' then
    insert into public.contas_pagar (descricao, categoria, valor, vencimento, status, compra_id, fornecedor_id, conta_financeira_id, pago_em, user_id)
    values (v_descricao, 'fornecedor', v_total, current_date, 'pago', v_compra_id, p_fornecedor_id, p_conta_financeira_id, now(), v_user_id)
    returning id into v_conta_pagar_id;

    insert into public.movimentacoes_financeiras (conta_id, tipo, categoria, valor, descricao, conta_pagar_id, user_id)
    values (p_conta_financeira_id, 'saida', 'pagamento', v_total, v_descricao, v_conta_pagar_id, v_user_id);
  else
    v_valor_parcela := round(v_total / coalesce(p_parcelas, 1), 2);
    v_resto := round(v_total - (v_valor_parcela * coalesce(p_parcelas, 1)), 2);

    for v_i in 1..coalesce(p_parcelas, 1)
    loop
      insert into public.contas_pagar (descricao, categoria, valor, vencimento, compra_id, fornecedor_id, user_id)
      values (
        v_descricao || case when p_parcelas > 1 then ' - Parcela ' || v_i || '/' || p_parcelas else '' end,
        'fornecedor',
        v_valor_parcela + case when v_i = p_parcelas then v_resto else 0 end,
        (p_vencimento_pagamento + ((v_i - 1) * interval '30 days'))::date,
        v_compra_id,
        p_fornecedor_id,
        v_user_id
      );
    end loop;
  end if;

  insert into public.audit_logs (user_id, action, entity, entity_id) values (v_user_id, 'create', 'compras', v_compra_id::text);
  return v_compra_id;
end;
$$;

grant execute on function public.criar_compra(uuid, jsonb, text, text, date, integer, numeric, uuid) to authenticated;

-- Atualiza produto_variantes.custo/preco_venda pro lote mais antigo com
-- saldo > 0. Chamado ao final de toda operação que toca lotes_estoque.
create or replace function public.sincronizar_preco_custo_vigente(p_variante_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lote record;
begin
  select custo_unitario, preco_venda into v_lote
    from public.lotes_estoque
    where variante_id = p_variante_id and quantidade_restante > 0
    order by created_at asc
    limit 1;

  if v_lote.custo_unitario is not null then
    update public.produto_variantes
    set custo = v_lote.custo_unitario, preco_venda = v_lote.preco_venda
    where id = p_variante_id;
  end if;
end;
$$;

-- Abate p_quantidade dos lotes mais antigos (FIFO) daquela variação;
-- devolve o detalhamento de quanto saiu de cada lote (usado pra gravar
-- itens_venda_lotes e permitir cancelamento preciso depois).
create or replace function public.consumir_estoque_fifo(p_variante_id uuid, p_quantidade integer)
returns table (lote_id uuid, quantidade integer, custo_unitario numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lote record;
  v_restante integer := p_quantidade;
  v_abate integer;
begin
  for v_lote in
    select le.id, le.quantidade_restante, le.custo_unitario
      from public.lotes_estoque le
      where le.variante_id = p_variante_id and le.quantidade_restante > 0
      order by le.created_at asc
      for update
  loop
    exit when v_restante <= 0;

    v_abate := least(v_restante, v_lote.quantidade_restante);

    update public.lotes_estoque
    set quantidade_restante = quantidade_restante - v_abate
    where id = v_lote.id;

    lote_id := v_lote.id;
    quantidade := v_abate;
    custo_unitario := v_lote.custo_unitario;
    return next;

    v_restante := v_restante - v_abate;
  end loop;

  if v_restante > 0 then
    raise exception 'Estoque insuficiente para um dos produtos';
  end if;
end;
$$;

-- receber_compra agora cria um lote por item em vez de sobrescrever
-- custo/preço direto na variação.
create or replace function public.receber_compra(p_compra_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item record;
  v_user_id uuid := auth.uid();
  v_compra record;
  v_fornecedor_nome text;
  v_descricao text;
  v_margem numeric;
  v_variante record;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente', 'estoquista') then
    raise exception 'Sem permissão para receber compras';
  end if;

  select * into v_compra from public.compras where id = p_compra_id for update;
  if v_compra.id is null then
    raise exception 'Compra não encontrada';
  end if;
  if v_compra.status <> 'rascunho' then
    raise exception 'Compra já foi recebida ou cancelada';
  end if;

  if not exists (select 1 from public.itens_compra where compra_id = p_compra_id) then
    raise exception 'Compra sem itens';
  end if;

  select nome into v_fornecedor_nome from public.fornecedores where id = v_compra.fornecedor_id;
  v_descricao := 'Compra de ' || coalesce(v_fornecedor_nome, 'fornecedor');

  select coalesce(margem_padrao_preco_venda, 150) into v_margem
    from public.configuracoes_empresa limit 1;
  v_margem := coalesce(v_margem, 150);

  for v_item in
    select variante_id, quantidade, custo_unitario, preco_venda_definido
      from public.itens_compra where compra_id = p_compra_id
  loop
    insert into public.movimentacoes_estoque (variante_id, tipo, quantidade, motivo, origem, user_id)
    values (v_item.variante_id, 'entrada', v_item.quantidade, v_descricao, 'compra', v_user_id);

    select preco_venda into v_variante from public.produto_variantes where id = v_item.variante_id;

    insert into public.lotes_estoque
      (variante_id, custo_unitario, preco_venda, quantidade_inicial, quantidade_restante, compra_id)
    values (
      v_item.variante_id,
      v_item.custo_unitario,
      coalesce(
        v_item.preco_venda_definido,
        case
          when v_variante.preco_venda = 0 then round(v_item.custo_unitario * (1 + v_margem / 100), 2)
          else v_variante.preco_venda
        end
      ),
      v_item.quantidade,
      v_item.quantidade,
      p_compra_id
    );

    perform public.sincronizar_preco_custo_vigente(v_item.variante_id);
  end loop;

  update public.compras
  set status = 'recebida', recebida_em = now(), recebida_por = v_user_id
  where id = p_compra_id;

  insert into public.audit_logs (user_id, action, entity, entity_id)
  values (v_user_id, 'receber', 'compras', p_compra_id::text);
end;
$$;

-- finalizar_venda agora consome os lotes em ordem FIFO em vez de só abater
-- um saldo flat, e grava de qual(is) lote(s) cada linha saiu.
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
  v_item_venda_id uuid;
  v_consumo record;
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
    )
    returning id into v_item_venda_id;

    for v_consumo in
      select * from public.consumir_estoque_fifo(
        (v_item ->> 'variante_id')::uuid, (v_item ->> 'quantidade')::integer
      )
    loop
      insert into public.itens_venda_lotes (item_venda_id, lote_id, quantidade)
      values (v_item_venda_id, v_consumo.lote_id, v_consumo.quantidade);
    end loop;

    insert into public.movimentacoes_estoque (variante_id, tipo, quantidade, motivo, origem, user_id)
    values (
      (v_item ->> 'variante_id')::uuid,
      'saida',
      (v_item ->> 'quantidade')::integer,
      v_descricao,
      'venda',
      v_user_id
    );

    perform public.sincronizar_preco_custo_vigente((v_item ->> 'variante_id')::uuid);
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

-- cancelar_venda devolve a quantidade exatamente aos lotes de onde saiu
-- (via itens_venda_lotes), em vez de só somar de volta um saldo flat.
create or replace function public.cancelar_venda(p_venda_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_venda record;
  v_item record;
  v_lote record;
  v_mov record;
  v_caixa_aberto_id uuid;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para cancelar vendas';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Informe o motivo do cancelamento';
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
      v_mov.forma_pagamento_id, p_venda_id, v_mov.id, v_user_id, v_user_id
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
      p_venda_id, v_mov.id, v_user_id, v_user_id
    );
  end loop;

  update public.vendas set status = 'cancelada' where id = p_venda_id;

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, 'cancel', 'vendas', p_venda_id::text, jsonb_build_object('motivo', p_motivo, 'total', v_venda.total));
end;
$$;

-- Substitui o insert direto em movimentacoes_estoque feito hoje por
-- src/server/actions/estoque/movements.ts (createMovimentacao) — fecha o
-- único caminho que ainda escrevia estoque fora de uma função SQL.
create or replace function public.ajustar_estoque(
  p_variante_id uuid,
  p_tipo text,
  p_quantidade integer,
  p_motivo text,
  p_origem text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_variante record;
  v_estoque_atual integer;
  v_movimentacao_id uuid;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente', 'estoquista') then
    raise exception 'Sem permissão para ajustar estoque';
  end if;
  if p_tipo not in ('entrada', 'saida') then
    raise exception 'Tipo de movimentação inválido';
  end if;
  if p_quantidade <= 0 then
    raise exception 'Quantidade deve ser maior que zero';
  end if;

  select custo, preco_venda into v_variante from public.produto_variantes where id = p_variante_id;
  if v_variante is null then
    raise exception 'Produto não encontrado';
  end if;

  if p_tipo = 'saida' then
    select coalesce(sum(case when tipo = 'entrada' then quantidade else -quantidade end), 0)
      into v_estoque_atual
      from public.movimentacoes_estoque
      where variante_id = p_variante_id;

    if p_quantidade > v_estoque_atual then
      raise exception 'Estoque insuficiente (disponível: %)', v_estoque_atual;
    end if;

    perform public.consumir_estoque_fifo(p_variante_id, p_quantidade);
  else
    -- Ajuste manual não é compra — não dispara sugestão de reajuste, só
    -- estende a fila com um lote de continuação no preço/custo vigente.
    insert into public.lotes_estoque
      (variante_id, custo_unitario, preco_venda, quantidade_inicial, quantidade_restante)
    values (p_variante_id, v_variante.custo, v_variante.preco_venda, p_quantidade, p_quantidade);
  end if;

  insert into public.movimentacoes_estoque (variante_id, tipo, quantidade, motivo, origem, user_id)
  values (p_variante_id, p_tipo, p_quantidade, p_motivo, p_origem, v_user_id)
  returning id into v_movimentacao_id;

  perform public.sincronizar_preco_custo_vigente(p_variante_id);

  insert into public.audit_logs (user_id, action, entity, entity_id, metadata)
  values (v_user_id, p_tipo, 'movimentacoes_estoque', v_movimentacao_id::text,
    jsonb_build_object('variante_id', p_variante_id, 'quantidade', p_quantidade));

  return v_movimentacao_id;
end;
$$;

grant execute on function public.ajustar_estoque(uuid, text, integer, text, text) to authenticated;

-- Edição manual de custo/preço no editor de produto (updateVariante): além
-- do cache, atualiza o lote ativo (mais antigo com saldo) pra correção não
-- ser apagada na próxima vez que sincronizar_preco_custo_vigente rodar.
create or replace function public.ajustar_preco_vigente(
  p_variante_id uuid,
  p_custo numeric,
  p_preco_venda numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_lote_id uuid;
begin
  if v_user_id is null or public.current_user_role() not in ('admin', 'gerente') then
    raise exception 'Sem permissão para editar produtos';
  end if;

  update public.produto_variantes
  set custo = p_custo, preco_venda = p_preco_venda
  where id = p_variante_id;

  select id into v_lote_id
    from public.lotes_estoque
    where variante_id = p_variante_id and quantidade_restante > 0
    order by created_at asc
    limit 1;

  if v_lote_id is not null then
    update public.lotes_estoque
    set custo_unitario = p_custo, preco_venda = p_preco_venda
    where id = v_lote_id;
  end if;
end;
$$;

grant execute on function public.ajustar_preco_vigente(uuid, numeric, numeric) to authenticated;

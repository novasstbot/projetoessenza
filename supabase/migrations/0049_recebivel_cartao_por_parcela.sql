-- Recebível de cartão parcelado estava sendo criado como 1 lançamento só,
-- com o valor total e 1 data prevista (hoje + prazo_dias da modalidade).
-- Na prática a adquirente paga parcela por parcela, cada uma numa data
-- (geralmente ~30 dias uma da outra) — por isso o campo de % de
-- antecipação já existia por recebível, pensado pra cada parcela ser
-- antecipada/baixada separadamente. Passa a criar 1 recebível por parcela.

alter table public.recebiveis_cartao
  add column numero_parcela int not null default 1;

-- Um venda_pagamento (pagamento no cartão) agora pode gerar várias linhas
-- de recebível (uma por parcela) — não faz mais sentido ser único.
alter table public.recebiveis_cartao
  drop constraint if exists recebiveis_cartao_venda_pagamento_id_key;

create index if not exists recebiveis_cartao_venda_pagamento_id_idx
  on public.recebiveis_cartao (venda_pagamento_id);

create or replace function public.finalizar_venda(
  p_itens jsonb,
  p_pagamentos jsonb,
  p_desconto numeric default 0,
  p_cliente_id uuid default null,
  p_autorizacao_id uuid default null,
  p_parcela integer default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caixa_id uuid;
  v_caixa_aberto_em timestamptz;
  v_venda_id uuid;
  v_subtotal numeric := 0;
  v_total numeric;
  v_total_pagamentos numeric;
  v_item jsonb;
  v_pagamento jsonb;
  v_variante record;
  v_preco_item numeric;
  v_conta record;
  v_forma record;
  v_modalidade record;
  v_venda_pagamento_id uuid;
  v_item_venda_id uuid;
  v_consumo record;
  v_valor_liquido numeric;
  v_valor_parcela_base numeric;
  v_valor_parcela numeric;
  v_valor_liquido_parcela numeric;
  v_parcela_idx integer;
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

  select id, aberto_em into v_caixa_id, v_caixa_aberto_em from public.caixas where status = 'aberto' limit 1;
  if v_caixa_id is null then
    raise exception 'Nenhum caixa aberto';
  end if;

  if (v_caixa_aberto_em at time zone 'America/Sao_Paulo')::date < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'O caixa aberto é de um dia anterior. Feche-o e abra um novo caixa antes de registrar vendas.';
  end if;

  if p_itens is null or jsonb_array_length(p_itens) = 0 then
    raise exception 'Venda sem itens';
  end if;

  for v_item in select * from jsonb_array_elements(p_itens)
  loop
    select pv.id, pv.nome, pv.preco_venda, pv.custo, pv.precos_parcelados into v_variante
      from public.produto_variantes pv
      join public.produtos p on p.id = pv.produto_id
      where pv.id = (v_item ->> 'variante_id')::uuid and pv.ativo = true and p.ativo = true
      for update of pv;

    if v_variante.id is null then
      raise exception 'Produto inválido ou inativo';
    end if;

    v_preco_item := case
      when p_parcela is not null then (v_variante.precos_parcelados ->> p_parcela::text)::numeric
      else v_variante.preco_venda
    end;
    if p_parcela is not null and coalesce(v_preco_item, 0) <= 0 then
      raise exception 'Produto "%" não tem preço configurado para %x parcelas', v_variante.nome, p_parcela;
    end if;

    select coalesce(sum(case when tipo = 'entrada' then quantidade else -quantidade end), 0)
      into v_estoque_atual
      from public.movimentacoes_estoque
      where variante_id = v_variante.id;

    if (v_item ->> 'quantidade')::integer > v_estoque_atual then
      raise exception 'Estoque insuficiente para um dos produtos (disponível: %)', v_estoque_atual;
    end if;

    v_subtotal := v_subtotal + (v_preco_item * (v_item ->> 'quantidade')::integer);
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
      where current_date between data_inicio and data_fim and ativo
      order by data_inicio desc limit 1;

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
    select preco_venda, custo, precos_parcelados into v_variante
      from public.produto_variantes where id = (v_item ->> 'variante_id')::uuid;

    v_preco_item := case
      when p_parcela is not null then (v_variante.precos_parcelados ->> p_parcela::text)::numeric
      else v_variante.preco_venda
    end;

    insert into public.itens_venda (venda_id, variante_id, quantidade, preco_unitario, custo_unitario, subtotal)
    values (
      v_venda_id,
      (v_item ->> 'variante_id')::uuid,
      (v_item ->> 'quantidade')::integer,
      v_preco_item,
      v_variante.custo,
      v_preco_item * (v_item ->> 'quantidade')::integer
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

    if v_forma.usa_operadora and v_pagamento ->> 'vencimento' is not null then
      raise exception 'Forma de pagamento com operadora não pode ter parcela com data; use uma forma sem operadora pro parcelamento próprio';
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

      -- 1 recebível por parcela: a adquirente paga parcela por parcela, não
      -- o valor cheio de uma vez. Primeira parcela cai em prazo_dias; cada
      -- parcela seguinte ~30 dias depois da anterior. Última parcela leva a
      -- sobra do arredondamento.
      v_valor_parcela_base := round((v_pagamento ->> 'valor')::numeric / v_modalidade.parcelas, 2);

      for v_parcela_idx in 1..v_modalidade.parcelas loop
        v_valor_parcela := case
          when v_parcela_idx = v_modalidade.parcelas
            then (v_pagamento ->> 'valor')::numeric - v_valor_parcela_base * (v_modalidade.parcelas - 1)
          else v_valor_parcela_base
        end;
        v_valor_liquido_parcela := v_valor_parcela * (1 - v_modalidade.taxa_percentual / 100);

        insert into public.recebiveis_cartao
          (venda_pagamento_id, operadora_id, operadora_modalidade_id, venda_id, valor_bruto, taxa_percentual,
           valor_liquido, taxa_antecipacao_percentual, parcelas, numero_parcela, data_venda,
           data_prevista_recebimento, conta_destino_id)
        values (
          v_venda_pagamento_id, v_modalidade.operadora_id, v_modalidade.id, v_venda_id, v_valor_parcela,
          v_modalidade.taxa_percentual, v_valor_liquido_parcela, v_modalidade.taxa_antecipacao_percentual,
          v_modalidade.parcelas, v_parcela_idx, now(),
          (current_date + v_modalidade.prazo_dias + 30 * (v_parcela_idx - 1)), v_modalidade.conta_destino_id
        );
      end loop;
    elsif v_pagamento ->> 'vencimento' is not null then
      insert into public.venda_pagamentos (venda_id, forma_pagamento_id, valor)
      values (v_venda_id, (v_pagamento ->> 'forma_pagamento_id')::uuid, (v_pagamento ->> 'valor')::numeric);

      insert into public.contas_receber (descricao, valor, vencimento, cliente_id, venda_id, user_id)
      values (
        v_descricao || ' — ' || (select nome from public.formas_pagamento where id = v_forma.id),
        (v_pagamento ->> 'valor')::numeric,
        (v_pagamento ->> 'vencimento')::date,
        p_cliente_id,
        v_venda_id,
        v_user_id
      );
    else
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

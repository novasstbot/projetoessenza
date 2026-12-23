"use server";

import { createClient } from "@/lib/supabase/server";
import { unwrapRelacao } from "@/lib/supabase/relations";
import { resolverThumb, resolverMedium } from "@/lib/produtos/imagem";
import { requireRole } from "@/server/auth/session";
import { buildTotaisPorCaixa } from "@/lib/caixa/totais";

function dozeMesesAtras() {
  const d = new Date();
  d.setMonth(d.getMonth() - 12);
  return d.toISOString();
}

export async function getVendasPeriodo() {
  await requireRole(["admin", "gerente", "vendedor"]);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vendas")
    .select(
      "id, total, desconto, status, created_at, customers(id, full_name), itens_venda(quantidade, preco_unitario, custo_unitario, subtotal, produto_variantes(nome)), venda_pagamentos(valor, formas_pagamento(nome))",
    )
    .gte("created_at", dozeMesesAtras())
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);

  return data;
}

export async function getCaixasPeriodo() {
  await requireRole(["admin", "gerente"]);

  const supabase = await createClient();

  const { data: caixas, error: caixasError } = await supabase
    .from("caixas")
    .select("id, status, valor_abertura, aberto_em, fechado_em, valor_fechamento_informado")
    .gte("aberto_em", dozeMesesAtras())
    .order("aberto_em", { ascending: false });
  if (caixasError) throw new Error(caixasError.message);

  const caixaIds = (caixas ?? []).map((c) => c.id);
  const { data: movimentos, error: movError } =
    caixaIds.length > 0
      ? await supabase
          .from("movimentacoes_caixa")
          .select("caixa_id, tipo, categoria, valor, created_at")
          .in("caixa_id", caixaIds)
      : { data: [], error: null };
  if (movError) throw new Error(movError.message);

  const totaisPorCaixa = buildTotaisPorCaixa(movimentos ?? []);

  const caixasComTotais = (caixas ?? []).map((c) => {
    const totais = totaisPorCaixa.get(c.id) ?? { entradas: 0, saidas: 0 };
    const esperado = c.valor_abertura + totais.entradas - totais.saidas;
    const diferenca =
      c.valor_fechamento_informado !== null ? c.valor_fechamento_informado - esperado : null;
    return { ...c, entradas: totais.entradas, saidas: totais.saidas, esperado, diferenca };
  });

  // Bruto (não agregado por categoria aqui) pra quem exibe poder filtrar por
  // período no cliente, igual já faz com vendas e caixas.
  return { caixas: caixasComTotais, movimentos: movimentos ?? [] };
}

export async function getEstoqueAtualDetalhado() {
  await requireRole(["admin", "gerente", "vendedor"]);

  const supabase = await createClient();
  const [{ data: variantes, error: variantesError }, { data: estoqueAtual, error: estoqueError }] =
    await Promise.all([
      supabase
        .from("produto_variantes")
        .select(
          "id, nome, codigo_interno, estoque_minimo, validade, custo, preco_venda, variante_imagens(id, path_thumb, path_medium, principal, ordem), produtos!inner(nome, ativo, produto_imagens(id, path_thumb, path_medium, principal, ordem), categorias(imagem_thumb, imagem_medium))",
        )
        .eq("ativo", true)
        .eq("produtos.ativo", true)
        .order("nome"),
      supabase.from("estoque_atual").select("variante_id, quantidade_atual"),
    ]);
  if (variantesError) throw new Error(variantesError.message);
  if (estoqueError) throw new Error(estoqueError.message);

  const varianteIds = (variantes ?? []).map((v) => v.id);
  const { data: lotes, error: lotesError } =
    varianteIds.length > 0
      ? await supabase
          .from("lotes_estoque")
          .select("variante_id, quantidade_restante, custo_unitario, preco_venda")
          .in("variante_id", varianteIds)
          .order("created_at", { ascending: true })
      : { data: [], error: null };
  if (lotesError) throw new Error(lotesError.message);

  // Mesma lógica de numeração/filtro usada em /estoque: numera na ordem de
  // criação (1 = mais antigo, nunca renumera) e só mantém lotes com saldo.
  const lotesAtivosPorVariante = new Map<
    string,
    { numero: number; quantidade_restante: number; custo_unitario: number; preco_venda: number }[]
  >();
  const contadorPorVariante = new Map<string, number>();
  for (const lote of lotes ?? []) {
    const numero = (contadorPorVariante.get(lote.variante_id) ?? 0) + 1;
    contadorPorVariante.set(lote.variante_id, numero);
    if (lote.quantidade_restante > 0) {
      const lista = lotesAtivosPorVariante.get(lote.variante_id) ?? [];
      lista.push({
        numero,
        quantidade_restante: lote.quantidade_restante,
        custo_unitario: lote.custo_unitario,
        preco_venda: lote.preco_venda,
      });
      lotesAtivosPorVariante.set(lote.variante_id, lista);
    }
  }

  const quantidadePorVariante = new Map(
    (estoqueAtual ?? []).map((item) => [item.variante_id, item.quantidade_atual]),
  );

  return (variantes ?? []).map((v) => {
    const produtoDaVariante = unwrapRelacao(v.produtos);
    return {
      id: v.id,
      nome: v.nome,
      produto_nome: produtoDaVariante?.nome ?? "—",
      codigo_interno: v.codigo_interno,
      estoque_minimo: v.estoque_minimo,
      validade: v.validade,
      custo: v.custo,
      preco_venda: v.preco_venda,
      quantidade_atual: quantidadePorVariante.get(v.id) ?? 0,
      tem_movimentacao: quantidadePorVariante.has(v.id),
      imagem_thumb: resolverThumb(
        { variante_imagens: v.variante_imagens },
        { produto_imagens: produtoDaVariante?.produto_imagens ?? [] },
        unwrapRelacao(produtoDaVariante?.categorias),
      ),
      imagem_medium: resolverMedium(
        { variante_imagens: v.variante_imagens },
        { produto_imagens: produtoDaVariante?.produto_imagens ?? [] },
        unwrapRelacao(produtoDaVariante?.categorias),
      ),
      lotes: lotesAtivosPorVariante.get(v.id) ?? [],
    };
  });
}

export async function getMovimentacoesEstoquePeriodo() {
  await requireRole(["admin", "gerente", "vendedor"]);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("movimentacoes_estoque")
    .select(
      "id, variante_id, tipo, quantidade, motivo, origem, created_at, produto_variantes(nome, codigo_interno)",
    )
    .gte("created_at", dozeMesesAtras())
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);

  return data;
}

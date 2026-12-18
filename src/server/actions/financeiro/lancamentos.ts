"use server";

import { createClient } from "@/lib/supabase/server";
import { unwrapRelacao } from "@/lib/supabase/relations";
import { requireRole } from "@/server/auth/session";
import { recebivelSituacaoLabels } from "@/modules/financeiro/types";
import type { LancamentoFinanceiro, RecebivelCartaoSituacao } from "@/modules/financeiro/types";

function statusContaLabel(status: string, vencimento: string, hoje: string) {
  if (status === "pago" || status === "recebido") return status === "pago" ? "Pago" : "Recebido";
  if (status === "cancelado") return "Cancelado";
  return vencimento < hoje ? "Atrasado" : "Pendente";
}

export async function getLancamentosFinanceiros(
  range: { from: string; to: string } | null,
): Promise<LancamentoFinanceiro[]> {
  await requireRole(["admin", "gerente"]);

  const supabase = await createClient();
  const hoje = new Date().toISOString().slice(0, 10);

  let contasPagarQuery = supabase
    .from("contas_pagar")
    .select(
      "id, descricao, categoria, valor, vencimento, status, compra_id, fornecedor_id, conta_financeira_id, compras(status), fornecedores(nome)",
    );
  let contasReceberQuery = supabase
    .from("contas_receber")
    .select(
      "id, descricao, valor, vencimento, status, cliente_id, conta_financeira_id, customers(full_name)",
    );
  let recebiveisQuery = supabase
    .from("recebiveis_cartao")
    .select(
      "id, valor_liquido, valor_recebido, taxa_antecipacao_percentual, data_prevista_recebimento, situacao, antecipado, parcelas, numero_parcela, operadoras_cartao(nome, tipo)",
    );
  let caixasQuery = supabase
    .from("caixas")
    .select("id, valor_fechamento_informado, valor_abertura, fechado_em")
    .eq("status", "fechado");

  if (range) {
    contasPagarQuery = contasPagarQuery.gte("vencimento", range.from).lte("vencimento", range.to);
    contasReceberQuery = contasReceberQuery
      .gte("vencimento", range.from)
      .lte("vencimento", range.to);
    recebiveisQuery = recebiveisQuery
      .gte("data_prevista_recebimento", range.from)
      .lte("data_prevista_recebimento", range.to);
    caixasQuery = caixasQuery
      .gte("fechado_em", `${range.from}T00:00:00`)
      .lte("fechado_em", `${range.to}T23:59:59`);
  }

  const [{ data: contasPagar }, { data: contasReceber }, { data: recebiveis }, { data: caixas }] =
    await Promise.all([contasPagarQuery, contasReceberQuery, recebiveisQuery, caixasQuery]);

  const lancamentos: LancamentoFinanceiro[] = [];

  for (const c of contasPagar ?? []) {
    const fornecedor = unwrapRelacao(c.fornecedores);
    const compra = unwrapRelacao(c.compras);
    lancamentos.push({
      id: `pagar-${c.id}`,
      tipo: "pagar",
      origem: c.compra_id ? "compra" : "manual",
      descricao: fornecedor?.nome ? `${c.descricao} — ${fornecedor.nome}` : c.descricao,
      data: c.vencimento,
      valor: c.valor,
      statusLabel: statusContaLabel(c.status, c.vencimento, hoje),
      entidadeId: c.id,
      statusRaw: c.status,
      descricaoRaw: c.descricao,
      categoria: c.categoria,
      fornecedorId: c.fornecedor_id,
      clienteId: null,
      compraId: c.compra_id,
      compraStatus: compra?.status ?? null,
      valorRecebido: null,
      taxaAntecipacaoPercentual: null,
      contaFinanceiraId: c.conta_financeira_id,
    });
  }

  for (const c of contasReceber ?? []) {
    const cliente = unwrapRelacao(c.customers);
    lancamentos.push({
      id: `receber-${c.id}`,
      tipo: "receber",
      origem: "manual",
      descricao: cliente?.full_name ? `${c.descricao} — ${cliente.full_name}` : c.descricao,
      data: c.vencimento,
      valor: c.valor,
      statusLabel: statusContaLabel(c.status, c.vencimento, hoje),
      entidadeId: c.id,
      statusRaw: c.status,
      descricaoRaw: c.descricao,
      categoria: null,
      fornecedorId: null,
      clienteId: c.cliente_id,
      compraId: null,
      compraStatus: null,
      valorRecebido: null,
      taxaAntecipacaoPercentual: null,
      contaFinanceiraId: c.conta_financeira_id,
    });
  }

  for (const r of recebiveis ?? []) {
    const operadora = unwrapRelacao(r.operadoras_cartao);
    const situacao = r.situacao as RecebivelCartaoSituacao;
    const parcelaInfo = r.parcelas > 1 ? ` (${r.numero_parcela}/${r.parcelas})` : "";
    lancamentos.push({
      id: `recebivel-${r.id}`,
      tipo: "receber",
      origem: operadora?.tipo === "boleto" ? "boleto" : "cartao",
      descricao: `Venda — ${operadora?.nome ?? "—"}${parcelaInfo}`,
      data: r.data_prevista_recebimento,
      valor: r.valor_liquido,
      statusLabel: recebivelSituacaoLabels[situacao] + (r.antecipado ? " (antecipado)" : ""),
      entidadeId: r.id,
      statusRaw: situacao,
      descricaoRaw: "",
      categoria: null,
      fornecedorId: null,
      clienteId: null,
      compraId: null,
      compraStatus: null,
      valorRecebido: r.valor_recebido,
      taxaAntecipacaoPercentual: r.taxa_antecipacao_percentual,
      contaFinanceiraId: null,
    });
  }

  for (const c of caixas ?? []) {
    lancamentos.push({
      id: `caixa-${c.id}`,
      tipo: "caixa",
      origem: "caixa",
      descricao: "Caixa fechado",
      data: c.fechado_em ?? "",
      valor: c.valor_fechamento_informado ?? c.valor_abertura,
      statusLabel: "Fechado",
      entidadeId: c.id,
      statusRaw: "fechado",
      descricaoRaw: "",
      categoria: null,
      fornecedorId: null,
      clienteId: null,
      compraId: null,
      compraStatus: null,
      valorRecebido: null,
      taxaAntecipacaoPercentual: null,
      contaFinanceiraId: null,
    });
  }

  lancamentos.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));

  return lancamentos;
}

"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/server/auth/session";
import { novaCompraSchema, type NovaCompraValues } from "@/modules/compras/schemas";
import type { ResumoExclusaoCompra } from "@/modules/compras/types";

// Compra, itens e lançamento financeiro (pagamento à vista na hora, ou
// conta a pagar pendente pro caso a prazo) acontecem numa transação só
// dentro do RPC — "receber compra" cuida só de estoque a partir de agora.
export async function criarCompra(values: NovaCompraValues) {
  await requireRole(["admin", "gerente", "estoquista"]);
  const parsed = novaCompraSchema.parse(values);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("criar_compra", {
    p_fornecedor_id: parsed.fornecedor_id,
    p_itens: parsed.itens,
    p_observacao: parsed.observacao || null,
    p_forma_pagamento: parsed.formaPagamento,
    p_vencimento_pagamento:
      parsed.formaPagamento === "a_prazo" ? parsed.vencimentoPagamento : null,
    p_parcelas: parsed.formaPagamento === "a_prazo" ? parsed.parcelas : 1,
    p_valor_frete: parsed.valorFrete,
    p_conta_financeira_id:
      parsed.formaPagamento === "a_vista" ? parsed.contaFinanceiraId : null,
  });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/compras");
  revalidatePath("/financeiro");

  return data as string;
}

export async function getDetalhesCompra(compraId: string) {
  await requireRole(["admin", "gerente", "estoquista"]);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("compras")
    .select(
      "id, status, observacao, created_at, recebida_em, forma_pagamento, vencimento_pagamento, parcelas, valor_frete, fornecedores(nome, cnpj_cpf), itens_compra(quantidade, custo_unitario, subtotal, produto_variantes(nome, codigo_interno, produtos(nome)))",
    )
    .eq("id", compraId)
    .single();

  if (error) throw new Error(error.message);

  return data;
}

export async function receberCompra(compraId: string) {
  await requireRole(["admin", "gerente", "estoquista"]);

  const supabase = await createClient();
  const { error } = await supabase.rpc("receber_compra", { p_compra_id: compraId });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/compras");
  revalidatePath("/estoque");
  revalidatePath("/produtos");
  revalidatePath("/financeiro");
  revalidatePath("/dashboard");
}

export async function cancelarCompra(compraId: string) {
  await requireRole(["admin", "gerente", "estoquista"]);

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_compra", { p_compra_id: compraId });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/compras");
  revalidatePath("/financeiro");
}

// Vínculos que a UI mostra antes de confirmar a exclusão definitiva — valor
// financeiro que será removido e, por produto, quanto do estoque recebido
// por essa compra ainda será retirado (e se isso zeraria em vez de negativar).
export async function getResumoExclusaoCompra(compraId: string): Promise<ResumoExclusaoCompra> {
  await requireRole(["admin", "gerente"]);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("resumo_exclusao_compra", { p_compra_id: compraId });

  if (error) throw new Error(error.message);

  return data as ResumoExclusaoCompra;
}

// Exclusão definitiva (diferente de cancelar): remove compra, itens e
// lançamento financeiro. Reverte o estoque ainda disponível vindo dessa
// compra, sem nunca deixar o saldo negativo (zera em vez de negativar).
export async function excluirCompra(compraId: string) {
  await requireRole(["admin", "gerente"]);

  const supabase = await createClient();
  const { error } = await supabase.rpc("excluir_compra", { p_compra_id: compraId });

  if (error) throw new Error(error.message);

  revalidatePath("/compras");
  revalidatePath("/financeiro");
  revalidatePath("/estoque");
  revalidatePath("/produtos");
  revalidatePath("/dashboard");
}

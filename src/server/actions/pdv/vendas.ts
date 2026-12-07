"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/server/auth/session";
import { confirmarSenhaAutorizador } from "@/server/actions/pdv/autorizacao-desconto";
import {
  finalizarVendaSchema,
  cancelarVendaSchema,
  type FinalizarVendaValues,
  type CancelarVendaValues,
} from "@/modules/pdv/schemas";
export async function finalizarVenda(values: FinalizarVendaValues) {
  await requireRole(["admin", "gerente", "vendedor"]);
  const parsed = finalizarVendaSchema.parse(values);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("finalizar_venda", {
    p_itens: parsed.itens,
    p_pagamentos: parsed.pagamentos,
    p_desconto: parsed.desconto,
    p_cliente_id: parsed.clienteId ?? null,
    p_autorizacao_id: parsed.autorizacaoId ?? null,
    p_parcela: parsed.tipoPagamento === "parcelado" ? parsed.parcela ?? null : null,
  });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/pdv");
  revalidatePath("/estoque");
  revalidatePath("/caixa");

  return data as string;
}

export async function getVendasCaixa(caixaId: string) {
  await requireRole(["admin", "gerente", "vendedor"]);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vendas")
    .select(
      "id, total, desconto, status, created_at, customers(full_name), itens_venda(quantidade, preco_unitario, subtotal, produto_variantes(nome)), venda_pagamentos(valor, formas_pagamento(nome))",
    )
    .eq("caixa_id", caixaId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return data;
}

export async function cancelarVenda(vendaId: string, values: CancelarVendaValues) {
  await requireRole(["admin", "gerente", "vendedor"]);
  const parsed = cancelarVendaSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_venda", {
    p_venda_id: vendaId,
    p_motivo: parsed.motivo,
    p_codigo_autorizacao: parsed.codigoAutorizacao || null,
    p_autorizacao_id: parsed.autorizacaoId || null,
  });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/pdv");
  revalidatePath("/estoque");
  revalidatePath("/caixa");
}

// Gerado em Configurações (admin/gerente) e repassado por telefone pro
// operador de caixa digitar no PDV — libera cancelamento sem presença física.
export async function gerarCodigoCancelamento() {
  await requireRole(["admin", "gerente"]);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("gerar_codigo_cancelamento");

  if (error) {
    throw new Error(error.message);
  }

  return data as string;
}

// Admin/gerente presente no terminal, digita a própria senha pra liberar
// o cancelamento — mesmo mecanismo que já existia pro desconto.
export async function autorizarCancelamentoPorSenha(values: { userId: string; password: string }) {
  await requireRole(["admin", "gerente", "vendedor"]);

  await confirmarSenhaAutorizador(values.userId, values.password);

  const supabase = await createClient();
  const { data: autorizacaoId, error } = await supabase.rpc("criar_autorizacao_cancelamento", {
    p_aprovado_por: values.userId,
  });

  if (error) {
    throw new Error(error.message);
  }

  return autorizacaoId as string;
}

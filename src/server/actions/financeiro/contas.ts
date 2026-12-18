"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/server/auth/session";
import {
  contaPagarSchema,
  contaReceberSchema,
  baixarContaSchema,
  estornoSchema,
  type ContaPagarFormValues,
  type ContaReceberFormValues,
  type BaixarContaFormValues,
  type EstornoFormValues,
} from "@/modules/financeiro/schemas";

export async function criarContaPagar(values: ContaPagarFormValues) {
  const profile = await requireRole(["admin", "gerente"]);
  const parsed = contaPagarSchema.parse(values);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contas_pagar")
    .insert({
      descricao: parsed.descricao,
      categoria: parsed.categoria,
      valor: parsed.valor,
      vencimento: parsed.vencimento,
      fornecedor_id: parsed.fornecedorId || null,
      user_id: profile.id,
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "create",
    entity: "contas_pagar",
    entity_id: data.id,
  });

  revalidatePath("/financeiro");
  revalidatePath("/dashboard");
}

export async function criarContaReceber(values: ContaReceberFormValues) {
  const profile = await requireRole(["admin", "gerente"]);
  const parsed = contaReceberSchema.parse(values);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contas_receber")
    .insert({
      descricao: parsed.descricao,
      valor: parsed.valor,
      vencimento: parsed.vencimento,
      cliente_id: parsed.clienteId || null,
      user_id: profile.id,
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "create",
    entity: "contas_receber",
    entity_id: data.id,
  });

  revalidatePath("/financeiro");
  revalidatePath("/dashboard");
}

export async function atualizarContaPagar(contaId: string, values: ContaPagarFormValues) {
  const profile = await requireRole(["admin", "gerente"]);
  const parsed = contaPagarSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("atualizar_conta_pagar", {
    p_id: contaId,
    p_descricao: parsed.descricao,
    p_categoria: parsed.categoria,
    p_valor: parsed.valor,
    p_vencimento: parsed.vencimento,
    p_fornecedor_id: parsed.fornecedorId || null,
    p_conta_financeira_id: parsed.contaFinanceiraId || null,
  });

  if (error) throw new Error(error.message);

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "update",
    entity: "contas_pagar",
    entity_id: contaId,
  });

  revalidatePath("/financeiro");
  revalidatePath("/dashboard");
}

export async function cancelarContaPagar(contaId: string, values: EstornoFormValues) {
  await requireRole(["admin", "gerente"]);
  const parsed = estornoSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_conta_pagar", {
    p_id: contaId,
    p_motivo: parsed.motivo,
  });

  if (error) throw new Error(error.message);

  revalidatePath("/financeiro");
  revalidatePath("/dashboard");
}

export async function atualizarContaReceber(contaId: string, values: ContaReceberFormValues) {
  const profile = await requireRole(["admin", "gerente"]);
  const parsed = contaReceberSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("atualizar_conta_receber", {
    p_id: contaId,
    p_descricao: parsed.descricao,
    p_valor: parsed.valor,
    p_vencimento: parsed.vencimento,
    p_cliente_id: parsed.clienteId || null,
    p_conta_financeira_id: parsed.contaFinanceiraId || null,
  });

  if (error) throw new Error(error.message);

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "update",
    entity: "contas_receber",
    entity_id: contaId,
  });

  revalidatePath("/financeiro");
  revalidatePath("/dashboard");
}

export async function cancelarContaReceber(contaId: string, values: EstornoFormValues) {
  await requireRole(["admin", "gerente"]);
  const parsed = estornoSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_conta_receber", {
    p_id: contaId,
    p_motivo: parsed.motivo,
  });

  if (error) throw new Error(error.message);

  revalidatePath("/financeiro");
  revalidatePath("/dashboard");
}

export async function baixarContaPagar(contaId: string, values: BaixarContaFormValues) {
  await requireRole(["admin", "gerente"]);
  const parsed = baixarContaSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("baixar_conta_pagar", {
    p_conta_pagar_id: contaId,
    p_conta_financeira_id: parsed.contaFinanceiraId,
  });

  if (error) throw new Error(error.message);

  revalidatePath("/financeiro");
  revalidatePath("/caixa");
  revalidatePath("/dashboard");
}

export async function baixarContaReceber(contaId: string, values: BaixarContaFormValues) {
  await requireRole(["admin", "gerente"]);
  const parsed = baixarContaSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("baixar_conta_receber", {
    p_conta_receber_id: contaId,
    p_conta_financeira_id: parsed.contaFinanceiraId,
  });

  if (error) throw new Error(error.message);

  revalidatePath("/financeiro");
  revalidatePath("/caixa");
  revalidatePath("/dashboard");
}

export async function estornarBaixaContaPagar(contaId: string, values: EstornoFormValues) {
  await requireRole(["admin", "gerente"]);
  const parsed = estornoSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("estornar_baixa_conta_pagar", {
    p_conta_pagar_id: contaId,
    p_motivo: parsed.motivo,
  });

  if (error) throw new Error(error.message);

  revalidatePath("/financeiro");
  revalidatePath("/caixa");
  revalidatePath("/dashboard");
}

export async function estornarBaixaContaReceber(contaId: string, values: EstornoFormValues) {
  await requireRole(["admin", "gerente"]);
  const parsed = estornoSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("estornar_baixa_conta_receber", {
    p_conta_receber_id: contaId,
    p_motivo: parsed.motivo,
  });

  if (error) throw new Error(error.message);

  revalidatePath("/financeiro");
  revalidatePath("/caixa");
  revalidatePath("/dashboard");
}

export async function getExtratoConta(contaId: string) {
  await requireRole(["admin", "gerente"]);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("movimentacoes_financeiras")
    .select(
      "id, tipo, categoria, valor, descricao, created_at, venda_id, movimentacao_caixa_id, conta_pagar_id, conta_receber_id, recebivel_cartao_id, transferencia_grupo_id, estorno_de_id",
    )
    .eq("conta_id", contaId)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) throw new Error(error.message);

  const estornadasIds = new Set(
    (data ?? []).map((m) => m.estorno_de_id).filter((id): id is string => id !== null),
  );

  return (data ?? []).map((m) => ({ ...m, estornada: estornadasIds.has(m.id) }));
}

export async function estornarMovimentacaoFinanceira(
  movimentacaoId: string,
  values: EstornoFormValues,
) {
  await requireRole(["admin", "gerente"]);
  const parsed = estornoSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("estornar_movimentacao_financeira", {
    p_movimentacao_id: movimentacaoId,
    p_motivo: parsed.motivo,
  });

  if (error) throw new Error(error.message);

  revalidatePath("/financeiro");
  revalidatePath("/caixa");
  revalidatePath("/dashboard");
}

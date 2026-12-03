"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/server/auth/session";
import { novaCompraSchema, type NovaCompraValues } from "@/modules/compras/schemas";

export async function criarCompra(values: NovaCompraValues) {
  const profile = await requireRole(["admin", "gerente", "estoquista"]);
  const parsed = novaCompraSchema.parse(values);

  const supabase = await createClient();

  const { data: compra, error: compraError } = await supabase
    .from("compras")
    .insert({
      fornecedor_id: parsed.fornecedor_id,
      observacao: parsed.observacao || null,
      forma_pagamento: parsed.formaPagamento,
      vencimento_pagamento: parsed.vencimentoPagamento || null,
      parcelas: parsed.formaPagamento === "a_prazo" ? parsed.parcelas : 1,
      valor_frete: parsed.valorFrete,
      user_id: profile.id,
    })
    .select("id")
    .single();

  if (compraError) {
    throw new Error(compraError.message);
  }

  const { error: itensError } = await supabase.from("itens_compra").insert(
    parsed.itens.map((item) => ({
      compra_id: compra.id,
      variante_id: item.variante_id,
      quantidade: item.quantidade,
      custo_unitario: item.custo_unitario,
    })),
  );

  if (itensError) {
    await supabase.from("compras").delete().eq("id", compra.id);
    throw new Error(
      itensError.code === "23503"
        ? "Um dos produtos selecionados não existe mais (pode ter sido excluído). Atualize a página e selecione de novo."
        : itensError.message,
    );
  }

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "create",
    entity: "compras",
    entity_id: compra.id,
  });

  revalidatePath("/compras");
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
  const profile = await requireRole(["admin", "gerente", "estoquista"]);

  const supabase = await createClient();
  const { error } = await supabase
    .from("compras")
    .update({ status: "cancelada" })
    .eq("id", compraId)
    .eq("status", "rascunho");

  if (error) {
    throw new Error(error.message);
  }

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "cancelar",
    entity: "compras",
    entity_id: compraId,
  });

  revalidatePath("/compras");
}

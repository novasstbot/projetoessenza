"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/server/auth/session";
import { abrirCaixaSchema, type AbrirCaixaFormValues } from "@/modules/pdv/schemas";
import { fecharCaixaSchema, type FecharCaixaValues } from "@/modules/financeiro/schemas";

export async function abrirCaixa(values: AbrirCaixaFormValues) {
  await requireRole(["admin", "gerente", "vendedor"]);
  const parsed = abrirCaixaSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("abrir_caixa", {
    p_valor_abertura: parsed.valor_abertura,
  });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/pdv");
  revalidatePath("/caixa");
  revalidatePath("/financeiro");
}

export async function fecharCaixa(caixaId: string, values: FecharCaixaValues) {
  await requireRole(["admin", "gerente", "vendedor"]);
  const parsed = fecharCaixaSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("fechar_caixa", {
    p_caixa_id: caixaId,
    p_valor_informado: parsed.valorInformado,
    p_contagem: parsed.contagem ?? null,
    p_observacao: parsed.observacao ?? "",
  });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/pdv");
  revalidatePath("/caixa");
}

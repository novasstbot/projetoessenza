"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/server/auth/session";
import {
  limiteDescontoSchema,
  dataEspecialDescontoSchema,
  type LimiteDescontoFormValues,
  type DataEspecialDescontoFormValues,
} from "@/modules/descontos/schemas";

function normalizeLimite(values: LimiteDescontoFormValues) {
  return {
    limite_tipo: values.limiteTipo,
    limite_valor: values.limiteValor,
    cota_diaria_tipo: values.cotaDiariaTipo ?? null,
    cota_diaria_valor: values.cotaDiariaTipo ? (values.cotaDiariaValor ?? 0) : null,
  };
}

export async function getLimiteDescontoGeral() {
  await requireRole(["admin"]);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("limite_desconto_geral")
    .select("id, limite_tipo, limite_valor, cota_diaria_tipo, cota_diaria_valor, ativo")
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data;
}

export async function upsertLimiteGeral(values: LimiteDescontoFormValues) {
  const profile = await requireRole(["admin"]);
  const parsed = limiteDescontoSchema.parse(values);

  const supabase = await createClient();
  const { data: existente } = await supabase.from("limite_desconto_geral").select("id").maybeSingle();

  const { error } = existente
    ? await supabase.from("limite_desconto_geral").update(normalizeLimite(parsed)).eq("id", existente.id)
    : await supabase.from("limite_desconto_geral").insert(normalizeLimite(parsed));

  if (error) throw new Error(error.message);

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "update",
    entity: "limite_desconto_geral",
  });

  revalidatePath("/configuracoes");
}

export async function toggleLimiteGeralAtivo(id: string, ativo: boolean) {
  const profile = await requireRole(["admin"]);

  const supabase = await createClient();
  const { error } = await supabase.from("limite_desconto_geral").update({ ativo }).eq("id", id);
  if (error) throw new Error(error.message);

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: ativo ? "activate" : "deactivate",
    entity: "limite_desconto_geral",
    entity_id: id,
  });

  revalidatePath("/configuracoes");
}

export async function getLimitesPorVendedor() {
  await requireRole(["admin"]);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("limite_desconto_vendedor")
    .select("id, user_id, limite_tipo, limite_valor, cota_diaria_tipo, cota_diaria_valor, ativo");

  if (error) throw new Error(error.message);
  return data;
}

export async function upsertLimitePorVendedor(userId: string, values: LimiteDescontoFormValues) {
  const profile = await requireRole(["admin"]);
  const parsed = limiteDescontoSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase
    .from("limite_desconto_vendedor")
    .upsert({ user_id: userId, ...normalizeLimite(parsed) }, { onConflict: "user_id" });

  if (error) throw new Error(error.message);

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "update",
    entity: "limite_desconto_vendedor",
    entity_id: userId,
  });

  revalidatePath("/configuracoes");
}

export async function removerLimitePorVendedor(userId: string) {
  const profile = await requireRole(["admin"]);

  const supabase = await createClient();
  const { error } = await supabase.from("limite_desconto_vendedor").delete().eq("user_id", userId);
  if (error) throw new Error(error.message);

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "delete",
    entity: "limite_desconto_vendedor",
    entity_id: userId,
  });

  revalidatePath("/configuracoes");
}

export async function getDatasEspeciais() {
  await requireRole(["admin"]);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("datas_especiais_desconto")
    .select("id, data, descricao, limite_tipo, limite_valor, ativo")
    .order("data", { ascending: false });

  if (error) throw new Error(error.message);
  return data;
}

export async function createDataEspecial(values: DataEspecialDescontoFormValues) {
  const profile = await requireRole(["admin"]);
  const parsed = dataEspecialDescontoSchema.parse(values);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("datas_especiais_desconto")
    .insert({
      data: parsed.data,
      descricao: parsed.descricao,
      limite_tipo: parsed.limiteTipo,
      limite_valor: parsed.limiteValor,
    })
    .select("id")
    .single();

  if (error) {
    throw new Error(error.code === "23505" ? "Já existe uma data especial cadastrada pra esse dia." : error.message);
  }

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "create",
    entity: "datas_especiais_desconto",
    entity_id: data.id,
  });

  revalidatePath("/configuracoes");
}

export async function updateDataEspecial(id: string, values: DataEspecialDescontoFormValues) {
  const profile = await requireRole(["admin"]);
  const parsed = dataEspecialDescontoSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase
    .from("datas_especiais_desconto")
    .update({
      data: parsed.data,
      descricao: parsed.descricao,
      limite_tipo: parsed.limiteTipo,
      limite_valor: parsed.limiteValor,
    })
    .eq("id", id);

  if (error) {
    throw new Error(error.code === "23505" ? "Já existe uma data especial cadastrada pra esse dia." : error.message);
  }

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "update",
    entity: "datas_especiais_desconto",
    entity_id: id,
  });

  revalidatePath("/configuracoes");
}

export async function toggleDataEspecialAtiva(id: string, ativo: boolean) {
  const profile = await requireRole(["admin"]);

  const supabase = await createClient();
  const { error } = await supabase.from("datas_especiais_desconto").update({ ativo }).eq("id", id);
  if (error) throw new Error(error.message);

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: ativo ? "activate" : "deactivate",
    entity: "datas_especiais_desconto",
    entity_id: id,
  });

  revalidatePath("/configuracoes");
}

export async function deleteDataEspecial(id: string) {
  const profile = await requireRole(["admin"]);

  const supabase = await createClient();
  const { error } = await supabase.from("datas_especiais_desconto").delete().eq("id", id);
  if (error) throw new Error(error.message);

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "delete",
    entity: "datas_especiais_desconto",
    entity_id: id,
  });

  revalidatePath("/configuracoes");
}

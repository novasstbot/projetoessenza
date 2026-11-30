"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole, requireSession } from "@/server/auth/session";
import { movimentacaoSchema, type MovimentacaoFormValues } from "@/modules/estoque/schemas";

const PAGE_SIZE = 20;

export async function getHistoricoMovimentacoes({
  page,
  termo,
}: {
  page: number;
  termo?: string;
}) {
  await requireSession();

  const supabase = await createClient();
  const from = page * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  let query = supabase
    .from("movimentacoes_estoque")
    .select(
      "id, variante_id, tipo, quantidade, motivo, origem, created_at, produto_variantes!inner(nome, codigo_interno), profiles(full_name)",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(from, to);

  if (termo && termo.trim().length > 0) {
    query = query.or(
      `nome.ilike.%${termo.trim()}%,codigo_interno.ilike.%${termo.trim()}%`,
      { referencedTable: "produto_variantes" },
    );
  }

  const { data, error, count } = await query;
  if (error) throw new Error(error.message);

  return { movimentacoes: data, total: count ?? 0, pageSize: PAGE_SIZE };
}

export async function createMovimentacao(values: MovimentacaoFormValues) {
  const profile = await requireRole(["admin", "gerente", "estoquista"]);
  const parsed = movimentacaoSchema.parse(values);

  const supabase = await createClient();

  if (parsed.tipo === "saida") {
    const { data: estoque } = await supabase
      .from("estoque_atual")
      .select("quantidade_atual")
      .eq("variante_id", parsed.variante_id)
      .maybeSingle();

    const atual = estoque?.quantidade_atual ?? 0;
    if (parsed.quantidade > atual) {
      throw new Error(`Estoque insuficiente (disponível: ${atual}).`);
    }
  }

  const { data, error } = await supabase
    .from("movimentacoes_estoque")
    .insert({
      variante_id: parsed.variante_id,
      tipo: parsed.tipo,
      quantidade: parsed.quantidade,
      motivo: parsed.motivo,
      origem: parsed.tipo === "saida" ? parsed.origem : "manual",
      user_id: profile.id,
    })
    .select("id")
    .single();

  if (error) {
    throw new Error(error.message);
  }

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: parsed.tipo,
    entity: "movimentacoes_estoque",
    entity_id: data.id,
    metadata: { variante_id: parsed.variante_id, quantidade: parsed.quantidade },
  });

  revalidatePath("/estoque");
}

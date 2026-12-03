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
  await requireRole(["admin", "gerente", "estoquista"]);
  const parsed = movimentacaoSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("ajustar_estoque", {
    p_variante_id: parsed.variante_id,
    p_tipo: parsed.tipo,
    p_quantidade: parsed.quantidade,
    p_motivo: parsed.motivo,
    p_origem: parsed.tipo === "saida" ? parsed.origem : "manual",
  });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/estoque");
}

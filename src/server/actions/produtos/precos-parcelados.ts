"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/server/auth/session";

export async function updatePrecoParcelado(varianteId: string, parcela: number, valor: number | null) {
  await requireRole(["admin", "gerente"]);

  const supabase = await createClient();
  const { error } = await supabase.rpc("atualizar_preco_parcelado", {
    p_variante_id: varianteId,
    p_parcela: parcela,
    p_valor: valor,
  });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/produtos");
}

"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { requireSession } from "@/server/auth/session";
import { autorizarDescontoSchema, type AutorizarDescontoFormValues } from "@/modules/descontos/schemas";

export async function listarAutorizadores() {
  await requireSession();

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("listar_autorizadores");

  if (error) throw new Error(error.message);
  return data as { id: string; full_name: string | null; email: string }[];
}

// Precisa confirmar a senha de um admin/gerente sem trocar a sessão do
// vendedor logado — por isso usa um client efêmero com a anon key em vez
// do client de cookies (que é a sessão ativa no navegador).
export async function autorizarDescontoExtra(values: AutorizarDescontoFormValues) {
  await requireSession();
  const parsed = autorizarDescontoSchema.parse(values);

  const supabase = await createClient();
  const { data: autorizadores, error: autorizadoresError } = await supabase.rpc("listar_autorizadores");
  if (autorizadoresError) throw new Error(autorizadoresError.message);

  const autorizador = (autorizadores as { id: string; email: string }[]).find(
    (a) => a.id === parsed.userId,
  );
  if (!autorizador) throw new Error("Esse usuário não pode autorizar desconto.");

  const clienteEfemero = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const { error: signInError } = await clienteEfemero.auth.signInWithPassword({
    email: autorizador.email,
    password: parsed.password,
  });

  if (signInError) throw new Error("Senha incorreta.");

  const { data: autorizacaoId, error: rpcError } = await supabase.rpc("criar_autorizacao_desconto", {
    p_aprovado_por: parsed.userId,
  });

  if (rpcError) throw new Error(rpcError.message);

  return autorizacaoId as string;
}

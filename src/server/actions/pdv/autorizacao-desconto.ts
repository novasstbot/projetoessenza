"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { requireSession, requireRole } from "@/server/auth/session";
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
// do client de cookies (que é a sessão ativa no navegador). Reutilizado
// tanto pra desconto quanto pra cancelamento de venda.
export async function confirmarSenhaAutorizador(userId: string, password: string) {
  const supabase = await createClient();
  const { data: autorizadores, error: autorizadoresError } = await supabase.rpc("listar_autorizadores");
  if (autorizadoresError) throw new Error(autorizadoresError.message);

  const autorizador = (autorizadores as { id: string; email: string }[]).find((a) => a.id === userId);
  if (!autorizador) throw new Error("Esse usuário não pode autorizar.");

  const clienteEfemero = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const { error: signInError } = await clienteEfemero.auth.signInWithPassword({
    email: autorizador.email,
    password,
  });

  if (signInError) throw new Error("Senha incorreta.");
}

export async function autorizarDescontoExtra(values: AutorizarDescontoFormValues) {
  await requireSession();
  const parsed = autorizarDescontoSchema.parse(values);

  await confirmarSenhaAutorizador(parsed.userId, parsed.password);

  const supabase = await createClient();
  const { data: autorizacaoId, error: rpcError } = await supabase.rpc("criar_autorizacao_desconto", {
    p_aprovado_por: parsed.userId,
  });

  if (rpcError) throw new Error(rpcError.message);

  return autorizacaoId as string;
}

// Gerado em Configurações (admin/gerente) e repassado por telefone pro
// operador de caixa digitar no PDV — libera desconto sem presença física.
export async function gerarCodigoDesconto() {
  await requireRole(["admin", "gerente"]);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("gerar_codigo_desconto");

  if (error) throw new Error(error.message);
  return data as string;
}

export async function autorizarDescontoPorCodigo(codigo: string) {
  await requireSession();

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("resolver_codigo_desconto", { p_codigo: codigo });

  if (error) throw new Error(error.message);
  return data as string;
}

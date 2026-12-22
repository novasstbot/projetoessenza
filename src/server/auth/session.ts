import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type UserRole = "admin" | "gerente" | "vendedor" | "estoquista";

export type Profile = {
  id: string;
  full_name: string | null;
  role: UserRole;
  ativo: boolean;
};

// getSession() lê a sessão só do cookie (sem bater na rede) — seguro aqui
// porque src/proxy.ts já chama getUser() em toda request pra revalidar o
// token antes de chegar na página/action. Repetir getUser() aqui só
// duplicava o mesmo round-trip de rede em cada clique. cache() garante só
// 1 leitura por request mesmo se getSession()/getProfile() forem chamados
// mais de uma vez no mesmo render (ex.: layout + página).
const getCachedSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getSession();
  return data.session;
});

export async function getSession() {
  const session = await getCachedSession();
  return session?.user ?? null;
}

export async function getProfile(): Promise<Profile | null> {
  const session = await getCachedSession();
  if (!session?.user) return null;

  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role, ativo")
    .eq("id", session.user.id)
    .single();

  return (profile as Profile) ?? null;
}

export async function requireSession() {
  const user = await getSession();
  if (!user) redirect("/login");
  return user;
}

export async function requireRole(roles: UserRole[]) {
  const profile = await getProfile();
  if (!profile || !profile.ativo || !roles.includes(profile.role)) {
    redirect("/dashboard");
  }
  return profile;
}

import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getSession, getProfile } from "@/server/auth/session";
import { createClient } from "@/lib/supabase/server";
import { caixaEhDeDiaAnterior } from "@/lib/caixa/data-local";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSession();
  if (!user) redirect("/login");

  const profile = await getProfile();
  if (profile && !profile.ativo) redirect("/login?inativo=1");

  const role = profile?.role ?? "vendedor";
  const supabase = await createClient();
  const [{ data: negados }, { data: caixaAberto }] = await Promise.all([
    supabase.from("permissoes_menu_negadas").select("menu_id").eq("role", role),
    // Só quem abre/fecha caixa (admin, gerente, vendedor) é avisado — pra
    // não mandar um estoquista pro PDV sem poder fazer nada lá.
    ["admin", "gerente", "vendedor"].includes(role)
      ? supabase.from("caixas").select("aberto_em").eq("status", "aberto").maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const caixaAtrasadoAbertoEm =
    caixaAberto && caixaEhDeDiaAnterior(caixaAberto.aberto_em) ? caixaAberto.aberto_em : null;

  return (
    <AppShell
      fullName={profile?.full_name ?? null}
      email={user.email ?? null}
      role={role}
      menusNegados={(negados ?? []).map((n) => n.menu_id)}
      caixaAtrasadoAbertoEm={caixaAtrasadoAbertoEm}
    >
      {children}
    </AppShell>
  );
}

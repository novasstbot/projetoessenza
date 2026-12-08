import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Chamada pelo Vercel Cron (vercel.json) uma vez por dia só pra gerar
// atividade real no banco — sem isso, o projeto do Supabase (plano free)
// pausa automaticamente depois de 7 dias sem uso. Insere e apaga na hora
// uma linha em keep_alive_pings (migration 0044); não toca em mais nada.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.warn("CRON_SECRET não configurado — cron de keep-alive recusado.");
    return NextResponse.json({ error: "Cron não configurado neste ambiente." }, { status: 501 });
  }

  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const supabase = createAdminClient();
  const { data, error: insertError } = await supabase
    .from("keep_alive_pings")
    .insert({})
    .select("id")
    .single();

  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  await supabase.from("keep_alive_pings").delete().eq("id", data.id);

  return NextResponse.json({ ok: true, at: new Date().toISOString() });
}

import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Chamada pelo Vercel Cron (vercel.json) uma vez por dia. Dá baixa sozinho em
// todo recebível de cartão pendente das operadoras com baixa_automatica=true
// (configurado em Configurações) cuja data prevista de recebimento já
// chegou — ver função processar_baixas_automaticas_cartao (migration 0047).
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.warn("CRON_SECRET não configurado — cron de baixa automática recusado.");
    return NextResponse.json({ error: "Cron não configurado neste ambiente." }, { status: 501 });
  }

  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("processar_baixas_automaticas_cartao");

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, recebiveisQuitados: data, at: new Date().toISOString() });
}

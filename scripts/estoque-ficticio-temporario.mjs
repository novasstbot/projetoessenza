// Cria um lote fictício de 10 unidades pra CADA variação ativa, só pra
// liberar venda no PDV antes do estoque real chegar (sem isso, a venda
// falha porque finalizar_venda consome de lotes_estoque via FIFO e não
// tem nenhum lote quando o estoque está zerado).
//
// Reversível: pra zerar depois, usar reverter-estoque-ficticio.mjs.
//
// Uso:
//   node --env-file=.env.local criar-estoque-ficticio.mjs          (dry-run)
//   node --env-file=.env.local criar-estoque-ficticio.mjs --apply  (cria de fato)
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const QUANTIDADE = 10;
const MOTIVO = "Estoque inicial fictício (liberar venda antes da chegada do estoque real)";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

async function main() {
  const { data: variantes, error } = await supabase
    .from("produto_variantes")
    .select("id, codigo_interno, nome, custo, preco_venda")
    .eq("ativo", true)
    .order("codigo_interno");
  if (error) throw error;

  console.log(`${variantes.length} variações ativas encontradas.`);
  console.log(`Vai criar 1 lote de ${QUANTIDADE} unidades pra cada uma (custo/preço = valor já cadastrado).`);

  if (!APPLY) {
    console.log("\nDry-run — nada foi criado. Rode com --apply para criar de verdade.");
    return;
  }

  const lotesPayload = variantes.map((v) => ({
    variante_id: v.id,
    custo_unitario: v.custo,
    preco_venda: v.preco_venda,
    quantidade_inicial: QUANTIDADE,
    quantidade_restante: QUANTIDADE,
  }));

  const { error: lotesError } = await supabase.from("lotes_estoque").insert(lotesPayload);
  if (lotesError) throw lotesError;

  const movPayload = variantes.map((v) => ({
    variante_id: v.id,
    tipo: "entrada",
    quantidade: QUANTIDADE,
    motivo: MOTIVO,
    origem: "manual",
  }));

  const { error: movError } = await supabase.from("movimentacoes_estoque").insert(movPayload);
  if (movError) throw movError;

  const auditPayload = variantes.map((v) => ({
    action: "entrada",
    entity: "movimentacoes_estoque",
    entity_id: v.id,
    metadata: { origem: "estoque_ficticio_temporario", codigo_interno: v.codigo_interno, quantidade: QUANTIDADE },
  }));
  await supabase.from("audit_logs").insert(auditPayload);

  console.log(`\n${variantes.length} lotes fictícios de ${QUANTIDADE} unidades criados.`);
}

main();

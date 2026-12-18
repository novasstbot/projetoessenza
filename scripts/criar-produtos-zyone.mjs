// Cadastro em lote: 22 produtos Zyone/Perfumaria, custo e preço zerados.
// Uso:
//   node --env-file=.env.local criar-produtos-zyone.mjs          (dry-run)
//   node --env-file=.env.local criar-produtos-zyone.mjs --apply  (cria de fato)
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");

const CATEGORIA_ID = "1e0fd552-4be0-4a90-b3ef-4a0917baa34f"; // Perfumaria
const MARCA_ID = "5abc99fe-217b-446b-a341-3eaeb0815ad8"; // Zyone

const nomes = [
  "Yria - Perfume 50 ml",
  "Yria - Perfume 10 ml",
  "BRZ Intense Woman - Perfume 28 ml",
  "Creta - Perfume 28 ml",
  "Infinita - Perfume 28 ml",
  "Silver Z - Perfume 28 ml",
  "Zayan - Perfume 28 ml",
  "Absoluto - Perfume 100 ml",
  "Bamar - Perfume 100 ml",
  "Blue de Zyone - Perfume 100 ml",
  "BRZ Blossom - Perfume 100 ml",
  "BRZ Dark - Perfume 100 ml",
  "Champion - Perfume 100 ml",
  "Conquest - Perfume 100 ml",
  "Luminous Flowers - Perfume 100 ml",
  "Malirah - Perfume 100 ml",
  "Nerios - Perfume 100 ml",
  "Naiad - Perfume 100 ml",
  "Revolution - Perfume 100 ml",
  "Selvagem - Perfume 100 ml",
  "Silver Z - Perfume 100 ml",
  "Zayan - Perfume 100 ml",
];

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

function codigo(n) {
  return "ESS" + String(n).padStart(3, "0");
}

async function main() {
  const { data: maiorCodigo } = await supabase
    .from("produto_variantes")
    .select("codigo_interno")
    .order("codigo_interno", { ascending: false })
    .limit(1)
    .single();

  const ultimoNumero = parseInt(maiorCodigo.codigo_interno.replace("ESS", ""), 10);
  console.log(`Último código existente: ${maiorCodigo.codigo_interno} (vou começar em ${codigo(ultimoNumero + 1)})`);

  const { data: existentes } = await supabase.from("produtos").select("nome");
  const nomesExistentes = new Set(existentes.map((p) => p.nome.toLowerCase()));

  const plano = nomes.map((nome, i) => ({
    nome,
    codigo_interno: codigo(ultimoNumero + 1 + i),
    jaExiste: nomesExistentes.has(nome.toLowerCase()),
  }));

  console.table(plano);

  const conflitos = plano.filter((p) => p.jaExiste);
  if (conflitos.length > 0) {
    console.error("ABORTADO — já existe produto com esse nome:", conflitos.map((c) => c.nome));
    process.exit(1);
  }

  if (!APPLY) {
    console.log("\nDry-run — nada foi criado. Rode com --apply para criar de verdade.");
    return;
  }

  for (const item of plano) {
    const { data: produto, error: produtoError } = await supabase
      .from("produtos")
      .insert({ nome: item.nome, categoria_id: CATEGORIA_ID, marca_id: MARCA_ID })
      .select("id")
      .single();
    if (produtoError) throw new Error(`${item.nome}: ${produtoError.message}`);

    const { error: varianteError } = await supabase.from("produto_variantes").insert({
      produto_id: produto.id,
      nome: item.nome,
      codigo_interno: item.codigo_interno,
      custo: 0,
      preco_venda: 0,
      estoque_minimo: 0,
    });
    if (varianteError) {
      await supabase.from("produtos").delete().eq("id", produto.id);
      throw new Error(`${item.nome}: ${varianteError.message}`);
    }

    await supabase.from("audit_logs").insert({
      action: "create",
      entity: "produtos",
      entity_id: produto.id,
      metadata: { origem: "cadastro_lote_zyone", codigo_interno: item.codigo_interno },
    });

    console.log(`Criado: ${item.codigo_interno} — ${item.nome}`);
  }

  console.log(`\n${plano.length} produtos criados.`);
}

main();

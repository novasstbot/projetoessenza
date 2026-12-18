// Busca o catálogo público da Zyone, casa por nome com os produtos já
// cadastrados (nunca cria produto novo) e salva a imagem dos que derem
// match exato em produto_imagens — pulando quem já tem imagem.
//
// Uso:
//   node --env-file=.env.local scripts/sync-imagens-zyone.mjs             (dry-run, só mostra o que seria feito)
//   node --env-file=.env.local scripts/sync-imagens-zyone.mjs --preview <caminho.html>   (gera página HTML pra conferir visualmente)
//   node --env-file=.env.local scripts/sync-imagens-zyone.mjs --apply    (baixa e salva de verdade)

import { createClient } from "@supabase/supabase-js";
import { writeFileSync } from "node:fs";
import sharp from "sharp";

const ZYONE_URL = "https://api.zyone.com.br/api/store/todasAsFragrancias";
const APPLY = process.argv.includes("--apply");
const previewIdx = process.argv.indexOf("--preview");
const PREVIEW_PATH = previewIdx !== -1 ? process.argv[previewIdx + 1] : null;

function normalizar(nome) {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .trim()
    .replace(/\s+/g, " ");
}

// Nome cadastrado é tipo "Absoluto - Perfume 28 ml" ou
// "Body Splash Azihm - 200 ml" — a linha da fragrância (o que casa com o
// nome da Zyone) é só a parte antes do " - " (sem o prefixo "Body Splash").
function nomeLinha(nomeProduto) {
  const s = nomeProduto.trim();
  const bodySplash = s.match(/^Body Splash\s+(.+?)\s*-\s*/i);
  if (bodySplash) return bodySplash[1];
  const partes = s.split(" - ");
  return partes.length > 1 ? partes[0] : s;
}

function semEspacos(chave) {
  return chave.replace(/\s+/g, "");
}

async function processarImagem(buffer) {
  const base = sharp(buffer).rotate();

  const thumb = await base
    .clone()
    .resize(160, 160, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
      withoutEnlargement: true,
    })
    .webp({ quality: 80 })
    .toBuffer();

  const media = await base
    .clone()
    .resize(600, 600, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer();

  return { thumb, media };
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    console.error(
      "Faltam NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SECRET_KEY no ambiente.\n" +
        "Rode com: node --env-file=.env.local scripts/sync-imagens-zyone.mjs",
    );
    process.exit(1);
  }

  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  console.log("Buscando catálogo da Zyone...");
  const resp = await fetch(ZYONE_URL, { headers: { Accept: "application/json" } });
  if (!resp.ok) throw new Error(`Zyone API HTTP ${resp.status}`);
  const catalogo = await resp.json();
  console.log(`${catalogo.length} fragrâncias encontradas na Zyone.`);

  const { data: produtos, error } = await supabase
    .from("produtos")
    .select("id, nome, ativo")
    .eq("ativo", true);
  if (error) throw new Error(error.message);
  console.log(`${produtos.length} produtos ativos cadastrados no sistema.`);

  const porChaveExata = new Map();
  const porChaveFrouxa = new Map();
  for (const item of catalogo) {
    const chave = normalizar(item.name);
    if (!porChaveExata.has(chave)) porChaveExata.set(chave, item);
    const frouxa = semEspacos(chave);
    if (!porChaveFrouxa.has(frouxa)) porChaveFrouxa.set(frouxa, item);
  }

  const matches = [];
  const semMatch = [];
  for (const produto of produtos) {
    const linha = normalizar(nomeLinha(produto.nome));
    const exato = porChaveExata.get(linha);
    const frouxo = exato ? null : porChaveFrouxa.get(semEspacos(linha));
    const zyoneItem = exato ?? frouxo;
    if (zyoneItem) {
      matches.push({ produto, zyoneItem, aproximado: !exato });
    } else {
      semMatch.push(produto);
    }
  }

  console.log(`\n=== ${matches.length} produto(s) com match de nome ===`);
  for (const { produto, zyoneItem, aproximado } of matches) {
    console.log(
      `  "${produto.nome}"  ->  "${zyoneItem.name}"${aproximado ? "  (match ignorando espaços)" : ""}`,
    );
  }

  console.log(`\n=== ${semMatch.length} produto(s) SEM correspondência (ignorados, nada é criado) ===`);
  for (const produto of semMatch) {
    console.log(`  "${produto.nome}"`);
  }

  if (PREVIEW_PATH) {
    const produtoIds = matches.map((m) => m.produto.id);
    const { data: variantes } = await supabase
      .from("produto_variantes")
      .select("produto_id, codigo_interno")
      .in("produto_id", produtoIds);

    const codigosPorProduto = new Map();
    for (const v of variantes ?? []) {
      const lista = codigosPorProduto.get(v.produto_id) ?? [];
      lista.push(v.codigo_interno);
      codigosPorProduto.set(v.produto_id, lista);
    }

    const cards = matches
      .map(({ produto, zyoneItem, aproximado }) => {
        const codigos = (codigosPorProduto.get(produto.id) ?? []).join(", ") || "—";
        return `
      <div class="card">
        <img src="${zyoneItem.imageUrl}" loading="lazy" alt="${produto.nome}" />
        <div class="info">
          <p class="nome">${produto.nome}</p>
          <p class="codigos">Código(s): ${codigos}</p>
          <p class="zyone">Zyone: "${zyoneItem.name}"${aproximado ? " (match ignorando espaços)" : ""}</p>
        </div>
      </div>`;
      })
      .join("\n");

    const html = `<!doctype html>
<html lang="pt-br">
<head>
<meta charset="utf-8" />
<title>Preview imagens Zyone</title>
<style>
  body { font-family: system-ui, sans-serif; background: #111; color: #eee; margin: 0; padding: 24px; }
  h1 { font-size: 18px; margin-bottom: 16px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; }
  .card { background: #1c1c1c; border-radius: 8px; overflow: hidden; }
  .card img { width: 100%; height: 220px; object-fit: contain; background: #fff; display: block; }
  .info { padding: 10px 12px; }
  .nome { font-weight: 600; margin: 0 0 4px; }
  .codigos { font-size: 13px; color: #9cf; margin: 0 0 4px; }
  .zyone { font-size: 12px; color: #999; margin: 0; }
</style>
</head>
<body>
<h1>${matches.length} produto(s) com match — pré-visualização antes de aplicar</h1>
<div class="grid">
${cards}
</div>
</body>
</html>`;

    writeFileSync(PREVIEW_PATH, html, "utf8");
    console.log(`\nPreview gerado em: ${PREVIEW_PATH}`);
    return;
  }

  if (!APPLY) {
    console.log("\nDRY-RUN — nenhuma imagem foi baixada ou salva. Rode de novo com --apply pra efetivar.");
    return;
  }

  console.log("\nAplicando...");
  let salvos = 0;
  let pulados = 0;
  let erros = 0;

  for (const { produto, zyoneItem } of matches) {
    const { count } = await supabase
      .from("produto_imagens")
      .select("id", { count: "exact", head: true })
      .eq("produto_id", produto.id);

    if ((count ?? 0) > 0) {
      console.log(`  [pulado] "${produto.nome}" já tem imagem cadastrada.`);
      pulados++;
      continue;
    }

    try {
      const imgResp = await fetch(zyoneItem.imageUrl);
      if (!imgResp.ok) throw new Error(`download HTTP ${imgResp.status}`);
      const buffer = Buffer.from(await imgResp.arrayBuffer());
      const { thumb, media } = await processarImagem(buffer);

      const id = crypto.randomUUID();
      const pathThumb = `produtos/${produto.id}/${id}-thumb.webp`;
      const pathMedium = `produtos/${produto.id}/${id}-medium.webp`;
      const storage = supabase.storage.from("produto-imagens");

      const { error: errThumb } = await storage.upload(pathThumb, thumb, {
        contentType: "image/webp",
      });
      if (errThumb) throw new Error(errThumb.message);

      const { error: errMedia } = await storage.upload(pathMedium, media, {
        contentType: "image/webp",
      });
      if (errMedia) {
        await storage.remove([pathThumb]);
        throw new Error(errMedia.message);
      }

      const { error: errInsert } = await supabase.from("produto_imagens").insert({
        produto_id: produto.id,
        path_thumb: pathThumb,
        path_medium: pathMedium,
        principal: true,
        ordem: 0,
      });
      if (errInsert) {
        await storage.remove([pathThumb, pathMedium]);
        throw new Error(errInsert.message);
      }

      await supabase.from("audit_logs").insert({
        user_id: null,
        action: "create",
        entity: "produto_imagens",
        entity_id: produto.id,
        metadata: { origem: "import_zyone", nome_zyone: zyoneItem.name },
      });

      console.log(`  [ok] "${produto.nome}"`);
      salvos++;
    } catch (e) {
      console.error(`  [erro] "${produto.nome}": ${e.message}`);
      erros++;
    }
  }

  console.log(`\nConcluído: ${salvos} salvos, ${pulados} pulados (já tinham imagem), ${erros} erros.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

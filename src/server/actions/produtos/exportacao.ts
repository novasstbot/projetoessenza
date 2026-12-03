"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/server/auth/session";
import { unwrapRelacao } from "@/lib/supabase/relations";
import type { ResultadoImportacaoPrecos } from "@/modules/produtos/types";

const TAMANHO_MAXIMO = 10 * 1024 * 1024;

function csvEscape(valor: string): string {
  if (/[;"\n]/.test(valor)) {
    return `"${valor.replace(/"/g, '""')}"`;
  }
  return valor;
}

const CABECALHO_CSV_PRODUTOS =
  "codigo_interno;produto;variacao;categoria;marca;preco_venda;codigo_barras";

// Um linha por variação — é a unidade que tem preço/código de barras
// próprios. codigo_interno é a chave de match na reimportação (estável e
// único), por isso vem sempre primeiro.
export async function exportarProdutosCsv(): Promise<string> {
  await requireRole(["admin", "gerente"]);
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("produto_variantes")
    .select(
      "codigo_interno, nome, preco_venda, produtos(nome, categorias(nome), marcas(nome)), produto_codigos_barra(codigo, principal)",
    )
    .order("codigo_interno");

  if (error) throw new Error(error.message);

  const linhas = [CABECALHO_CSV_PRODUTOS];

  for (const variante of data ?? []) {
    const produto = unwrapRelacao(variante.produtos);
    const categoria = produto ? unwrapRelacao(produto.categorias) : null;
    const marca = produto ? unwrapRelacao(produto.marcas) : null;
    const codigos = (variante.produto_codigos_barra ?? []) as {
      codigo: string;
      principal: boolean;
    }[];
    const principal = codigos.find((c) => c.principal) ?? codigos[0];

    linhas.push(
      [
        csvEscape(variante.codigo_interno ?? ""),
        csvEscape(produto?.nome ?? ""),
        csvEscape(variante.nome ?? ""),
        csvEscape(categoria?.nome ?? ""),
        csvEscape(marca?.nome ?? ""),
        String(variante.preco_venda ?? 0),
        csvEscape(principal?.codigo ?? ""),
      ].join(";"),
    );
  }

  return "﻿" + linhas.join("\r\n");
}

function parseLinhaCsv(linha: string): string[] {
  const campos: string[] = [];
  let atual = "";
  let dentroAspas = false;
  for (let i = 0; i < linha.length; i++) {
    const char = linha[i];
    if (dentroAspas) {
      if (char === '"') {
        if (linha[i + 1] === '"') {
          atual += '"';
          i++;
        } else {
          dentroAspas = false;
        }
      } else {
        atual += char;
      }
    } else if (char === '"') {
      dentroAspas = true;
    } else if (char === ";") {
      campos.push(atual);
      atual = "";
    } else {
      atual += char;
    }
  }
  campos.push(atual);
  return campos;
}

// Reimportação da planilha exportada (ou editada) pra atualizar preço em
// massa por codigo_interno. Sempre sobrescreve — o preço novo vale pra todo
// lote ainda ativo da variação (ver importar_preco_variante), não só o
// vigente, senão o preço voltaria sozinho quando o próximo lote assumisse.
// Categoria/marca/código de barras da planilha são só referência: esta
// importação não altera esses campos.
export async function importarPrecosCsv(formData: FormData): Promise<ResultadoImportacaoPrecos> {
  await requireRole(["admin", "gerente"]);

  const file = formData.get("file");
  if (!(file instanceof File)) throw new Error("Nenhum arquivo enviado.");
  if (file.size > TAMANHO_MAXIMO) throw new Error("Arquivo muito grande (máximo 10MB).");

  const texto = (await file.text()).replace(/^﻿/, "");
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (linhas.length <= 1) throw new Error("Arquivo vazio ou sem linhas de dados.");

  const cabecalho = parseLinhaCsv(linhas[0]).map((c) => c.trim().toLowerCase());
  const idxCodigo = cabecalho.indexOf("codigo_interno");
  const idxPreco = cabecalho.indexOf("preco_venda");
  if (idxCodigo === -1 || idxPreco === -1) {
    throw new Error(
      "Cabeçalho inválido — esperado ao menos as colunas codigo_interno e preco_venda.",
    );
  }

  const supabase = await createClient();
  const { data: variantes, error } = await supabase
    .from("produto_variantes")
    .select("id, codigo_interno");
  if (error) throw new Error(error.message);

  const porCodigo = new Map((variantes ?? []).map((v) => [v.codigo_interno, v.id]));

  const resultado: ResultadoImportacaoPrecos = { atualizados: 0, naoEncontrados: [], erros: [] };

  for (const linha of linhas.slice(1)) {
    const campos = parseLinhaCsv(linha);
    const codigo = (campos[idxCodigo] ?? "").trim();
    const precoTexto = (campos[idxPreco] ?? "").trim();
    if (!codigo) continue;

    const varianteId = porCodigo.get(codigo);
    if (!varianteId) {
      resultado.naoEncontrados.push(codigo);
      continue;
    }

    if (!precoTexto) continue;

    const preco = Number(precoTexto.replace(",", "."));
    if (!Number.isFinite(preco) || preco <= 0) {
      resultado.erros.push({ codigo_interno: codigo, mensagem: "Preço inválido." });
      continue;
    }

    const { error: rpcError } = await supabase.rpc("importar_preco_variante", {
      p_variante_id: varianteId,
      p_preco_venda: preco,
    });
    if (rpcError) {
      resultado.erros.push({ codigo_interno: codigo, mensagem: rpcError.message });
      continue;
    }

    resultado.atualizados++;
  }

  if (resultado.atualizados > 0) {
    revalidatePath("/produtos");
  }

  return resultado;
}

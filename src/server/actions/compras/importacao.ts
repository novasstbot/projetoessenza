"use server";

// Precisa ser importado antes de "pdf-parse" — sem isso, dá
// "DOMMatrix is not defined" rodando em ambiente de servidor (Next.js/
// Node), já que o parser de PDF depende de um canvas pra algumas
// operações internas mesmo só extraindo texto.
import { CanvasFactory } from "pdf-parse/worker";
import { PDFParse } from "pdf-parse";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelacao } from "@/lib/supabase/relations";
import { requireRole } from "@/server/auth/session";
import { detectarEParsear, type CompraImportada } from "@/lib/importacao-compras";

const TAMANHO_MAXIMO = 10 * 1024 * 1024;

export async function extrairDadosImportacao(formData: FormData): Promise<CompraImportada> {
  await requireRole(["admin", "gerente", "estoquista"]);

  const file = formData.get("file");
  if (!(file instanceof File)) {
    throw new Error("Nenhum arquivo enviado.");
  }
  if (file.size > TAMANHO_MAXIMO) {
    throw new Error("Arquivo muito grande (máximo 10MB).");
  }

  const nome = file.name.toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());

  let texto: string;
  if (nome.endsWith(".xml")) {
    texto = buffer.toString("utf-8");
  } else if (nome.endsWith(".pdf")) {
    const parser = new PDFParse({ data: buffer, CanvasFactory });
    try {
      const resultado = await parser.getText();
      texto = resultado.text;
    } finally {
      await parser.destroy();
    }
  } else {
    throw new Error("Envie um arquivo PDF ou XML.");
  }

  return detectarEParsear(texto);
}

export async function buscarVariantePorEan(ean: string) {
  await requireRole(["admin", "gerente", "estoquista"]);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("produto_codigos_barra")
    .select(
      "variante_id, produto_variantes!inner(id, nome, codigo_interno, custo, produtos!inner(nome))",
    )
    .eq("codigo", ean)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;

  const variante = unwrapRelacao(data.produto_variantes);
  if (!variante) return null;
  const produto = unwrapRelacao(variante.produtos);

  return {
    id: variante.id,
    nome: variante.nome,
    codigo_interno: variante.codigo_interno,
    custo: variante.custo,
    produto_nome: produto?.nome ?? "—",
  };
}

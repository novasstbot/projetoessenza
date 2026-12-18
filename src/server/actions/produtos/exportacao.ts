"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/server/auth/session";
import { unwrapRelacao } from "@/lib/supabase/relations";
import { PARCELAS } from "@/modules/produtos/parcelas";
import type { ResultadoImportacaoProdutos } from "@/modules/produtos/types";

const TAMANHO_MAXIMO = 10 * 1024 * 1024;
const REGEX_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function csvEscape(valor: string): string {
  if (/[;"\n]/.test(valor)) {
    return `"${valor.replace(/"/g, '""')}"`;
  }
  return valor;
}

// id_interno é o id da variação — não muda nunca, por isso é a chave de
// match na reimportação. É o que permite editar até o código interno e o
// nome via planilha sem perder a referência de qual produto é qual.
const CABECALHO_CSV_PRODUTOS = [
  "id_interno",
  "codigo_interno",
  "produto",
  "variacao",
  "categoria",
  "marca",
  "custo",
  "preco_venda",
  ...PARCELAS.map((p) => `preco_parcela_${p}`),
  "codigo_barras",
  "estoque",
  "estoque_minimo",
].join(";");

export async function exportarProdutosCsv(): Promise<string> {
  await requireRole(["admin", "gerente"]);
  const supabase = await createClient();

  const [{ data, error }, { data: estoque }] = await Promise.all([
    supabase
      .from("produto_variantes")
      .select(
        "id, codigo_interno, nome, custo, preco_venda, estoque_minimo, precos_parcelados, produtos(nome, categorias(nome), marcas(nome)), produto_codigos_barra(codigo, principal)",
      )
      .order("codigo_interno"),
    supabase.from("estoque_atual").select("variante_id, quantidade_atual"),
  ]);

  if (error) throw new Error(error.message);

  const estoquePorVariante = new Map((estoque ?? []).map((e) => [e.variante_id, e.quantidade_atual]));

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
    const precosParcelados = (variante.precos_parcelados ?? {}) as Record<string, number>;

    linhas.push(
      [
        variante.id,
        csvEscape(variante.codigo_interno ?? ""),
        csvEscape(produto?.nome ?? ""),
        csvEscape(variante.nome ?? ""),
        csvEscape(categoria?.nome ?? ""),
        csvEscape(marca?.nome ?? ""),
        String(variante.custo ?? 0),
        String(variante.preco_venda ?? 0),
        ...PARCELAS.map((p) =>
          precosParcelados[String(p)] != null ? String(precosParcelados[String(p)]) : "",
        ),
        csvEscape(principal?.codigo ?? ""),
        String(estoquePorVariante.get(variante.id) ?? 0),
        String(variante.estoque_minimo ?? 0),
      ].join(";"),
    );
  }

  return "﻿" + linhas.join("\r\n");
}

// Aceita tanto o formato que a gente mesmo exporta ("12.5") quanto o que o
// Excel costuma gravar ao reabrir/salvar em pt-BR ("R$ 12,50" ou, com
// milhar, "1.234,56").
function parseValorMonetario(textoBruto: string): number {
  const texto = textoBruto.replace(/[^\d,.-]/g, "").trim();
  if (!texto) return NaN;

  const temVirgula = texto.includes(",");
  const temPonto = texto.includes(".");

  let normalizado = texto;
  if (temVirgula && temPonto) {
    normalizado = texto.replace(/\./g, "").replace(",", ".");
  } else if (temVirgula) {
    normalizado = texto.replace(",", ".");
  }

  return Number(normalizado);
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

// Reimportação da planilha exportada (editada) — casa pelo id_interno (não
// muda nunca), por isso dá pra editar até código interno e nome. Categoria,
// marca e código de barras do arquivo continuam só referência, não são
// alterados por essa importação.
export async function importarProdutosCsv(
  formData: FormData,
): Promise<ResultadoImportacaoProdutos> {
  await requireRole(["admin", "gerente"]);

  const file = formData.get("file");
  if (!(file instanceof File)) throw new Error("Nenhum arquivo enviado.");
  if (file.size > TAMANHO_MAXIMO) throw new Error("Arquivo muito grande (máximo 10MB).");

  const texto = (await file.text()).replace(/^﻿/, "");
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (linhas.length <= 1) throw new Error("Arquivo vazio ou sem linhas de dados.");

  const cabecalho = parseLinhaCsv(linhas[0]).map((c) => c.trim().toLowerCase());
  const idxId = cabecalho.indexOf("id_interno");
  const idxCodigo = cabecalho.indexOf("codigo_interno");
  const idxProduto = cabecalho.indexOf("produto");
  const idxVariacao = cabecalho.indexOf("variacao");
  const idxCusto = cabecalho.indexOf("custo");
  const idxPreco = cabecalho.indexOf("preco_venda");
  const idxParcelas = PARCELAS.map((p) => cabecalho.indexOf(`preco_parcela_${p}`));
  const idxEstoque = cabecalho.indexOf("estoque");
  const idxEstoqueMinimo = cabecalho.indexOf("estoque_minimo");
  if (idxId === -1 || idxCodigo === -1 || idxProduto === -1 || idxVariacao === -1) {
    throw new Error(
      "Cabeçalho inválido — esperado ao menos as colunas id_interno, codigo_interno, produto e variacao.",
    );
  }

  const supabase = await createClient();
  const [{ data: variantes, error }, { data: estoqueAtual }] = await Promise.all([
    supabase.from("produto_variantes").select("id, produto_id"),
    supabase.from("estoque_atual").select("variante_id, quantidade_atual"),
  ]);
  if (error) throw new Error(error.message);

  const produtoIdPorVariante = new Map((variantes ?? []).map((v) => [v.id, v.produto_id]));
  const estoquePorVariante = new Map((estoqueAtual ?? []).map((e) => [e.variante_id, e.quantidade_atual]));

  const resultado: ResultadoImportacaoProdutos = { atualizados: 0, naoEncontrados: [], erros: [] };

  for (const linha of linhas.slice(1)) {
    const campos = parseLinhaCsv(linha);
    const id = (campos[idxId] ?? "").trim();
    const identificador = (campos[idxCodigo] ?? "").trim() || id || "(linha em branco)";

    if (!id || !REGEX_UUID.test(id)) {
      resultado.naoEncontrados.push(identificador);
      continue;
    }

    const produtoId = produtoIdPorVariante.get(id);
    if (!produtoId) {
      resultado.naoEncontrados.push(identificador);
      continue;
    }

    try {
      const codigoInterno = (campos[idxCodigo] ?? "").trim();
      const nomeVariacao = (campos[idxVariacao] ?? "").trim();
      const nomeProduto = (campos[idxProduto] ?? "").trim();
      if (!codigoInterno) throw new Error("Código interno não pode ficar vazio.");
      if (!nomeVariacao) throw new Error("Nome da variação não pode ficar vazio.");
      if (!nomeProduto) throw new Error("Nome do produto não pode ficar vazio.");

      const { error: varianteError } = await supabase
        .from("produto_variantes")
        .update({ codigo_interno: codigoInterno, nome: nomeVariacao })
        .eq("id", id);
      if (varianteError) {
        throw new Error(
          varianteError.code === "23505" ? "Código interno já está em uso." : varianteError.message,
        );
      }

      const { error: produtoError } = await supabase
        .from("produtos")
        .update({ nome: nomeProduto })
        .eq("id", produtoId);
      if (produtoError) throw new Error(produtoError.message);

      const custoTexto = idxCusto !== -1 ? (campos[idxCusto] ?? "").trim() : "";
      if (custoTexto) {
        const custo = parseValorMonetario(custoTexto);
        if (!Number.isFinite(custo) || custo < 0) throw new Error("Custo inválido.");

        const { error: custoError } = await supabase.rpc("importar_custo_variante", {
          p_variante_id: id,
          p_custo: custo,
        });
        if (custoError) throw new Error(custoError.message);
      }

      const precoTexto = (campos[idxPreco] ?? "").trim();
      if (precoTexto) {
        const preco = parseValorMonetario(precoTexto);
        if (!Number.isFinite(preco) || preco <= 0) throw new Error("Preço inválido.");

        const { error: rpcError } = await supabase.rpc("importar_preco_variante", {
          p_variante_id: id,
          p_preco_venda: preco,
        });
        if (rpcError) throw new Error(rpcError.message);
      }

      for (let i = 0; i < PARCELAS.length; i++) {
        const idx = idxParcelas[i];
        if (idx === -1) continue;
        const textoParcela = (campos[idx] ?? "").trim();
        if (!textoParcela) continue;

        const valorParcela = parseValorMonetario(textoParcela);
        if (!Number.isFinite(valorParcela) || valorParcela <= 0) {
          throw new Error(`Preço ${PARCELAS[i]}x inválido.`);
        }

        const { error: parcelaError } = await supabase.rpc("atualizar_preco_parcelado", {
          p_variante_id: id,
          p_parcela: PARCELAS[i],
          p_valor: valorParcela,
        });
        if (parcelaError) throw new Error(parcelaError.message);
      }

      const estoqueMinimoTexto = idxEstoqueMinimo !== -1 ? (campos[idxEstoqueMinimo] ?? "").trim() : "";
      if (estoqueMinimoTexto) {
        const estoqueMinimo = Number(estoqueMinimoTexto.replace(",", "."));
        if (!Number.isInteger(estoqueMinimo) || estoqueMinimo < 0) {
          throw new Error("Estoque mínimo inválido.");
        }

        const { error: estoqueMinimoError } = await supabase
          .from("produto_variantes")
          .update({ estoque_minimo: estoqueMinimo })
          .eq("id", id);
        if (estoqueMinimoError) throw new Error(estoqueMinimoError.message);
      }

      // Estoque não é uma coluna — é derivado do ledger de movimentações
      // (FIFO por lote). Importar um valor-alvo vira a mesma operação da
      // tela de ajuste manual: a diferença pro saldo atual vira uma
      // entrada/saída, preservando o histórico em vez de sobrescrever nada.
      const estoqueTexto = idxEstoque !== -1 ? (campos[idxEstoque] ?? "").trim() : "";
      if (estoqueTexto) {
        const estoqueAlvo = Number(estoqueTexto.replace(",", "."));
        if (!Number.isInteger(estoqueAlvo) || estoqueAlvo < 0) {
          throw new Error("Estoque inválido.");
        }

        const diferenca = estoqueAlvo - (estoquePorVariante.get(id) ?? 0);
        if (diferenca !== 0) {
          const { error: ajusteError } = await supabase.rpc("ajustar_estoque", {
            p_variante_id: id,
            p_tipo: diferenca > 0 ? "entrada" : "saida",
            p_quantidade: Math.abs(diferenca),
            p_motivo: "Ajuste via importação de planilha",
            p_origem: "ajuste_inventario",
          });
          if (ajusteError) throw new Error(ajusteError.message);
        }
      }

      resultado.atualizados++;
    } catch (rowError) {
      resultado.erros.push({
        codigo_interno: identificador,
        mensagem: rowError instanceof Error ? rowError.message : "Erro desconhecido.",
      });
    }
  }

  if (resultado.atualizados > 0) {
    revalidatePath("/produtos");
  }

  return resultado;
}

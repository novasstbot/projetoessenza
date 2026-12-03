import { parseNumeroBr, type CompraImportada } from "./tipos";

// DANFE (representação impressa da NF-e) extraído como texto de PDF. O
// layout de impressão varia conforme o sistema emissor (ex.: Omie, Bling),
// então isso é "melhor esforço" — quando o fornecedor consegue mandar o XML
// da NF-e, o parser-nfe-xml é bem mais confiável.
//
// Estratégia: a cauda de cada linha de item é estável (NCM CSOSN CFOP UN
// QUANT VALOR_UNIT VALOR_TOTAL + 5 campos de imposto em "0,00") mesmo
// quando o início da linha (código + descrição) quebra de forma
// imprevisível entre páginas. Antes de procurar os itens, remove o
// cabeçalho e o rodapé que se repetem em cada página (senão contaminam o
// item vizinho). Em casos raros, quando o próprio código do produto quebra
// de linha no meio (ex. "PRD280954012097786" virando duas linhas), o
// sufixo numérico pode acabar sobrando no início da descrição em vez de no
// código — a tela de conferência sempre deixa o usuário corrigir isso.
const CAUDA_RE =
  /(\d{8})\s+(\d{4})\s+(\d{4})\s+(PC|UN)\s+(\d+)\s+([\d.,]+)\s+([\d.,]+)\s+[\d.,]+\s+[\d.,]+\s+[\d.,]+\s+[\d.,]+\s+[\d.,]+/g;

function limparDescricao(blob: string): { codigo: string | null; descricao: string } {
  const flat = blob.replace(/\s+/g, " ").trim();
  const [codigo, ...resto] = flat.split(" ");
  return { codigo: codigo || null, descricao: resto.join(" ").trim() || flat };
}

// Remove o cabeçalho de coluna (repete em toda página) e o rodapé
// "Impresso em... -- N of M --" (idem) que, sem isso, ficam grudados no
// item seguinte/anterior.
function limparBlocoProdutos(bloco: string): string {
  return bloco
    .replace(/^DADOS DOS PRODUTOS\s*\/\s*SERVIÇOS[\s\S]*?ALÍQ\.\s*\n\s*IPI/, "")
    .replace(/IDENTIFICAÇÃO DO EMITENTE[\s\S]*?ALÍQ\.\s*\n\s*IPI/g, "")
    .replace(/(DADOS ADICIONAIS[\s\S]*?)?Impresso em[\s\S]*?--\s*\d+\s*of\s*\d+\s*--/g, "");
}

export function detectar(texto: string): boolean {
  return /DANFE/i.test(texto) && /CHAVE DE ACESSO/i.test(texto) && /DADOS DOS PRODUTOS/i.test(texto);
}

export function parsear(texto: string): CompraImportada {
  const emitenteMatch = texto.match(/IDENTIFICAÇÃO DO EMITENTE\s*\n([^\n]+)/i);
  const cnpjMatch = texto.match(/CNPJ\s*\n?\s*(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})/);
  const numeroMatch = texto.match(/N[ºo°]\s*([\d.]+)/i);
  const dataMatch = texto.match(/DATA DA EMISSÃO\s*\n(\d{2})\/(\d{2})\/(\d{4})/i);
  const freteMatch = texto.match(/VALOR DO FRETE\s*\n\s*([\d.,]+)/i);

  const inicioProdutos = texto.search(/DADOS DOS PRODUTOS\s*\/\s*SERVIÇOS/i);
  const blocoBruto = inicioProdutos >= 0 ? texto.slice(inicioProdutos) : texto;
  const blocoProdutos = limparBlocoProdutos(blocoBruto);

  const itens = [];
  let cursor = 0;
  for (const cauda of blocoProdutos.matchAll(CAUDA_RE)) {
    const fimBlob = cauda.index ?? cursor;
    const blob = blocoProdutos.slice(cursor, fimBlob);
    const { codigo, descricao } = limparDescricao(blob);
    const [, , , , , quantidade, valorUnit, valorTotal] = cauda;

    if (descricao) {
      itens.push({
        descricaoFornecedor: descricao,
        codigoFornecedor: codigo,
        ean: null,
        quantidade: Number.parseInt(quantidade, 10),
        valorUnitario: parseNumeroBr(valorUnit),
        valorTotal: parseNumeroBr(valorTotal),
      });
    }

    cursor = fimBlob + cauda[0].length;
  }

  return {
    fornecedorNome: emitenteMatch?.[1]?.trim() ?? "Fornecedor não identificado",
    fornecedorCnpjCpf: cnpjMatch?.[1] ?? null,
    numeroDocumento: numeroMatch?.[1]?.replace(/\./g, "") ?? null,
    dataEmissao: dataMatch ? `${dataMatch[3]}-${dataMatch[2]}-${dataMatch[1]}` : null,
    valorFrete: freteMatch ? parseNumeroBr(freteMatch[1]) : 0,
    itens,
  };
}

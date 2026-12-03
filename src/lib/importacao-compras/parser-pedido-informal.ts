import { parseNumeroBr, somenteDigitos, type CompraImportada } from "./tipos";

// Pedido informal (visto no formato da "palace parfum"): não é padronizado
// nacionalmente, mas o padrão de linhas se repete — nome do produto, linha
// "SKU: <código>" (que na prática é o código de barras do produto) e uma
// linha com quantidade/preço unitário/total separados por tab. Reconhece
// pelo padrão estrutural, não pelo nome desse fornecedor específico — outro
// fornecedor que gere pedido com essa mesma estrutura também é lido aqui.
const ITEM_RE = /([^\n]+)\nSKU:\s*(\d+)\n\s*(\d+)\s*\t?\s*BRL\s*([\d.,]+)\s*\t?\s*BRL\s*([\d.,]+)/g;

export function detectar(texto: string): boolean {
  return /PEDIDO N:/i.test(texto) && /SKU:\s*\d+/.test(texto);
}

export function parsear(texto: string): CompraImportada {
  const fornecedorNome = texto.split("\n")[0]?.trim() || "Fornecedor não identificado";
  const numeroMatch = texto.match(/PEDIDO N:\s*(\d+)/i);
  const dataMatch = texto.match(/Data:\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  const dataEmissao = dataMatch ? `${dataMatch[3]}-${dataMatch[2]}-${dataMatch[1]}` : null;

  const itens = [];
  for (const match of texto.matchAll(ITEM_RE)) {
    const [, nome, sku, quantidade, valorUnit, valorTotal] = match;
    itens.push({
      descricaoFornecedor: nome.trim(),
      codigoFornecedor: sku,
      ean: somenteDigitos(sku).length >= 8 ? somenteDigitos(sku) : null,
      quantidade: Number.parseInt(quantidade, 10),
      valorUnitario: parseNumeroBr(valorUnit),
      valorTotal: parseNumeroBr(valorTotal),
    });
  }

  return {
    fornecedorNome,
    fornecedorCnpjCpf: null,
    numeroDocumento: numeroMatch?.[1] ?? null,
    dataEmissao,
    valorFrete: 0,
    itens,
  };
}

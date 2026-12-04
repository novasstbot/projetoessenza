import { parseNumeroBr, somenteDigitos, type CompraImportada, type ItemImportado } from "./tipos";

// Pedido informal (visto no formato da "palace parfum"): não é padronizado
// nacionalmente, mas o padrão de linhas se repete. Produto com SKU vem em 3
// linhas (nome / "SKU: <código>" / "qtd \t BRL unit \t BRL total"); produto
// sem SKU vem tudo numa linha só ("nome \t qtd \t BRL unit \t BRL total").
// Reconhece pelo padrão estrutural, não pelo nome desse fornecedor
// específico — outro fornecedor que gere pedido com essa mesma estrutura
// também é lido aqui.
const LINHA_CATEGORIA_RE = /^Perfumes$/i;
const LINHA_SKU_RE = /^SKU:\s*(\d+)$/i;
const LINHA_SO_VALORES_RE = /^(\d+)\s*\t?\s*BRL\s*([\d.,]+)\s*\t?\s*BRL\s*([\d.,]+)$/i;
const LINHA_NOME_E_VALORES_RE = /^(.+?)\t\s*(\d+)\s*\t\s*BRL\s*([\d.,]+)\s*\t\s*BRL\s*([\d.,]+)$/i;
const LINHA_PAGINA_RE = /^--\s*\d+\s+of\s+\d+\s*--$/i;

function montarItem(
  nome: string,
  sku: string | null,
  quantidade: string,
  valorUnit: string,
  valorTotal: string,
): ItemImportado {
  return {
    descricaoFornecedor: nome.trim(),
    codigoFornecedor: sku,
    ean: sku && somenteDigitos(sku).length >= 8 ? somenteDigitos(sku) : null,
    quantidade: Number.parseInt(quantidade, 10),
    valorUnitario: parseNumeroBr(valorUnit),
    valorTotal: parseNumeroBr(valorTotal),
  };
}

export function detectar(texto: string): boolean {
  return /PEDIDO N:/i.test(texto);
}

export function parsear(texto: string): CompraImportada {
  const fornecedorNome = texto.split("\n")[0]?.trim() || "Fornecedor não identificado";
  const numeroMatch = texto.match(/PEDIDO N:\s*(\d+)/i);
  const dataMatch = texto.match(/Data:\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  const dataEmissao = dataMatch ? `${dataMatch[3]}-${dataMatch[2]}-${dataMatch[1]}` : null;

  const linhas = texto
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !LINHA_CATEGORIA_RE.test(l) && !LINHA_PAGINA_RE.test(l));

  function linhaReconhecida(linha: string) {
    return (
      LINHA_SKU_RE.test(linha) || LINHA_SO_VALORES_RE.test(linha) || LINHA_NOME_E_VALORES_RE.test(linha)
    );
  }

  const itens: ItemImportado[] = [];
  let nomePendente: string | null = null;
  let skuPendente: string | null = null;

  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];

    const skuMatch = linha.match(LINHA_SKU_RE);
    if (skuMatch) {
      skuPendente = skuMatch[1];
      continue;
    }

    const soValoresMatch = linha.match(LINHA_SO_VALORES_RE);
    if (soValoresMatch) {
      if (nomePendente) {
        itens.push(
          montarItem(nomePendente, skuPendente, soValoresMatch[1], soValoresMatch[2], soValoresMatch[3]),
        );
      }
      nomePendente = null;
      skuPendente = null;
      continue;
    }

    const nomeEValoresMatch = linha.match(LINHA_NOME_E_VALORES_RE);
    if (nomeEValoresMatch) {
      let nome = nomeEValoresMatch[1].trim();
      // A quebra de página às vezes solta o rótulo "Perfumes" colado nos
      // valores de um item (ficou sem nome), empurrando o nome de verdade
      // pra linha seguinte, já isolado (sem SKU nem valores junto). Nesse
      // caso usa essa próxima linha como nome real do item.
      if (/^perfumes$/i.test(nome) && linhas[i + 1] && !linhaReconhecida(linhas[i + 1])) {
        nome = linhas[i + 1];
        i++;
      }
      itens.push(
        montarItem(nome, null, nomeEValoresMatch[2], nomeEValoresMatch[3], nomeEValoresMatch[4]),
      );
      nomePendente = null;
      skuPendente = null;
      continue;
    }

    nomePendente = linha;
    skuPendente = null;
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

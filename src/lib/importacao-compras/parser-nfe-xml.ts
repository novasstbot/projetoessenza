import { XMLParser } from "fast-xml-parser";
import { type CompraImportada } from "./tipos";

// NF-e é padronizada nacionalmente — esse parser funciona pra qualquer
// fornecedor que emita nota fiscal eletrônica, não só um específico. É bem
// mais confiável que ler o PDF (DANFE), porque o XML tem os campos em tags
// fixas, sem depender de como o PDF quebra linha/coluna visualmente.
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  // `det` (um item por produto) vem como objeto único quando a nota só
  // tem 1 item, e como array quando tem mais — força sempre array.
  isArray: (nome) => nome === "det",
});

type DetXml = {
  prod: {
    cProd: string | number;
    xProd: string;
    cEAN?: string;
    qCom: string | number;
    vUnCom: string | number;
    vProd: string | number;
  };
};

export function detectar(texto: string): boolean {
  return /<infNFe/i.test(texto) && /<det\b/i.test(texto);
}

export function parsear(texto: string): CompraImportada {
  const xml = parser.parse(texto);
  const infNFe = xml?.nfeProc?.NFe?.infNFe ?? xml?.NFe?.infNFe;

  if (!infNFe) {
    throw new Error("XML não parece ser uma NF-e válida (tag infNFe não encontrada).");
  }

  const emit = infNFe.emit ?? {};
  const ide = infNFe.ide ?? {};
  const dets: DetXml[] = infNFe.det ?? [];
  const icmsTot = infNFe.total?.ICMSTot ?? {};

  const cnpjCpf: string | undefined = emit.CNPJ ?? emit.CPF;
  const dataEmissaoBruta: string | undefined = ide.dhEmi ?? ide.dEmi;

  const itens = dets.map((det) => {
    const prod = det.prod;
    const ean = prod.cEAN ? String(prod.cEAN) : null;
    return {
      descricaoFornecedor: String(prod.xProd ?? "").trim(),
      codigoFornecedor: prod.cProd != null ? String(prod.cProd) : null,
      ean: ean && /^\d{8,14}$/.test(ean) ? ean : null,
      quantidade: Math.round(Number(prod.qCom ?? 0)),
      valorUnitario: Number(prod.vUnCom ?? 0),
      valorTotal: Number(prod.vProd ?? 0),
    };
  });

  return {
    fornecedorNome: String(emit.xNome ?? "Fornecedor não identificado").trim(),
    fornecedorCnpjCpf: cnpjCpf ?? null,
    numeroDocumento: ide.nNF != null ? String(ide.nNF) : null,
    dataEmissao: dataEmissaoBruta ? dataEmissaoBruta.slice(0, 10) : null,
    valorFrete: Number(icmsTot.vFrete ?? 0),
    itens,
  };
}

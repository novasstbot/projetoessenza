import * as nfeXml from "./parser-nfe-xml";
import * as danfePdf from "./parser-danfe-pdf";
import * as pedidoInformal from "./parser-pedido-informal";
import type { CompraImportada } from "./tipos";

export type { CompraImportada, ItemImportado } from "./tipos";

// Ordem importa: NF-e XML primeiro (o mais confiável, padronizado
// nacionalmente), depois DANFE em PDF, depois o pedido informal.
const PARSERS = [nfeXml, danfePdf, pedidoInformal];

export function detectarEParsear(texto: string): CompraImportada {
  for (const parser of PARSERS) {
    if (parser.detectar(texto)) {
      const resultado = parser.parsear(texto);
      if (resultado.itens.length === 0) {
        throw new Error(
          "Reconheci o formato do documento, mas não encontrei nenhum item. Cadastre a compra manualmente.",
        );
      }
      return resultado;
    }
  }

  throw new Error(
    "Não reconheci o formato desse documento. Cadastre a compra manualmente em \"Nova compra\".",
  );
}

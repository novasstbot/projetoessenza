export type ItemImportado = {
  descricaoFornecedor: string;
  codigoFornecedor: string | null;
  ean: string | null;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
};

export type CompraImportada = {
  fornecedorNome: string;
  fornecedorCnpjCpf: string | null;
  numeroDocumento: string | null;
  dataEmissao: string | null;
  valorFrete: number;
  itens: ItemImportado[];
};

export function parseNumeroBr(valor: string): number {
  const limpo = valor.trim().replace(/\./g, "").replace(",", ".");
  const numero = Number.parseFloat(limpo);
  return Number.isFinite(numero) ? numero : 0;
}

export function somenteDigitos(valor: string): string {
  return valor.replace(/\D/g, "");
}

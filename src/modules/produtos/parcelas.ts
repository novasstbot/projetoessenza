// Faixa de preço parcelado manual: 1x Crédito (diferente do Valor
// Pix/Dinheiro, que é o preco_venda) até 10x. Usado na tabela de produtos,
// no cadastro rápido e na exportação/importação de CSV.
export const PARCELAS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export function labelParcela(parcela: number) {
  return parcela === 1 ? "1x Crédito" : `${parcela}x`;
}

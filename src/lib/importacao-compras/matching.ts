// Match de produto por nome sem IA — normaliza (minúsculas, sem acento,
// sem pontuação) e pontua por quantas palavras em comum, pra sugerir uma
// correspondência quando não tem EAN. É só uma sugestão: a tela de
// conferência sempre deixa o usuário confirmar ou trocar.
function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Descrição do fornecedor costuma vir com ruído extra (código do
// fornecedor, CEST, observação tipo "trocado por X") que o nome do produto
// cadastrado não tem — por isso a pontuação é por quanto do nome do
// produto aparece na descrição (não o inverso), pra ruído extra na
// descrição não derrubar a pontuação.
function pontuarSimilaridade(descricaoFornecedor: string, nomeProduto: string): number {
  const tokensDescricao = new Set(normalizar(descricaoFornecedor).split(" ").filter(Boolean));
  const tokensProduto = new Set(normalizar(nomeProduto).split(" ").filter(Boolean));
  if (tokensDescricao.size === 0 || tokensProduto.size === 0) return 0;
  let comuns = 0;
  for (const token of tokensProduto) {
    if (tokensDescricao.has(token)) comuns++;
  }
  return comuns / tokensProduto.size;
}

const LIMIAR_SUGESTAO = 0.5;

export function sugerirProdutoPorNome<T>(
  descricaoFornecedor: string,
  produtos: T[],
  getTexto: (produto: T) => string,
): T | null {
  let melhor: T | null = null;
  let melhorPontuacao = 0;
  for (const produto of produtos) {
    const pontuacao = pontuarSimilaridade(descricaoFornecedor, getTexto(produto));
    if (pontuacao > melhorPontuacao) {
      melhorPontuacao = pontuacao;
      melhor = produto;
    }
  }
  return melhorPontuacao >= LIMIAR_SUGESTAO ? melhor : null;
}

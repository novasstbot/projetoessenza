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

function pontuarSimilaridade(a: string, b: string): number {
  const tokensA = new Set(normalizar(a).split(" ").filter(Boolean));
  const tokensB = new Set(normalizar(b).split(" ").filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let comuns = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) comuns++;
  }
  return comuns / Math.max(tokensA.size, tokensB.size);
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

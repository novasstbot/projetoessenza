// Sugestão de código interno sem IA: olha os códigos já cadastrados no
// padrão "PREFIXO-NÚMERO" (ex. ESS-001, PER-014), acha o maior número de
// cada prefixo e sugere o próximo, mantendo o mesmo tanto de zeros à
// esquerda do número mais recente daquele prefixo. Quando há mais de um
// prefixo em uso, sugere um por prefixo (mais usado primeiro).
export type SugestaoCodigo = { prefixo: string; sugestao: string };

export function sugerirCodigosInternos(codigosExistentes: string[]): SugestaoCodigo[] {
  const porPrefixo = new Map<string, { max: number; largura: number; count: number }>();

  for (const codigo of codigosExistentes) {
    const match = codigo.trim().toUpperCase().match(/^([A-Z]+)-(\d+)$/);
    if (!match) continue;
    const [, prefixo, numeroStr] = match;
    const numero = Number.parseInt(numeroStr, 10);

    const atual = porPrefixo.get(prefixo) ?? { max: -1, largura: numeroStr.length, count: 0 };
    atual.count += 1;
    if (numero > atual.max) {
      atual.max = numero;
      atual.largura = numeroStr.length;
    }
    porPrefixo.set(prefixo, atual);
  }

  return Array.from(porPrefixo.entries())
    .map(([prefixo, { max, largura, count }]) => ({
      prefixo,
      sugestao: `${prefixo}-${String(max + 1).padStart(largura, "0")}`,
      count,
    }))
    .sort((a, b) => b.count - a.count)
    .map(({ prefixo, sugestao }) => ({ prefixo, sugestao }));
}

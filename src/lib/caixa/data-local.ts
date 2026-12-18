// Fuso fixo da loja — evita comparar "dia" usando o timezone do
// servidor (Vercel roda em UTC), que faria a virada de dia acontecer
// 3h adiantada em relação ao horário de Brasília.
const FUSO_LOJA = "America/Sao_Paulo";

function diaLocal(dataIso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO_LOJA }).format(new Date(dataIso));
}

// true se abertoEm for de um dia anterior ao de hoje (um ou mais dias),
// sempre considerando o fuso da loja.
export function caixaEhDeDiaAnterior(abertoEm: string) {
  return diaLocal(abertoEm) < diaLocal(new Date().toISOString());
}

export type DateRange = { from: string; to: string } | null;

function toISO(d: Date) {
  return d.toISOString().slice(0, 10);
}

export function computeRange(preset: "hoje" | "semana" | "mes"): { from: string; to: string } {
  const now = new Date();
  if (preset === "hoje") {
    const iso = toISO(now);
    return { from: iso, to: iso };
  }
  if (preset === "semana") {
    const diasDesdeSegunda = (now.getDay() + 6) % 7;
    const segunda = new Date(now);
    segunda.setDate(now.getDate() - diasDesdeSegunda);
    const domingo = new Date(segunda);
    domingo.setDate(segunda.getDate() + 6);
    return { from: toISO(segunda), to: toISO(domingo) };
  }
  const primeiro = new Date(now.getFullYear(), now.getMonth(), 1);
  const ultimo = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from: toISO(primeiro), to: toISO(ultimo) };
}

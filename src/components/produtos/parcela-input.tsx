"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CurrencyInput } from "@/components/ui/currency-input";
import { updatePrecoParcelado } from "@/server/actions/produtos/precos-parcelados";

export function ParcelaInput({
  varianteId,
  parcela,
  valorInicial,
}: {
  varianteId: string;
  parcela: number;
  valorInicial: number | null;
}) {
  const [valor, setValor] = useState(valorInicial ?? 0);
  const [salvo, setSalvo] = useState(valorInicial ?? 0);
  const [salvando, setSalvando] = useState(false);

  async function handleChange(novoValor: number) {
    setValor(novoValor);
    if (novoValor === salvo) return;
    setSalvando(true);
    try {
      await updatePrecoParcelado(varianteId, parcela, novoValor > 0 ? novoValor : null);
      setSalvo(novoValor);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar.");
      setValor(salvo);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <CurrencyInput value={valor} onChange={handleChange} disabled={salvando} className="h-8 w-24" />
  );
}

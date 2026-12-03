"use client";

import { useState } from "react";
import { toast } from "sonner";
import { getCodigosInternosExistentes } from "@/server/actions/produtos/products";
import { sugerirCodigosInternos, type SugestaoCodigo } from "@/lib/produtos/sugestao-codigo";

export function SugerirCodigoInterno({ onSelect }: { onSelect: (codigo: string) => void }) {
  const [sugestoes, setSugestoes] = useState<SugestaoCodigo[] | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function handleClick() {
    if (sugestoes) {
      setSugestoes(null);
      return;
    }
    setCarregando(true);
    try {
      const codigos = await getCodigosInternosExistentes();
      const resultado = sugerirCodigosInternos(codigos);
      if (resultado.length === 0) {
        toast.error("Nenhum código no padrão PREFIXO-NÚMERO cadastrado ainda pra sugerir a partir dele.");
        return;
      }
      setSugestoes(resultado);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível sugerir.");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={handleClick}
        disabled={carregando}
        className="text-xs text-gold underline-offset-2 hover:underline"
      >
        {carregando ? "Sugerindo..." : "Sugerir"}
      </button>
      {sugestoes?.map((s) => (
        <button
          key={s.prefixo}
          type="button"
          onClick={() => {
            onSelect(s.sugestao);
            setSugestoes(null);
          }}
          className="rounded-md border border-border px-1.5 py-0.5 text-xs text-foreground hover:bg-muted"
        >
          {s.sugestao}
        </button>
      ))}
    </span>
  );
}

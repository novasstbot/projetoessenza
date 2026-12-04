"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import type { LoteVariante, VarianteDetalhada } from "@/modules/produtos/types";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  });
}

export function LotesTab({
  variantes,
  lotes,
}: {
  variantes: VarianteDetalhada[];
  lotes: LoteVariante[];
}) {
  const [filtro, setFiltro] = useState("");

  if (variantes.length === 0) {
    return <p className="text-sm text-muted-foreground">Nenhuma variação cadastrada.</p>;
  }

  const termo = filtro.trim().toLowerCase();
  const variantesFiltradas = termo
    ? variantes.filter((v) => v.nome.toLowerCase().includes(termo))
    : variantes;
  const lotesPorVariante = new Map<string, LoteVariante[]>();
  for (const lote of lotes) {
    const lista = lotesPorVariante.get(lote.variante_id) ?? [];
    lista.push(lote);
    lotesPorVariante.set(lote.variante_id, lista);
  }

  return (
    <div className="space-y-4">
      <div className="relative max-w-sm">
        <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          placeholder="Filtrar por nome da variação"
          className="pl-8"
        />
      </div>

      <div className="space-y-4">
        {variantesFiltradas.map((variante) => {
          const lotesDaVariante = lotesPorVariante.get(variante.id) ?? [];
          return (
            <div key={variante.id} className="rounded-lg border border-border">
              <div className="border-b border-border bg-muted px-4 py-2.5">
                <p className="text-sm font-medium text-foreground">{variante.nome}</p>
                <p className="text-xs text-muted-foreground">{variante.codigo_interno}</p>
              </div>
              {lotesDaVariante.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                  Nenhum lote registrado ainda — entra um lote a cada compra recebida.
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {lotesDaVariante.map((lote) => (
                    <div
                      key={lote.numero}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-foreground">Lote {lote.numero}</span>
                        <Badge variant={lote.quantidade_restante > 0 ? "secondary" : "outline"}>
                          {lote.quantidade_restante > 0 ? "Ativo" : "Esgotado"}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {formatDateTime(lote.created_at)}
                        </span>
                      </div>
                      <span className="text-right text-muted-foreground">
                        {lote.quantidade_restante}/{lote.quantidade_inicial} un · custo{" "}
                        {formatCurrency(lote.custo_unitario)} · venda{" "}
                        {formatCurrency(lote.preco_venda)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

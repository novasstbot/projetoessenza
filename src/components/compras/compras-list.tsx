"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { DateRangeFilter, type DateRange } from "@/components/ui/date-range-filter";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ComprasTable } from "@/components/compras/compras-table";
import type { Compra, CompraStatus } from "@/modules/compras/types";

const TODOS = "todos";

const statusFiltroLabel: Record<CompraStatus, string> = {
  rascunho: "À receber",
  recebida: "Recebida",
  cancelada: "Cancelada",
};

export function ComprasList({
  compras,
  canManage,
  canExcluir,
}: {
  compras: Compra[];
  canManage: boolean;
  canExcluir: boolean;
}) {
  const [range, setRange] = useState<DateRange>(null);
  const [fornecedorBusca, setFornecedorBusca] = useState("");
  const [status, setStatus] = useState<CompraStatus | "todos">(TODOS);

  const filtradas = useMemo(() => {
    const termo = fornecedorBusca.trim().toLowerCase();
    return compras.filter((compra) => {
      const data = compra.created_at.slice(0, 10);
      const matchesRange = !range || (data >= range.from && data <= range.to);
      const matchesFornecedor = !termo || (compra.fornecedores?.nome ?? "").toLowerCase().includes(termo);
      const matchesStatus = status === TODOS || compra.status === status;
      return matchesRange && matchesFornecedor && matchesStatus;
    });
  }, [compras, range, fornecedorBusca, status]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <DateRangeFilter onChange={setRange} />
        <div className="relative w-56">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={fornecedorBusca}
            onChange={(e) => setFornecedorBusca(e.target.value)}
            placeholder="Buscar fornecedor"
            className="pl-8"
          />
        </div>
        <div className="flex gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={status === TODOS ? "secondary" : "outline"}
            onClick={() => setStatus(TODOS)}
          >
            Todos
          </Button>
          {(Object.keys(statusFiltroLabel) as CompraStatus[]).map((s) => (
            <Button
              key={s}
              type="button"
              size="sm"
              variant={status === s ? "secondary" : "outline"}
              onClick={() => setStatus(s)}
            >
              {statusFiltroLabel[s]}
            </Button>
          ))}
        </div>
      </div>
      <ComprasTable compras={filtradas} canManage={canManage} canExcluir={canExcluir} />
    </div>
  );
}

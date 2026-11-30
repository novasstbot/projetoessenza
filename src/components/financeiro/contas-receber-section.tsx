"use client";

import { useMemo, useState } from "react";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { DateRangeFilter, type DateRange } from "@/components/ui/date-range-filter";
import { computeRange } from "@/lib/date-range";
import { ContasReceberTable } from "@/components/financeiro/contas-receber-table";
import { NovaContaReceberDialog } from "@/components/financeiro/nova-conta-receber-dialog";
import type { ContaFinanceira, ContaReceber } from "@/modules/financeiro/types";

type ClienteOpcao = { id: string; full_name: string };

export function ContasReceberSection({
  contas,
  contasFinanceiras,
  clientes,
  canManage,
}: {
  contas: ContaReceber[];
  contasFinanceiras: ContaFinanceira[];
  clientes: ClienteOpcao[];
  canManage: boolean;
}) {
  const [range, setRange] = useState<DateRange>(() => computeRange("mes"));

  const filtradas = useMemo(() => {
    if (!range) return contas;
    return contas.filter((c) => c.vencimento >= range.from && c.vencimento <= range.to);
  }, [contas, range]);

  return (
    <CollapsibleCard
      title={`Contas a receber (${filtradas.length})`}
      actions={canManage && <NovaContaReceberDialog clientes={clientes} />}
    >
      <p className="mb-3 text-sm text-muted-foreground">
        Lançamentos manuais (acordos, parcelamentos combinados) — vendas no cartão/boleto aparecem em
        &ldquo;Recebíveis a prazo&rdquo;, abaixo.
      </p>
      <div className="mb-4">
        <DateRangeFilter onChange={setRange} defaultPreset="mes" />
      </div>
      <ContasReceberTable
        contas={filtradas}
        contasFinanceiras={contasFinanceiras}
        canManage={canManage}
      />
    </CollapsibleCard>
  );
}

"use client";

import { useMemo, useState } from "react";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { DateRangeFilter, type DateRange } from "@/components/ui/date-range-filter";
import { computeRange } from "@/lib/date-range";
import { ContasPagarTable } from "@/components/financeiro/contas-pagar-table";
import { NovaContaPagarDialog } from "@/components/financeiro/nova-conta-pagar-dialog";
import type { ContaFinanceira, ContaPagar } from "@/modules/financeiro/types";
import type { Fornecedor } from "@/modules/fornecedores/types";

export function ContasPagarSection({
  contas,
  contasFinanceiras,
  fornecedores,
  canManage,
}: {
  contas: ContaPagar[];
  contasFinanceiras: ContaFinanceira[];
  fornecedores: Fornecedor[];
  canManage: boolean;
}) {
  const [range, setRange] = useState<DateRange>(() => computeRange("mes"));

  const filtradas = useMemo(() => {
    if (!range) return contas;
    return contas.filter((c) => c.vencimento >= range.from && c.vencimento <= range.to);
  }, [contas, range]);

  return (
    <CollapsibleCard
      title={`Contas a pagar (${filtradas.length})`}
      actions={canManage && <NovaContaPagarDialog fornecedores={fornecedores} />}
    >
      <p className="mb-3 text-sm text-muted-foreground">
        Lançamentos manuais (boletos, fornecedores, despesas combinadas) — vendas não entram aqui.
      </p>
      <div className="mb-4">
        <DateRangeFilter onChange={setRange} defaultPreset="mes" />
      </div>
      <ContasPagarTable
        contas={filtradas}
        contasFinanceiras={contasFinanceiras}
        canManage={canManage}
      />
    </CollapsibleCard>
  );
}

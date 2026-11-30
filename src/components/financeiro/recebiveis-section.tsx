"use client";

import { useMemo, useState } from "react";
import { CollapsibleCard } from "@/components/ui/collapsible-card";
import { DateRangeFilter, type DateRange } from "@/components/ui/date-range-filter";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RecebiveisTable } from "@/components/financeiro/recebiveis-table";
import { recebivelSituacaoLabels } from "@/modules/financeiro/types";
import type {
  ContaFinanceira,
  RecebivelCartao,
  RecebivelCartaoSituacao,
} from "@/modules/financeiro/types";

const TODAS_SITUACOES = "todas";
const TODOS_TIPOS = "todos";

export function RecebiveisSection({
  recebiveis,
  contasFinanceiras,
}: {
  recebiveis: RecebivelCartao[];
  contasFinanceiras: ContaFinanceira[];
}) {
  const [range, setRange] = useState<DateRange>(null);
  const [situacao, setSituacao] = useState<RecebivelCartaoSituacao | "todas">(TODAS_SITUACOES);
  const [tipo, setTipo] = useState<"cartao" | "boleto" | "todos">(TODOS_TIPOS);

  const filtrados = useMemo(() => {
    return recebiveis.filter((r) => {
      const dentroDoRange = !range || (r.data_venda.slice(0, 10) >= range.from && r.data_venda.slice(0, 10) <= range.to);
      const situacaoOk = situacao === TODAS_SITUACOES || r.situacao === situacao;
      const tipoOk = tipo === TODOS_TIPOS || r.operadoras_cartao?.tipo === tipo;
      return dentroDoRange && situacaoOk && tipoOk;
    });
  }, [recebiveis, range, situacao, tipo]);

  return (
    <CollapsibleCard title={`Recebíveis a prazo — cartão e boleto (${filtrados.length})`}>
      <p className="mb-3 text-sm text-muted-foreground">
        Gerados automaticamente a cada venda no cartão ou boleto — não é lançado aqui manualmente.
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <DateRangeFilter onChange={setRange} />
        <Select value={tipo} onValueChange={(v) => v && setTipo(v as "cartao" | "boleto" | "todos")}>
          <SelectTrigger className="w-36">
            <SelectValue>
              {() => (tipo === "todos" ? "Todos os tipos" : tipo === "cartao" ? "Cartão" : "Boleto")}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS_TIPOS}>Todos os tipos</SelectItem>
            <SelectItem value="cartao">Cartão</SelectItem>
            <SelectItem value="boleto">Boleto</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={situacao}
          onValueChange={(v) => v && setSituacao(v as RecebivelCartaoSituacao | "todas")}
        >
          <SelectTrigger className="w-48">
            <SelectValue>
              {() => (situacao === TODAS_SITUACOES ? "Todas as situações" : recebivelSituacaoLabels[situacao])}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODAS_SITUACOES}>Todas as situações</SelectItem>
            {Object.entries(recebivelSituacaoLabels).map(([valor, label]) => (
              <SelectItem key={valor} value={valor}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <RecebiveisTable recebiveis={filtrados} contasFinanceiras={contasFinanceiras} />
    </CollapsibleCard>
  );
}

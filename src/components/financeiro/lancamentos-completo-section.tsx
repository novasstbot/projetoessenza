"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { DateRangeFilter, type DateRange } from "@/components/ui/date-range-filter";
import { computeRange } from "@/lib/date-range";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getLancamentosFinanceiros } from "@/server/actions/financeiro/lancamentos";
import {
  lancamentoTipoLabels,
  lancamentoOrigemLabels,
  type LancamentoFinanceiro,
  type LancamentoTipo,
  type LancamentoOrigem,
} from "@/modules/financeiro/types";

const TODOS = "todos";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function formatDate(value: string) {
  if (!value) return "—";
  return new Date(value.length <= 10 ? `${value}T00:00:00` : value).toLocaleDateString("pt-BR");
}

const corPorTipo: Record<LancamentoTipo, string> = {
  pagar: "text-destructive",
  receber: "text-gold",
  caixa: "text-foreground",
};

export function LancamentosCompletoSection({
  lancamentosIniciais,
}: {
  lancamentosIniciais: LancamentoFinanceiro[];
}) {
  const [lancamentos, setLancamentos] = useState(lancamentosIniciais);
  const [loading, setLoading] = useState(false);
  const [range, setRange] = useState<DateRange>(() => computeRange("mes"));
  const [tipo, setTipo] = useState<LancamentoTipo | "todos">(TODOS);
  const [origem, setOrigem] = useState<LancamentoOrigem | "todos">(TODOS);

  const primeiraRenderizacao = useRef(true);

  useEffect(() => {
    if (primeiraRenderizacao.current) {
      primeiraRenderizacao.current = false;
      return;
    }
    setLoading(true);
    getLancamentosFinanceiros(range)
      .then(setLancamentos)
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : "Não foi possível carregar."),
      )
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range?.from, range?.to]);

  const filtrados = useMemo(() => {
    return lancamentos.filter((l) => {
      const tipoOk = tipo === TODOS || l.tipo === tipo;
      const origemOk = origem === TODOS || l.origem === origem;
      return tipoOk && origemOk;
    });
  }, [lancamentos, tipo, origem]);

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        <p className="text-sm text-muted-foreground">
          Todos os lançamentos (contas a pagar, contas a receber, recebíveis de cartão/boleto e
          caixas fechados) numa tabela só, pra comparar de uma vez.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <DateRangeFilter onChange={setRange} defaultPreset="mes" />
          <Select value={tipo} onValueChange={(v) => v && setTipo(v as LancamentoTipo | "todos")}>
            <SelectTrigger className="w-40">
              <SelectValue>
                {() => (tipo === TODOS ? "Todos os tipos" : lancamentoTipoLabels[tipo])}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todos os tipos</SelectItem>
              {Object.entries(lancamentoTipoLabels).map(([valor, label]) => (
                <SelectItem key={valor} value={valor}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={origem}
            onValueChange={(v) => v && setOrigem(v as LancamentoOrigem | "todos")}
          >
            <SelectTrigger className="w-40">
              <SelectValue>
                {() => (origem === TODOS ? "Todas as origens" : lancamentoOrigemLabels[origem])}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todas as origens</SelectItem>
              {Object.entries(lancamentoOrigemLabels).map(([valor, label]) => (
                <SelectItem key={valor} value={valor}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-max text-sm">
            <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Data</th>
                <th className="px-4 py-2.5 font-medium">Descrição</th>
                <th className="px-4 py-2.5 font-medium">Tipo</th>
                <th className="px-4 py-2.5 font-medium">Origem</th>
                <th className="px-4 py-2.5 font-medium">Valor</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    Carregando...
                  </td>
                </tr>
              ) : filtrados.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    Nenhum lançamento encontrado.
                  </td>
                </tr>
              ) : (
                filtrados.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 text-muted-foreground">{formatDate(l.data)}</td>
                    <td className="px-4 py-2.5 font-medium text-foreground">{l.descricao}</td>
                    <td className="px-4 py-2.5">
                      <Badge variant="outline">{lancamentoTipoLabels[l.tipo]}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {lancamentoOrigemLabels[l.origem]}
                    </td>
                    <td className={`px-4 py-2.5 font-medium ${corPorTipo[l.tipo]}`}>
                      {formatCurrency(l.valor)}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{l.statusLabel}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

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
import type { Fornecedor } from "@/modules/fornecedores/types";
import type { ContaFinanceira } from "@/modules/financeiro/types";
import { EditarContaPagarDialog } from "@/components/financeiro/editar-conta-pagar-dialog";
import { EditarContaReceberDialog } from "@/components/financeiro/editar-conta-receber-dialog";
import { CancelarContaDialog } from "@/components/financeiro/cancelar-conta-dialog";
import { BaixarContaDialog } from "@/components/financeiro/baixar-conta-dialog";
import { EstornarBaixaDialog } from "@/components/financeiro/estornar-baixa-dialog";
import { BaixarRecebivelDialog } from "@/components/financeiro/baixar-recebivel-dialog";
import { AnteciparRecebivelDialog } from "@/components/financeiro/antecipar-recebivel-dialog";
import { EditarRecebivelDialog } from "@/components/financeiro/editar-recebivel-dialog";
import { EstornarBaixaRecebivelDialog } from "@/components/financeiro/estornar-baixa-recebivel-dialog";

type ClienteOpcao = { id: string; full_name: string };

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
  fornecedores,
  clientes,
  contasFinanceiras,
}: {
  lancamentosIniciais: LancamentoFinanceiro[];
  fornecedores: Fornecedor[];
  clientes: ClienteOpcao[];
  contasFinanceiras: ContaFinanceira[];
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

  const totais = useMemo(() => {
    const totalPagar = filtrados
      .filter((l) => l.tipo === "pagar")
      .reduce((sum, l) => sum + l.valor, 0);
    const totalReceber = filtrados
      .filter((l) => l.tipo === "receber")
      .reduce((sum, l) => sum + l.valor, 0);
    const totalCaixa = filtrados
      .filter((l) => l.tipo === "caixa")
      .reduce((sum, l) => sum + l.valor, 0);
    return { totalPagar, totalReceber, totalCaixa, saldo: totalReceber - totalPagar };
  }, [filtrados]);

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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-border px-4 py-3">
            <p className="text-xs text-muted-foreground">Total a pagar</p>
            <p className="text-lg font-semibold text-destructive">
              {formatCurrency(totais.totalPagar)}
            </p>
          </div>
          <div className="rounded-lg border border-border px-4 py-3">
            <p className="text-xs text-muted-foreground">Total a receber</p>
            <p className="text-lg font-semibold text-gold">{formatCurrency(totais.totalReceber)}</p>
          </div>
          <div className="rounded-lg border border-border px-4 py-3">
            <p className="text-xs text-muted-foreground">Caixas fechados</p>
            <p className="text-lg font-semibold text-foreground">
              {formatCurrency(totais.totalCaixa)}
            </p>
          </div>
          <div className="rounded-lg border border-border px-4 py-3">
            <p className="text-xs text-muted-foreground">Saldo (receber − pagar)</p>
            <p
              className={`text-lg font-semibold ${totais.saldo >= 0 ? "text-gold" : "text-destructive"}`}
            >
              {formatCurrency(totais.saldo)}
            </p>
          </div>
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
                <th className="px-4 py-2.5 font-medium text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    Carregando...
                  </td>
                </tr>
              ) : filtrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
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
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1">
                        {l.tipo === "pagar" && l.statusRaw === "pendente" && (
                          <>
                            <BaixarContaDialog
                              contaId={l.entidadeId}
                              tipo="pagar"
                              contasFinanceiras={contasFinanceiras}
                            />
                            <EditarContaPagarDialog
                              contaId={l.entidadeId}
                              valoresIniciais={{
                                descricao: l.descricaoRaw,
                                categoria: l.categoria ?? "",
                                valor: l.valor,
                                vencimento: l.data,
                                fornecedorId: l.fornecedorId ?? "",
                              }}
                              fornecedores={fornecedores}
                            />
                            <CancelarContaDialog contaId={l.entidadeId} tipo="pagar" />
                          </>
                        )}
                        {l.tipo === "pagar" && l.statusRaw === "pago" && (
                          <>
                            <EditarContaPagarDialog
                              contaId={l.entidadeId}
                              valoresIniciais={{
                                descricao: l.descricaoRaw,
                                categoria: l.categoria ?? "",
                                valor: l.valor,
                                vencimento: l.data,
                                fornecedorId: l.fornecedorId ?? "",
                                contaFinanceiraId: l.contaFinanceiraId ?? "",
                              }}
                              fornecedores={fornecedores}
                              contasFinanceiras={contasFinanceiras}
                            />
                            <EstornarBaixaDialog
                              contaId={l.entidadeId}
                              tipo="pagar"
                              compraId={l.compraId}
                              compraStatus={l.compraStatus}
                            />
                          </>
                        )}
                        {l.tipo === "receber" && l.origem === "manual" && l.statusRaw === "pendente" && (
                          <>
                            <BaixarContaDialog
                              contaId={l.entidadeId}
                              tipo="receber"
                              contasFinanceiras={contasFinanceiras}
                            />
                            <EditarContaReceberDialog
                              contaId={l.entidadeId}
                              valoresIniciais={{
                                descricao: l.descricaoRaw,
                                valor: l.valor,
                                vencimento: l.data,
                                clienteId: l.clienteId ?? "",
                              }}
                              clientes={clientes}
                            />
                            <CancelarContaDialog contaId={l.entidadeId} tipo="receber" />
                          </>
                        )}
                        {l.tipo === "receber" && l.origem === "manual" && l.statusRaw === "recebido" && (
                          <>
                            <EditarContaReceberDialog
                              contaId={l.entidadeId}
                              valoresIniciais={{
                                descricao: l.descricaoRaw,
                                valor: l.valor,
                                vencimento: l.data,
                                clienteId: l.clienteId ?? "",
                                contaFinanceiraId: l.contaFinanceiraId ?? "",
                              }}
                              clientes={clientes}
                              contasFinanceiras={contasFinanceiras}
                            />
                            <EstornarBaixaDialog contaId={l.entidadeId} tipo="receber" />
                          </>
                        )}
                        {l.tipo === "receber" &&
                          (l.origem === "cartao" || l.origem === "boleto") &&
                          (l.statusRaw === "pendente" || l.statusRaw === "recebido_parcial") && (
                            <>
                              <BaixarRecebivelDialog
                                recebivelId={l.entidadeId}
                                valorPendente={Math.max(l.valor - (l.valorRecebido ?? 0), 0)}
                                contasFinanceiras={contasFinanceiras}
                              />
                              <EditarRecebivelDialog
                                recebivelId={l.entidadeId}
                                dataPrevistaRecebimento={l.data}
                                valorLiquido={l.valor}
                              />
                              {l.statusRaw === "pendente" && l.taxaAntecipacaoPercentual != null && (
                                <AnteciparRecebivelDialog
                                  recebivelId={l.entidadeId}
                                  valorAntecipado={l.valor * (1 - l.taxaAntecipacaoPercentual / 100)}
                                />
                              )}
                            </>
                          )}
                        {l.tipo === "receber" &&
                          (l.origem === "cartao" || l.origem === "boleto") &&
                          (l.statusRaw === "recebido" || l.statusRaw === "recebido_parcial") && (
                            <EstornarBaixaRecebivelDialog recebivelId={l.entidadeId} />
                          )}
                      </div>
                    </td>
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

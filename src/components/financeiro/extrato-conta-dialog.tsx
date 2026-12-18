"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Undo2, Pencil } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getExtratoConta, estornarMovimentacaoFinanceira } from "@/server/actions/financeiro/contas";
import { registrarAporte, registrarRetirada } from "@/server/actions/financeiro/transferencias";
import { movimentacaoCategoriaLabels, type MovimentacaoCategoria } from "@/modules/financeiro/types";
import type { ContaFinanceira, MovimentoExtratoConta } from "@/modules/financeiro/types";

const TODAS_CATEGORIAS = "todas";
const CATEGORIAS_EDITAVEIS: MovimentacaoCategoria[] = ["aporte", "retirada_socio"];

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

function motivoBloqueio(m: MovimentoExtratoConta) {
  if (m.estornada) return "Estornada";
  if (m.estorno_de_id) return "Estorno";
  if (m.categoria === "venda") return "Venda — cancele pela venda";
  if (m.movimentacao_caixa_id) return "Veio do caixa — estorne por lá";
  return null;
}

function CancelarMovimentoDialog({
  movimentoId,
  onDone,
}: {
  movimentoId: string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleConfirm() {
    if (motivo.trim().length < 3) {
      toast.error("Descreva o motivo.");
      return;
    }
    setSubmitting(true);
    try {
      await estornarMovimentacaoFinanceira(movimentoId, { motivo: motivo.trim() });
      toast.success("Movimentação cancelada.");
      setOpen(false);
      setMotivo("");
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível cancelar.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Cancelar"
        onClick={() => setOpen(true)}
      >
        <Undo2 className="size-3.5" />
      </Button>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Cancelar movimentação</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Motivo</Label>
            <Input
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Justifique o cancelamento"
            />
          </div>
          <Button onClick={handleConfirm} disabled={submitting} className="w-full">
            {submitting ? "Cancelando..." : "Confirmar cancelamento"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EditarMovimentoDialog({
  movimento,
  contaId,
  onDone,
}: {
  movimento: MovimentoExtratoConta;
  contaId: string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [valor, setValor] = useState(movimento.valor);
  const [motivo, setMotivo] = useState(movimento.descricao);
  const [submitting, setSubmitting] = useState(false);

  async function handleConfirm() {
    if (motivo.trim().length < 3) {
      toast.error("Descreva o motivo.");
      return;
    }
    if (valor <= 0) {
      toast.error("Informe um valor maior que zero.");
      return;
    }
    setSubmitting(true);
    try {
      await estornarMovimentacaoFinanceira(movimento.id, {
        motivo: `Edição: substituído por novo lançamento (${motivo.trim()})`,
      });
      if (movimento.categoria === "retirada_socio") {
        await registrarRetirada({ contaId, valor, motivo: motivo.trim() });
      } else {
        await registrarAporte({ contaId, valor, motivo: motivo.trim() });
      }
      toast.success("Movimentação editada.");
      setOpen(false);
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível editar.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Editar"
        onClick={() => setOpen(true)}
      >
        <Pencil className="size-3.5" />
      </Button>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Editar movimentação</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Isso cancela o lançamento original e cria um novo com os valores abaixo — o histórico
            do lançamento antigo fica preservado.
          </p>
          <div className="space-y-1.5">
            <Label>Valor (R$)</Label>
            <CurrencyInput value={valor} onChange={setValor} />
          </div>
          <div className="space-y-1.5">
            <Label>Descrição / motivo</Label>
            <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </div>
          <Button onClick={handleConfirm} disabled={submitting} className="w-full">
            {submitting ? "Salvando..." : "Salvar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ExtratoContaDialog({
  conta,
  open,
  onOpenChange,
}: {
  conta: ContaFinanceira | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [movimentos, setMovimentos] = useState<MovimentoExtratoConta[]>([]);
  const [loading, setLoading] = useState(false);
  const [categoria, setCategoria] = useState<MovimentacaoCategoria | "todas">(TODAS_CATEGORIAS);

  function carregarMovimentos() {
    if (!conta) return;
    setLoading(true);
    getExtratoConta(conta.id)
      .then(setMovimentos)
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : "Não foi possível carregar o extrato."),
      )
      .finally(() => setLoading(false));
  }

  const primeiraRenderizacao = useRef(true);

  useEffect(() => {
    if (primeiraRenderizacao.current || !open || !conta) {
      primeiraRenderizacao.current = false;
      return;
    }
    setLoading(true);
    getExtratoConta(conta.id)
      .then(setMovimentos)
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : "Não foi possível carregar o extrato."),
      )
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, conta?.id]);

  function handleAcaoConcluida() {
    router.refresh();
    carregarMovimentos();
  }

  const movimentosFiltrados = useMemo(
    () => (categoria === TODAS_CATEGORIAS ? movimentos : movimentos.filter((m) => m.categoria === categoria)),
    [movimentos, categoria],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Extrato — {conta?.nome}</DialogTitle>
        </DialogHeader>
        {movimentos.length > 0 && (
          <Select
            value={categoria}
            onValueChange={(v) => v && setCategoria(v as MovimentacaoCategoria | "todas")}
          >
            <SelectTrigger className="w-full">
              <SelectValue>
                {() =>
                  categoria === TODAS_CATEGORIAS
                    ? "Todos os tipos"
                    : movimentacaoCategoriaLabels[categoria]
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODAS_CATEGORIAS}>Todos os tipos</SelectItem>
              {Object.entries(movimentacaoCategoriaLabels).map(([valor, label]) => (
                <SelectItem key={valor} value={valor}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <div className="max-h-[60vh] divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {loading ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">Carregando...</p>
          ) : movimentosFiltrados.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              Nenhuma movimentação encontrada.
            </p>
          ) : (
            movimentosFiltrados.map((m) => {
              const bloqueio = motivoBloqueio(m);
              return (
                <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline">{movimentacaoCategoriaLabels[m.categoria]}</Badge>
                      <span className="text-xs text-muted-foreground">{formatDateTime(m.created_at)}</span>
                    </div>
                    <p className="mt-0.5 text-foreground">{m.descricao}</p>
                    {bloqueio && <p className="mt-0.5 text-xs text-muted-foreground">{bloqueio}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {!bloqueio && conta && CATEGORIAS_EDITAVEIS.includes(m.categoria) && (
                      <EditarMovimentoDialog
                        movimento={m}
                        contaId={conta.id}
                        onDone={handleAcaoConcluida}
                      />
                    )}
                    {!bloqueio && (
                      <CancelarMovimentoDialog movimentoId={m.id} onDone={handleAcaoConcluida} />
                    )}
                    <span
                      className={`whitespace-nowrap font-medium ${m.tipo === "entrada" ? "text-foreground" : "text-destructive"}`}
                    >
                      {m.tipo === "entrada" ? "+" : "-"}
                      {formatCurrency(m.valor)}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

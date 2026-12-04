"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getExtratoConta } from "@/server/actions/financeiro/contas";
import { movimentacaoCategoriaLabels, type MovimentacaoCategoria } from "@/modules/financeiro/types";
import type { ContaFinanceira, MovimentoExtratoConta } from "@/modules/financeiro/types";

const TODAS_CATEGORIAS = "todas";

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

export function ExtratoContaDialog({
  conta,
  open,
  onOpenChange,
}: {
  conta: ContaFinanceira | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [movimentos, setMovimentos] = useState<MovimentoExtratoConta[]>([]);
  const [loading, setLoading] = useState(false);
  const [categoria, setCategoria] = useState<MovimentacaoCategoria | "todas">(TODAS_CATEGORIAS);

  async function handleOpenChange(nextOpen: boolean) {
    onOpenChange(nextOpen);
    if (nextOpen && conta) {
      setCategoria(TODAS_CATEGORIAS);
      setLoading(true);
      try {
        const data = await getExtratoConta(conta.id);
        setMovimentos(data as MovimentoExtratoConta[]);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Não foi possível carregar o extrato.");
      } finally {
        setLoading(false);
      }
    }
  }

  const movimentosFiltrados = useMemo(
    () => (categoria === TODAS_CATEGORIAS ? movimentos : movimentos.filter((m) => m.categoria === categoria)),
    [movimentos, categoria],
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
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
            movimentosFiltrados.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline">{movimentacaoCategoriaLabels[m.categoria]}</Badge>
                    <span className="text-xs text-muted-foreground">{formatDateTime(m.created_at)}</span>
                  </div>
                  <p className="mt-0.5 text-foreground">{m.descricao}</p>
                </div>
                <span
                  className={`whitespace-nowrap font-medium ${m.tipo === "entrada" ? "text-foreground" : "text-destructive"}`}
                >
                  {m.tipo === "entrada" ? "+" : "-"}
                  {formatCurrency(m.valor)}
                </span>
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

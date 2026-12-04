"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { History, Search, ChevronLeft, ChevronRight } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { getHistoricoMovimentacoes } from "@/server/actions/estoque/movements";
import type { Movimentacao } from "@/modules/estoque/types";

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  });
}

function HistoricoLista() {
  const [termo, setTermo] = useState("");
  const [page, setPage] = useState(0);
  const [movimentacoes, setMovimentacoes] = useState<Movimentacao[]>([]);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const handle = setTimeout(() => {
      setLoading(true);
      getHistoricoMovimentacoes({ page, termo })
        .then((res) => {
          setMovimentacoes(res.movimentacoes as unknown as Movimentacao[]);
          setTotal(res.total);
          setPageSize(res.pageSize);
        })
        .catch((error) =>
          toast.error(error instanceof Error ? error.message : "Não foi possível carregar."),
        )
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(handle);
  }, [page, termo]);

  const totalPaginas = Math.max(Math.ceil(total / pageSize), 1);

  return (
    <div>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={termo}
          onChange={(e) => {
            setTermo(e.target.value);
            setPage(0);
          }}
          placeholder="Pesquisar produto ou código"
          className="pl-8"
        />
      </div>

      <div className="max-h-[50vh] space-y-3 overflow-y-auto">
        {loading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Carregando...</p>
        ) : movimentacoes.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhuma movimentação encontrada.
          </p>
        ) : (
          movimentacoes.map((mov) => (
            <div key={mov.id} className="border-b border-border pb-2 text-sm last:border-0">
              <div className="flex items-center justify-between">
                <span className="font-medium text-foreground">
                  {mov.produto_variantes?.nome ?? "—"}
                </span>
                <Badge variant={mov.tipo === "entrada" ? "secondary" : "outline"}>
                  {mov.tipo === "entrada" ? "+" : "-"}
                  {mov.quantidade}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {mov.motivo} — {mov.profiles?.full_name ?? "usuário"} em{" "}
                {formatDateTime(mov.created_at)}
              </p>
            </div>
          ))
        )}
      </div>

      {total > pageSize && (
        <div className="mt-3 flex items-center justify-between text-sm">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Página anterior"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(p - 1, 0))}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span className="text-xs text-muted-foreground">
            Página {page + 1} de {totalPaginas}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Próxima página"
            disabled={page + 1 >= totalPaginas}
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      )}
    </div>
  );
}

export function HistoricoMovimentacoesDialog() {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" className="gap-1.5">
            <History className="size-3.5" />
            Histórico de movimentações
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Histórico de movimentações</DialogTitle>
        </DialogHeader>
        {open && <HistoricoLista />}
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState } from "react";
import { History } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { Movimentacao } from "@/modules/estoque/types";

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function HistoricoMovimentacoesDialog({ movimentacoes }: { movimentacoes: Movimentacao[] }) {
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
        <div className="max-h-[60vh] space-y-3 overflow-y-auto">
          {movimentacoes.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nenhuma movimentação registrada ainda.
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
      </DialogContent>
    </Dialog>
  );
}

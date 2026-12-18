"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

// Não dismissível de propósito: onOpenChange ignora qualquer tentativa de
// fechar (Esc, clique fora) — só sai daqui fechando o caixa no PDV.
export function CaixaAtrasadoModal({ abertoEm }: { abertoEm: string }) {
  return (
    <Dialog open onOpenChange={() => {}}>
      <DialogContent showCloseButton={false} className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="size-4 text-destructive" />
            Caixa de outro dia ainda aberto
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          O caixa aberto em {formatDateTime(abertoEm)} não foi fechado. Para registrar novas
          vendas, esse caixa precisa ser fechado e um novo caixa deve ser aberto.
        </p>
        <Link href="/pdv" className={cn(buttonVariants(), "w-full")}>
          Ir para o PDV
        </Link>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState } from "react";
import { toast } from "sonner";
import { KeyRound } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { gerarCodigoCancelamento } from "@/server/actions/pdv/vendas";

export function GerarCodigoCancelamentoDialog() {
  const [open, setOpen] = useState(false);
  const [codigo, setCodigo] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);

  async function handleGerar() {
    setGerando(true);
    try {
      const novoCodigo = await gerarCodigoCancelamento();
      setCodigo(novoCodigo);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível gerar o código.");
    } finally {
      setGerando(false);
    }
  }

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) setCodigo(null);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" className="gap-1.5">
            <KeyRound className="size-3.5" />
            Liberar cancelamento
          </Button>
        }
      />
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Código de liberação</DialogTitle>
        </DialogHeader>
        {codigo ? (
          <div className="space-y-3 text-center">
            <p className="text-sm text-muted-foreground">
              Passe esse código pro operador de caixa cancelar a venda. Vale por 10 minutos e só
              pode ser usado uma vez.
            </p>
            <p className="font-heading text-4xl font-semibold tracking-[0.3em] text-foreground">
              {codigo}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={handleGerar} disabled={gerando}>
              Gerar outro
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Gera um código de 4 dígitos de uso único pra liberar o cancelamento de uma venda no
              PDV, sem precisar digitar sua senha no terminal.
            </p>
            <Button type="button" onClick={handleGerar} disabled={gerando} className="w-full">
              {gerando ? "Gerando..." : "Gerar código"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

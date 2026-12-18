"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { atualizarRecebivelCartao } from "@/server/actions/financeiro/recebiveis";

export function EditarRecebivelDialog({
  recebivelId,
  dataPrevistaRecebimento,
  valorLiquido,
}: {
  recebivelId: string;
  dataPrevistaRecebimento: string;
  valorLiquido: number;
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(dataPrevistaRecebimento);
  const [valor, setValor] = useState(valorLiquido);
  const [motivo, setMotivo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();

  async function handleConfirm() {
    if (!data) {
      toast.error("Informe a data prevista.");
      return;
    }
    if (motivo.trim().length < 3) {
      toast.error("Descreva o motivo da edição.");
      return;
    }
    setSubmitting(true);
    try {
      await atualizarRecebivelCartao(recebivelId, {
        dataPrevistaRecebimento: data,
        valorLiquido: valor,
        motivo: motivo.trim(),
      });
      toast.success("Recebível atualizado.");
      setOpen(false);
      setMotivo("");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível editar.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      setData(dataPrevistaRecebimento);
      setValor(valorLiquido);
      setMotivo("");
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Editar"
        onClick={() => handleOpenChange(true)}
      >
        <Pencil className="size-3.5" />
      </Button>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Editar recebível</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Use pra corrigir uma previsão errada ou registrar que o valor será diferente do
            calculado (ex.: a operadora vai pagar menos). O motivo fica no histórico.
          </p>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Valor líquido</Label>
              <CurrencyInput value={valor} onChange={setValor} />
            </div>
            <div className="space-y-1.5">
              <Label>Data prevista</Label>
              <Input type="date" value={data} onChange={(e) => setData(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Motivo</Label>
            <Input
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Justifique a edição"
            />
          </div>
          <Button onClick={handleConfirm} disabled={submitting} className="w-full">
            {submitting ? "Salvando..." : "Salvar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

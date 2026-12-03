"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Undo2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { estornarBaixaContaPagar, estornarBaixaContaReceber } from "@/server/actions/financeiro/contas";
import { cancelarCompra } from "@/server/actions/compras/compras";

export function EstornarBaixaDialog({
  contaId,
  tipo,
  compraId = null,
  compraStatus = null,
}: {
  contaId: string;
  tipo: "pagar" | "receber";
  compraId?: string | null;
  compraStatus?: "rascunho" | "recebida" | "cancelada" | null;
}) {
  const [open, setOpen] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [cancelarJunto, setCancelarJunto] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();

  async function handleConfirm() {
    if (motivo.trim().length < 3) {
      toast.error("Descreva o motivo.");
      return;
    }
    setSubmitting(true);
    try {
      if (tipo === "pagar") {
        await estornarBaixaContaPagar(contaId, { motivo: motivo.trim() });
      } else {
        await estornarBaixaContaReceber(contaId, { motivo: motivo.trim() });
      }

      if (tipo === "pagar" && compraId && compraStatus === "rascunho" && cancelarJunto) {
        try {
          await cancelarCompra(compraId);
          toast.success("Baixa estornada e compra cancelada.");
        } catch (error) {
          toast.error(
            error instanceof Error
              ? `Baixa estornada, mas não foi possível cancelar a compra: ${error.message}`
              : "Baixa estornada, mas não foi possível cancelar a compra.",
          );
        }
      } else {
        toast.success("Baixa estornada.");
      }

      setOpen(false);
      setMotivo("");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível estornar a baixa.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="ghost" size="sm" className="gap-1.5">
            <Undo2 className="size-3.5" />
            Estornar
          </Button>
        }
      />
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Estornar baixa</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Motivo</Label>
            <Input
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Justifique o estorno"
            />
          </div>

          {tipo === "pagar" && compraId && compraStatus === "rascunho" && (
            <div className="flex items-start gap-2.5 text-sm text-foreground">
              <Switch
                size="sm"
                checked={cancelarJunto}
                onCheckedChange={(v) => setCancelarJunto(v === true)}
                className="mt-0.5"
              />
              <span>
                Cancelar a compra junto
                <span className="block text-xs text-muted-foreground">
                  Essa conta veio de uma compra à vista. Como ela ainda não foi recebida (sem
                  impacto no estoque), cancelar junto evita deixar uma conta &quot;pendente&quot;
                  de uma compra que era pra ter sido paga na hora.
                </span>
              </span>
            </div>
          )}

          {tipo === "pagar" && compraId && compraStatus === "recebida" && (
            <p className="text-xs text-muted-foreground">
              Essa conta veio de uma compra já recebida (o estoque já deu entrada). Estornar aqui
              desfaz só o pagamento — não reverte o estoque.
            </p>
          )}

          <Button onClick={handleConfirm} disabled={submitting} className="w-full">
            {submitting ? "Confirmando..." : "Confirmar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

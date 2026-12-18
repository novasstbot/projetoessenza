"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LockKeyhole } from "lucide-react";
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
import { CurrencyInput } from "@/components/ui/currency-input";
import { fecharCaixa } from "@/server/actions/pdv/caixa";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

export function FechamentoForm({
  caixaId,
  esperado,
  valorAbertura,
  saldoCofreNaAbertura,
  onSuccess,
}: {
  caixaId: string;
  esperado: number;
  valorAbertura: number;
  saldoCofreNaAbertura: number | null;
  onSuccess: () => void;
}) {
  const router = useRouter();
  const [valorInformado, setValorInformado] = useState(0);
  const [observacao, setObservacao] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const diferenca = Math.round((valorInformado - esperado) * 100) / 100;
  const precisaJustificativa = diferenca !== 0;

  async function handleSubmit() {
    if (precisaJustificativa && observacao.trim() === "") {
      toast.error("Informe uma justificativa para a diferença de caixa.");
      return;
    }
    setSubmitting(true);
    try {
      await fecharCaixa(caixaId, {
        valorInformado,
        observacao,
      });
      toast.success("Caixa fechado.");
      onSuccess();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível fechar o caixa.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {saldoCofreNaAbertura !== null && valorAbertura > saldoCofreNaAbertura && (
        <div className="rounded-lg bg-rose/40 p-3 text-sm text-foreground">
          <p className="mb-0.5 text-xs font-medium text-muted-foreground">Atenção ao Cofre</p>
          Este caixa foi aberto com {formatCurrency(valorAbertura)}, porém o Cofre tinha saldo de{" "}
          {formatCurrency(saldoCofreNaAbertura)} antes dessa abertura. Ajuste o valor do Cofre.
        </div>
      )}

      <div className="space-y-1.5">
        <Label>Valor contado (R$)</Label>
        <CurrencyInput value={valorInformado} onChange={setValorInformado} />
      </div>

      <div className="space-y-1 border-t border-border pt-3 text-sm">
        <div className="flex justify-between text-muted-foreground">
          <span>Esperado</span>
          <span>{formatCurrency(esperado)}</span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>Contado</span>
          <span>{formatCurrency(valorInformado)}</span>
        </div>
        <div className="flex justify-between font-medium text-foreground">
          <span>Diferença</span>
          <span className={diferenca !== 0 ? "text-destructive" : undefined}>
            {formatCurrency(diferenca)}
          </span>
        </div>
      </div>

      {precisaJustificativa && (
        <div className="space-y-1.5">
          <Label>Justificativa da diferença (obrigatória)</Label>
          <Input
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            placeholder="Explique o motivo da diferença"
          />
        </div>
      )}

      <Button onClick={handleSubmit} disabled={submitting} className="w-full">
        {submitting ? "Fechando..." : "Confirmar fechamento"}
      </Button>
    </div>
  );
}

export function FechamentoDialog({
  caixaId,
  esperado,
  valorAbertura,
  saldoCofreNaAbertura,
}: {
  caixaId: string;
  esperado: number;
  valorAbertura: number;
  saldoCofreNaAbertura: number | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm" className="gap-1.5 bg-black text-white hover:bg-black/80">
            <LockKeyhole className="size-3.5" />
            Fechar caixa
          </Button>
        }
      />
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Fechar caixa</DialogTitle>
        </DialogHeader>
        {open && (
          <FechamentoForm
            caixaId={caixaId}
            esperado={esperado}
            valorAbertura={valorAbertura}
            saldoCofreNaAbertura={saldoCofreNaAbertura}
            onSuccess={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

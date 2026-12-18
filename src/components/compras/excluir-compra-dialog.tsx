"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2, AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { getResumoExclusaoCompra, excluirCompra } from "@/server/actions/compras/compras";
import type { ResumoExclusaoCompra } from "@/modules/compras/types";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

export function ExcluirCompraDialog({ compraId }: { compraId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resumo, setResumo] = useState<ResumoExclusaoCompra | null>(null);
  const primeiraRenderizacao = useRef(true);
  const router = useRouter();

  useEffect(() => {
    if (primeiraRenderizacao.current || !open) {
      primeiraRenderizacao.current = false;
      return;
    }
    setLoading(true);
    getResumoExclusaoCompra(compraId)
      .then(setResumo)
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : "Não foi possível verificar a compra."),
      )
      .finally(() => setLoading(false));
  }, [open, compraId]);

  async function handleConfirm() {
    setSubmitting(true);
    try {
      await excluirCompra(compraId);
      toast.success("Compra excluída.");
      setOpen(false);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível excluir.");
    } finally {
      setSubmitting(false);
    }
  }

  const algumNegativaria = resumo?.itens.some((i) => i.ficariaNegativo) ?? false;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Excluir compra"
        title="Excluir compra"
        onClick={() => setOpen(true)}
      >
        <Trash2 className="size-3.5 text-destructive" />
      </Button>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Excluir compra</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {loading ? (
            <p className="text-sm text-muted-foreground">Verificando vínculos...</p>
          ) : (
            <div className="space-y-2 text-sm">
              <p>Excluir essa compra definitivamente?</p>
              {resumo && (
                <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                  <li>
                    O lançamento financeiro de{" "}
                    <span className="font-medium text-foreground">
                      {formatCurrency(resumo.valorFinanceiro)}
                    </span>{" "}
                    será removido.
                  </li>
                  {resumo.itens.map((item, i) => (
                    <li key={i}>
                      Remove <span className="font-medium text-foreground">{item.quantidadeRemover}</span>{" "}
                      unidade(s) do estoque de{" "}
                      <span className="font-medium text-foreground">{item.produtoNome}</span>
                      {item.ficariaNegativo && " (zerado — parte já tinha sido vendida)"}
                    </li>
                  ))}
                </ul>
              )}
              {algumNegativaria && (
                <p className="flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-500">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  Parte desse estoque já foi vendida — ao excluir, o saldo ficaria negativo, então vamos
                  deixá-lo em zero em vez disso.
                </p>
              )}
            </div>
          )}
          <Button
            onClick={handleConfirm}
            disabled={submitting || loading}
            variant="destructive"
            className="w-full"
          >
            {submitting ? "Excluindo..." : "Excluir definitivamente"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { getResumoExclusaoProduto, excluirProduto } from "@/server/actions/produtos/products";
import type { ResumoExclusaoProduto } from "@/modules/produtos/types";

export function ExcluirProdutoDialog({
  produtoId,
  produtoNome,
  redirectParaListaAoExcluir = false,
}: {
  produtoId: string;
  produtoNome: string;
  redirectParaListaAoExcluir?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resumo, setResumo] = useState<ResumoExclusaoProduto | null>(null);
  const primeiraRenderizacao = useRef(true);
  const router = useRouter();

  useEffect(() => {
    if (primeiraRenderizacao.current || !open) {
      primeiraRenderizacao.current = false;
      return;
    }
    setLoading(true);
    getResumoExclusaoProduto(produtoId)
      .then(setResumo)
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : "Não foi possível verificar o produto."),
      )
      .finally(() => setLoading(false));
  }, [open, produtoId]);

  async function handleConfirm() {
    setSubmitting(true);
    try {
      await excluirProduto(produtoId);
      toast.success("Produto excluído.");
      setOpen(false);
      if (redirectParaListaAoExcluir) {
        router.push("/produtos");
      } else {
        router.refresh();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível excluir.");
    } finally {
      setSubmitting(false);
    }
  }

  const temVinculos = (resumo?.vendas ?? 0) > 0 || (resumo?.compras ?? 0) > 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Excluir"
        title="Excluir"
        onClick={() => setOpen(true)}
      >
        <Trash2 className="size-4" />
      </Button>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Excluir produto</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {loading ? (
            <p className="text-sm text-muted-foreground">Verificando vínculos...</p>
          ) : (
            <div className="space-y-2 text-sm">
              <p>
                Excluir <span className="font-medium text-foreground">{produtoNome}</span> definitivamente?
              </p>
              {resumo && (
                <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                  {resumo.vendas > 0 && (
                    <li>
                      Vinculado a <span className="font-medium text-foreground">{resumo.vendas}</span>{" "}
                      venda(s) já registrada(s).
                    </li>
                  )}
                  {resumo.compras > 0 && (
                    <li>
                      Vinculado a <span className="font-medium text-foreground">{resumo.compras}</span>{" "}
                      compra(s) já registrada(s).
                    </li>
                  )}
                  {resumo.estoque > 0 && (
                    <li>
                      Estoque atual de <span className="font-medium text-foreground">{resumo.estoque}</span>{" "}
                      unidade(s) será removido.
                    </li>
                  )}
                </ul>
              )}
              {temVinculos && (
                <p className="text-xs text-muted-foreground">
                  O valor já lançado no financeiro dessas vendas/compras não é alterado — só o produto e
                  seu estoque são removidos.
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

"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Eye } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getDetalhesCompra } from "@/server/actions/compras/compras";
import type { DetalhesCompra, CompraStatus } from "@/modules/compras/types";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("pt-BR");
}

function formatDataHora(value: string) {
  return new Date(value).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

const statusLabel: Record<CompraStatus, string> = {
  rascunho: "À receber",
  recebida: "Recebida",
  cancelada: "Cancelada",
};

const statusVariant: Record<CompraStatus, "outline" | "secondary" | "destructive"> = {
  rascunho: "outline",
  recebida: "secondary",
  cancelada: "destructive",
};

function Conteudo({ compraId }: { compraId: string }) {
  const [detalhes, setDetalhes] = useState<DetalhesCompra | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDetalhesCompra(compraId)
      .then((data) => setDetalhes(data as unknown as DetalhesCompra))
      .catch((error) =>
        toast.error(error instanceof Error ? error.message : "Não foi possível carregar."),
      )
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) {
    return <p className="py-8 text-center text-sm text-muted-foreground">Carregando...</p>;
  }
  if (!detalhes) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Não foi possível carregar os detalhes dessa compra.
      </p>
    );
  }

  const totalItens = detalhes.itens_compra.reduce((sum, i) => sum + i.subtotal, 0);
  const total = totalItens + detalhes.valor_frete;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-medium text-foreground">{detalhes.fornecedores?.nome ?? "—"}</p>
          {detalhes.fornecedores?.cnpj_cpf && (
            <p className="text-xs text-muted-foreground">{detalhes.fornecedores.cnpj_cpf}</p>
          )}
        </div>
        <Badge variant={statusVariant[detalhes.status]}>{statusLabel[detalhes.status]}</Badge>
      </div>

      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-xs text-muted-foreground">Lançada em</p>
          <p className="text-foreground">{formatDataHora(detalhes.created_at)}</p>
        </div>
        {detalhes.recebida_em && (
          <div>
            <p className="text-xs text-muted-foreground">Recebida em</p>
            <p className="text-foreground">{formatDataHora(detalhes.recebida_em)}</p>
          </div>
        )}
        <div>
          <p className="text-xs text-muted-foreground">Pagamento</p>
          <p className="text-foreground">
            {detalhes.forma_pagamento === "a_vista"
              ? "À vista"
              : `A prazo${detalhes.parcelas > 1 ? ` (${detalhes.parcelas}x)` : ""}`}
            {detalhes.vencimento_pagamento && ` — vence ${formatDate(detalhes.vencimento_pagamento)}`}
          </p>
        </div>
      </div>

      {detalhes.observacao && (
        <div>
          <p className="text-xs text-muted-foreground">Observação</p>
          <p className="text-sm text-foreground">{detalhes.observacao}</p>
        </div>
      )}

      <div className="divide-y divide-border rounded-lg border border-border">
        {detalhes.itens_compra.map((item, i) => (
          <div key={i} className="flex items-center justify-between gap-3 p-2.5 text-sm">
            <div>
              <p className="text-foreground">
                {item.produto_variantes?.produtos?.nome ?? "—"} — {item.produto_variantes?.nome ?? "—"}
              </p>
              <p className="text-xs text-muted-foreground">
                {item.produto_variantes?.codigo_interno} · {item.quantidade} ×{" "}
                {formatCurrency(item.custo_unitario)}
              </p>
            </div>
            <span className="font-medium text-foreground">{formatCurrency(item.subtotal)}</span>
          </div>
        ))}
      </div>

      <div className="space-y-1 border-t border-border pt-3 text-sm">
        <div className="flex items-center justify-between text-muted-foreground">
          <span>Produtos</span>
          <span>{formatCurrency(totalItens)}</span>
        </div>
        {detalhes.valor_frete > 0 && (
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Frete</span>
            <span>{formatCurrency(detalhes.valor_frete)}</span>
          </div>
        )}
        <div className="flex items-center justify-between font-medium text-foreground">
          <span>Total</span>
          <span>{formatCurrency(total)}</span>
        </div>
      </div>
    </div>
  );
}

export function DetalhesCompraDialog({ compraId }: { compraId: string }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="ghost" size="icon-sm" aria-label="Ver detalhes da compra">
            <Eye className="size-3.5" />
          </Button>
        }
      />
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Detalhes da compra</DialogTitle>
        </DialogHeader>
        {open && <Conteudo compraId={compraId} />}
      </DialogContent>
    </Dialog>
  );
}

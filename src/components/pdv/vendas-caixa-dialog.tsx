"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, History, Receipt } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getVendasCaixa, cancelarVenda, autorizarCancelamentoPorSenha } from "@/server/actions/pdv/vendas";
import { listarAutorizadores } from "@/server/actions/pdv/autorizacao-desconto";
import type { VendaCaixa } from "@/modules/pdv/types";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

function temFormaPagamento(venda: VendaCaixa, dinheiro: boolean) {
  return venda.venda_pagamentos.some((p) =>
    dinheiro ? p.formas_pagamento?.nome === "Dinheiro" : p.formas_pagamento?.nome !== "Dinheiro",
  );
}

function CancelarVendaInline({
  podeCancelarDireto,
  onConfirm,
  onCancelar,
}: {
  podeCancelarDireto: boolean;
  onConfirm: (motivo: string, autorizacao: { codigo?: string; autorizacaoId?: string }) => Promise<void>;
  onCancelar: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [modo, setModo] = useState<"codigo" | "senha">("codigo");
  const [codigo, setCodigo] = useState("");
  const [autorizadores, setAutorizadores] = useState<
    { id: string; full_name: string | null; email: string }[]
  >([]);
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (podeCancelarDireto || modo !== "senha" || autorizadores.length > 0) return;
    listarAutorizadores()
      .then((data) => {
        setAutorizadores(data);
        setUserId((prev) => prev || data[0]?.id || "");
      })
      .catch(() => toast.error("Não foi possível carregar quem pode autorizar."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo]);

  async function handleConfirmar() {
    if (motivo.trim().length < 3) {
      toast.error("Descreva o motivo.");
      return;
    }
    setSubmitting(true);
    try {
      if (podeCancelarDireto) {
        await onConfirm(motivo.trim(), {});
        return;
      }
      if (modo === "codigo") {
        if (codigo.trim().length !== 4) {
          toast.error("Informe o código de liberação de 4 dígitos.");
          return;
        }
        await onConfirm(motivo.trim(), { codigo: codigo.trim() });
      } else {
        if (!userId || !password) {
          toast.error("Selecione quem vai autorizar e informe a senha.");
          return;
        }
        const autorizacaoId = await autorizarCancelamentoPorSenha({ userId, password });
        await onConfirm(motivo.trim(), { autorizacaoId });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível cancelar.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mt-2 space-y-1.5">
      <Input
        autoFocus
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        placeholder="Motivo do cancelamento..."
        className="h-8 text-sm"
      />
      {!podeCancelarDireto && (
        <>
          <div className="flex gap-1">
            <Button
              type="button"
              size="xs"
              variant={modo === "codigo" ? "default" : "outline"}
              onClick={() => setModo("codigo")}
            >
              Código
            </Button>
            <Button
              type="button"
              size="xs"
              variant={modo === "senha" ? "default" : "outline"}
              onClick={() => setModo("senha")}
            >
              Senha
            </Button>
          </div>
          {modo === "codigo" ? (
            <Input
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="Código de liberação (peça a um admin/gerente)"
              inputMode="numeric"
              className="h-8 text-sm"
            />
          ) : (
            <>
              <Select value={userId} onValueChange={(v) => v && setUserId(v)}>
                <SelectTrigger className="h-8 w-full text-sm">
                  <SelectValue>
                    {() =>
                      autorizadores.find((a) => a.id === userId)?.full_name ??
                      (autorizadores.length === 0 ? "Nenhum admin/gerente disponível" : "Selecione")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {autorizadores.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.full_name ?? a.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Senha do admin/gerente"
                className="h-8 text-sm"
              />
            </>
          )}
        </>
      )}
      <div className="flex items-center gap-1.5">
        <Button type="button" size="sm" disabled={submitting} onClick={handleConfirmar}>
          {submitting ? "..." : "Confirmar"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancelar} disabled={submitting}>
          Voltar
        </Button>
      </div>
    </div>
  );
}

function VendasList({
  caixaId,
  podeCancelarDireto,
}: {
  caixaId: string;
  podeCancelarDireto: boolean;
}) {
  const router = useRouter();
  const [vendas, setVendas] = useState<VendaCaixa[] | null>(null);
  const [filtro, setFiltro] = useState<"todas" | "dinheiro" | "outras">("todas");
  const [cancelandoId, setCancelandoId] = useState<string | null>(null);

  const recarregar = () =>
    getVendasCaixa(caixaId).then((data) => setVendas(data as unknown as VendaCaixa[]));

  useEffect(() => {
    recarregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caixaId]);

  async function confirmarCancelarVenda(
    vendaId: string,
    motivo: string,
    autorizacao: { codigo?: string; autorizacaoId?: string },
  ) {
    try {
      await cancelarVenda(vendaId, {
        motivo,
        codigoAutorizacao: autorizacao.codigo,
        autorizacaoId: autorizacao.autorizacaoId,
      });
      toast.success("Venda cancelada.");
      setCancelandoId(null);
      recarregar();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível cancelar a venda.");
    }
  }

  if (vendas === null) {
    return <p className="py-6 text-center text-sm text-muted-foreground">Carregando...</p>;
  }

  if (vendas.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center text-muted-foreground">
        <Receipt className="size-6" />
        <p className="text-sm">Nenhuma venda registrada neste caixa ainda.</p>
      </div>
    );
  }

  const filtradas =
    filtro === "todas"
      ? vendas
      : vendas.filter((v) => temFormaPagamento(v, filtro === "dinheiro"));
  const concluidas = filtradas.filter((v) => v.status === "concluida");
  const total = concluidas.reduce((sum, v) => sum + v.total, 0);

  return (
    <div>
      <div className="mb-3 flex gap-1.5">
        <Button
          type="button"
          variant={filtro === "todas" ? "secondary" : "outline"}
          size="sm"
          onClick={() => setFiltro("todas")}
        >
          Todas
        </Button>
        <Button
          type="button"
          variant={filtro === "dinheiro" ? "secondary" : "outline"}
          size="sm"
          onClick={() => setFiltro("dinheiro")}
        >
          Dinheiro
        </Button>
        <Button
          type="button"
          variant={filtro === "outras" ? "secondary" : "outline"}
          size="sm"
          onClick={() => setFiltro("outras")}
        >
          Outras formas
        </Button>
      </div>
      <div className="mb-3 flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{concluidas.length} venda(s)</span>
        <span className="font-medium text-foreground">{formatCurrency(total)}</span>
      </div>
      <div className="max-h-80 divide-y divide-border overflow-y-auto">
        {filtradas.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            Nenhuma venda com essa forma de pagamento.
          </p>
        ) : (
          filtradas.map((venda) => {
            const formaPagamento =
              [
                ...new Set(venda.venda_pagamentos.map((p) => p.formas_pagamento?.nome ?? "—")),
              ].join(" + ") || "—";
            const podeCancelarEssa = venda.status === "concluida";
            const cancelando = cancelandoId === venda.id;
            return (
              <div key={venda.id} className="py-2 text-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-foreground">{formatTime(venda.created_at)}</span>
                    <span className="text-xs text-muted-foreground">
                      {venda.customers?.full_name ?? "Venda avulsa"}
                    </span>
                    {venda.status === "cancelada" && <Badge variant="outline">Cancelada</Badge>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{formaPagamento}</span>
                    <span
                      className={
                        venda.status === "cancelada"
                          ? "font-medium text-muted-foreground line-through"
                          : "font-medium text-foreground"
                      }
                    >
                      {formatCurrency(venda.total)}
                    </span>
                    {podeCancelarEssa && !cancelando && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Cancelar venda"
                        onClick={() => setCancelandoId(venda.id)}
                      >
                        <Ban className="size-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
                {cancelando && (
                  <CancelarVendaInline
                    podeCancelarDireto={podeCancelarDireto}
                    onConfirm={(motivo, autorizacao) =>
                      confirmarCancelarVenda(venda.id, motivo, autorizacao)
                    }
                    onCancelar={() => setCancelandoId(null)}
                  />
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function VendasCaixaDialog({
  caixaId,
  podeCancelarDireto,
}: {
  caixaId: string;
  podeCancelarDireto: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" className="gap-1.5">
            <History className="size-3.5" />
            Vendas do caixa
          </Button>
        }
      />
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Vendas deste caixa</DialogTitle>
        </DialogHeader>
        {open && <VendasList caixaId={caixaId} podeCancelarDireto={podeCancelarDireto} />}
      </DialogContent>
    </Dialog>
  );
}

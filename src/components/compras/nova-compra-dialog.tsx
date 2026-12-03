"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Search, Trash2, ShoppingBag, AlertTriangle, ArrowLeft } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CurrencyInput } from "@/components/ui/currency-input";
import { IntegerInput } from "@/components/ui/integer-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { criarCompra } from "@/server/actions/compras/compras";
import type { ProdutoCompra, ContaCompra } from "@/modules/compras/types";
import type { Fornecedor } from "@/modules/fornecedores/types";

type Item = {
  produto: ProdutoCompra;
  quantidade: number;
  custo_unitario: number;
  precoVendaDefinido?: number;
};

type Reajuste = { usarSugestao: boolean; precoSugerido: number };

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function NovaCompraForm({
  fornecedores,
  produtos,
  contas,
  margemPadrao,
  onSuccess,
}: {
  fornecedores: Fornecedor[];
  produtos: ProdutoCompra[];
  contas: ContaCompra[];
  margemPadrao: number;
  onSuccess: () => void;
}) {
  const router = useRouter();
  const [fornecedorId, setFornecedorId] = useState(fornecedores[0]?.id ?? "");
  const [observacao, setObservacao] = useState("");
  const [formaPagamento, setFormaPagamento] = useState<"a_vista" | "a_prazo">("a_vista");
  const [vencimentoPagamento, setVencimentoPagamento] = useState("");
  const [parcelas, setParcelas] = useState(1);
  const [valorFrete, setValorFrete] = useState(0);
  const [contaFinanceiraId, setContaFinanceiraId] = useState(contas[0]?.id ?? "");
  const [items, setItems] = useState<Item[]>([]);
  const [term, setTerm] = useState("");
  const [filtroItens, setFiltroItens] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // Sem Dialog aninhado: a tela de reajuste de preço troca o conteúdo do
  // mesmo diálogo em vez de abrir outro por cima.
  const [subView, setSubView] = useState<"form" | "reajuste">("form");
  const [reajustes, setReajustes] = useState<Record<string, Reajuste>>({});

  const matches = useMemo(() => {
    const t = term.trim().toLowerCase();
    if (!t) return [];
    return produtos
      .filter(
        (p) =>
          p.nome.toLowerCase().includes(t) ||
          p.produto_nome.toLowerCase().includes(t) ||
          p.codigo_interno.toLowerCase().includes(t),
      )
      .slice(0, 6);
  }, [produtos, term]);

  function addProduto(produto: ProdutoCompra) {
    setItems((prev) => {
      if (prev.some((i) => i.produto.id === produto.id)) return prev;
      return [...prev, { produto, quantidade: 1, custo_unitario: produto.custo }];
    });
    setTerm("");
  }

  function updateItem(produtoId: string, patch: Partial<Item>) {
    setItems((prev) =>
      prev.map((i) => (i.produto.id === produtoId ? { ...i, ...patch } : i)),
    );
  }

  function removeItem(produtoId: string) {
    setItems((prev) => prev.filter((i) => i.produto.id !== produtoId));
  }

  const totalItens = items.reduce((sum, i) => sum + i.quantidade * i.custo_unitario, 0);
  const total = totalItens + valorFrete;

  const termoItens = filtroItens.trim().toLowerCase();
  const itemsExibidos = termoItens
    ? items.filter((i) =>
        `${i.produto.produto_nome} ${i.produto.nome} ${i.produto.codigo_interno}`
          .toLowerCase()
          .includes(termoItens),
      )
    : items;

  // Só conta como "alteração" quando o produto já tinha custo > 0 — produto
  // novo (primeira compra) segue a regra padrão de margem, sem alerta.
  const itensAlterados = items.filter(
    (i) => i.produto.custo > 0 && i.custo_unitario !== i.produto.custo,
  );

  function abrirReajuste() {
    setReajustes((prev) => {
      const next = { ...prev };
      for (const item of itensAlterados) {
        if (next[item.produto.id]) continue;
        next[item.produto.id] = {
          usarSugestao: true,
          precoSugerido: Math.round(item.custo_unitario * (1 + margemPadrao / 100) * 100) / 100,
        };
      }
      return next;
    });
    setSubView("reajuste");
  }

  function aplicarReajustes() {
    setItems((prev) =>
      prev.map((item) => {
        const decisao = reajustes[item.produto.id];
        if (!decisao) return item;
        return {
          ...item,
          precoVendaDefinido: decisao.usarSugestao ? decisao.precoSugerido : item.produto.preco_venda,
        };
      }),
    );
    setSubView("form");
  }

  async function handleSubmit() {
    if (!fornecedorId) {
      toast.error("Selecione um fornecedor.");
      return;
    }
    if (items.length === 0) {
      toast.error("Adicione ao menos um item.");
      return;
    }
    if (formaPagamento === "a_prazo" && !vencimentoPagamento) {
      toast.error("Informe o vencimento da compra a prazo.");
      return;
    }
    if (formaPagamento === "a_vista" && !contaFinanceiraId) {
      toast.error("Selecione a conta financeira usada no pagamento.");
      return;
    }

    setSubmitting(true);
    try {
      await criarCompra({
        fornecedor_id: fornecedorId,
        observacao,
        formaPagamento,
        vencimentoPagamento,
        parcelas,
        valorFrete,
        contaFinanceiraId,
        itens: items.map((i) => ({
          variante_id: i.produto.id,
          quantidade: i.quantidade,
          custo_unitario: i.custo_unitario,
          preco_venda_definido: i.precoVendaDefinido,
        })),
      });
      toast.success("Compra registrada como rascunho.");
      onSuccess();
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar a compra.");
    } finally {
      setSubmitting(false);
    }
  }

  if (subView === "reajuste") {
    return (
      <div className="space-y-4">
        <Button type="button" variant="ghost" size="sm" className="-ml-2 gap-1.5" onClick={() => setSubView("form")}>
          <ArrowLeft className="size-3.5" />
          Voltar
        </Button>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setReajustes((prev) => {
                const next = { ...prev };
                for (const item of itensAlterados) {
                  next[item.produto.id] = { ...next[item.produto.id], usarSugestao: true };
                }
                return next;
              })
            }
          >
            Usar sugestão para todos
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setReajustes((prev) => {
                const next = { ...prev };
                for (const item of itensAlterados) {
                  next[item.produto.id] = { ...next[item.produto.id], usarSugestao: false };
                }
                return next;
              })
            }
          >
            Manter preço atual para todos
          </Button>
        </div>
        <div className="divide-y divide-border rounded-lg border border-border">
          {itensAlterados.map((item) => {
            const decisao = reajustes[item.produto.id];
            if (!decisao) return null;
            return (
              <div key={item.produto.id} className="space-y-2 p-3">
                <p className="text-sm font-medium text-foreground">{item.produto.nome}</p>
                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                  <span>
                    Custo: {formatCurrency(item.produto.custo)} → {formatCurrency(item.custo_unitario)}
                  </span>
                  <span>Preço atual: {formatCurrency(item.produto.preco_venda)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={decisao.usarSugestao ? "default" : "outline"}
                      onClick={() =>
                        setReajustes((prev) => ({
                          ...prev,
                          [item.produto.id]: { ...decisao, usarSugestao: true },
                        }))
                      }
                    >
                      Usar sugestão
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={!decisao.usarSugestao ? "default" : "outline"}
                      onClick={() =>
                        setReajustes((prev) => ({
                          ...prev,
                          [item.produto.id]: { ...decisao, usarSugestao: false },
                        }))
                      }
                    >
                      Manter preço atual
                    </Button>
                  </div>
                  {decisao.usarSugestao && (
                    <div className="w-28">
                      <CurrencyInput
                        value={decisao.precoSugerido}
                        onChange={(v) =>
                          setReajustes((prev) => ({
                            ...prev,
                            [item.produto.id]: { ...decisao, precoSugerido: v },
                          }))
                        }
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <Button onClick={aplicarReajustes} className="w-full">
          Aplicar
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>Fornecedor</Label>
        <Select value={fornecedorId} onValueChange={(v) => v && setFornecedorId(v)}>
          <SelectTrigger className="w-full">
            <SelectValue>
              {() => fornecedores.find((f) => f.id === fornecedorId)?.nome ?? "Selecione"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {fornecedores.map((f) => (
              <SelectItem key={f.id} value={f.id}>
                {f.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="relative space-y-1.5">
        <Label>Adicionar produto</Label>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Buscar produto por nome ou código"
            className="pl-8"
          />
        </div>
        {matches.length > 0 && (
          <div className="absolute z-10 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-md">
            {matches.map((produto) => (
              <button
                key={produto.id}
                type="button"
                onClick={() => addProduto(produto)}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <span>
                  {produto.produto_nome} — {produto.nome}
                </span>
                <span className="text-xs text-muted-foreground">
                  custo atual {formatCurrency(produto.custo)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {items.length > 1 && (
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filtroItens}
            onChange={(e) => setFiltroItens(e.target.value)}
            placeholder="Filtrar itens já adicionados"
            className="pl-8"
          />
        </div>
      )}

      {items.length > 0 && (
        <div className="divide-y divide-border rounded-lg border border-border">
          {itemsExibidos.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              Nenhum item adicionado bate com o filtro.
            </p>
          ) : (
            itemsExibidos.map((item) => (
            <div key={item.produto.id} className="flex items-center gap-2 p-2.5">
              <span className="flex-1 truncate text-sm text-foreground">{item.produto.nome}</span>
              <IntegerInput
                min={1}
                value={item.quantidade}
                onChange={(v) => updateItem(item.produto.id, { quantidade: v || 1 })}
                className="w-16"
              />
              <div className="w-28">
                <CurrencyInput
                  value={item.custo_unitario}
                  onChange={(v) => updateItem(item.produto.id, { custo_unitario: v })}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Remover item"
                onClick={() => removeItem(item.produto.id)}
              >
                <Trash2 className="size-3.5 text-destructive" />
              </Button>
            </div>
            ))
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <Label>Forma de pagamento</Label>
        <div className="flex gap-1">
          <Button
            type="button"
            size="sm"
            variant={formaPagamento === "a_vista" ? "default" : "outline"}
            onClick={() => setFormaPagamento("a_vista")}
          >
            À vista
          </Button>
          <Button
            type="button"
            size="sm"
            variant={formaPagamento === "a_prazo" ? "default" : "outline"}
            onClick={() => setFormaPagamento("a_prazo")}
          >
            A prazo
          </Button>
        </div>
      </div>

      {formaPagamento === "a_vista" ? (
        <div className="space-y-1.5">
          <Label>Conta financeira (pagamento)</Label>
          <Select value={contaFinanceiraId} onValueChange={(v) => v && setContaFinanceiraId(v)}>
            <SelectTrigger className="w-full">
              <SelectValue>
                {() => contas.find((c) => c.id === contaFinanceiraId)?.nome ?? "Selecione"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {contas.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            O pagamento é lançado no financeiro agora, debitando essa conta.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>1º vencimento</Label>
            <Input
              type="date"
              value={vencimentoPagamento}
              onChange={(e) => setVencimentoPagamento(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Parcelas</Label>
            <IntegerInput
              min={1}
              max={10}
              value={parcelas}
              onChange={(v) => setParcelas(Math.min(Math.max(v || 1, 1), 10))}
            />
          </div>
          <p className="col-span-2 -mt-2 text-xs text-muted-foreground">
            {parcelas > 1
              ? `Gera ${parcelas} contas a pagar mensais a partir do 1º vencimento, já ao criar a compra.`
              : "Gera uma conta a pagar pendente automaticamente ao criar a compra."}
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label>Frete (opcional)</Label>
          <CurrencyInput value={valorFrete} onChange={setValorFrete} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Observação (opcional)</Label>
        <Input value={observacao} onChange={(e) => setObservacao(e.target.value)} />
      </div>

      {itensAlterados.length > 0 && (
        <button
          type="button"
          onClick={abrirReajuste}
          className="flex w-full items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-left text-xs text-amber-700 hover:bg-amber-500/15 dark:text-amber-400"
        >
          <AlertTriangle className="size-3.5 shrink-0" />
          {itensAlterados.length} produto{itensAlterados.length > 1 ? "s" : ""} com custo alterado —{" "}
          <span className="underline">ver produtos com alteração</span>
        </button>
      )}

      <div className="space-y-1 border-t border-border pt-3 text-sm">
        <div className="flex items-center justify-between text-muted-foreground">
          <span>Produtos</span>
          <span>{formatCurrency(totalItens)}</span>
        </div>
        {valorFrete > 0 && (
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Frete</span>
            <span>{formatCurrency(valorFrete)}</span>
          </div>
        )}
        <div className="flex items-center justify-between font-medium text-foreground">
          <span>Total</span>
          <span>{formatCurrency(total)}</span>
        </div>
      </div>

      <Button onClick={handleSubmit} disabled={submitting} className="w-full">
        {submitting ? "Salvando..." : "Salvar compra (rascunho)"}
      </Button>
    </div>
  );
}

export function NovaCompraDialog({
  fornecedores,
  produtos,
  contas,
  margemPadrao,
}: {
  fornecedores: Fornecedor[];
  produtos: ProdutoCompra[];
  contas: ContaCompra[];
  margemPadrao: number;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button className="gap-1.5">
            <Plus className="size-4" />
            Nova compra
          </Button>
        }
      />
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShoppingBag className="size-4" />
            Nova compra
          </DialogTitle>
        </DialogHeader>
        {open && (
          <NovaCompraForm
            fornecedores={fornecedores}
            produtos={produtos}
            contas={contas}
            margemPadrao={margemPadrao}
            onSuccess={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

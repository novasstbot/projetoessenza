"use client";

import { useMemo, useState } from "react";
import { PackageSearch, Wallet, Search } from "lucide-react";
import { DateRangeFilter, type DateRange } from "@/components/ui/date-range-filter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EstoqueSituacao } from "@/components/estoque/estoque-situacao";
import { movimentacaoOrigemLabels } from "@/modules/estoque/types";
import type {
  MovimentacaoEstoquePeriodo,
  MovimentacaoOrigem,
  ProdutoEstoqueDetalhado,
} from "@/modules/estoque/types";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function dentroDoRange(dataIso: string, range: DateRange) {
  if (!range) return true;
  const data = dataIso.slice(0, 10);
  return data >= range.from && data <= range.to;
}

type Relatorio = "situacao" | "movimentacoes" | "margem";
const TODAS_ORIGENS = "todas";

export function RelatorioProdutosEstoque({
  produtos,
  movimentos,
}: {
  produtos: ProdutoEstoqueDetalhado[];
  movimentos: MovimentacaoEstoquePeriodo[];
}) {
  const [relatorio, setRelatorio] = useState<Relatorio>("situacao");

  const valorTotalEstoqueCusto = useMemo(
    () => produtos.reduce((sum, p) => sum + p.custo * p.quantidade_atual, 0),
    [produtos],
  );
  const valorTotalEstoqueVenda = useMemo(
    () => produtos.reduce((sum, p) => sum + p.preco_venda * p.quantidade_atual, 0),
    [produtos],
  );

  // --- Margem ---
  const [margemOrdem, setMargemOrdem] = useState<"melhores" | "piores">("melhores");
  const [margemBusca, setMargemBusca] = useState("");
  const produtosComMargem = useMemo(
    () =>
      produtos.map((p) => ({
        ...p,
        margem: p.preco_venda > 0 ? ((p.preco_venda - p.custo) / p.preco_venda) * 100 : null,
      })),
    [produtos],
  );
  const margemFiltrados = useMemo(() => {
    const termo = margemBusca.trim().toLowerCase();
    const comMargem = produtosComMargem.filter(
      (p): p is typeof p & { margem: number } => p.margem !== null,
    );
    const filtrados = termo
      ? comMargem.filter((p) =>
          `${p.produto_nome} ${p.nome} ${p.codigo_interno}`.toLowerCase().includes(termo),
        )
      : comMargem;
    return [...filtrados].sort((a, b) =>
      margemOrdem === "melhores" ? b.margem - a.margem : a.margem - b.margem,
    );
  }, [produtosComMargem, margemBusca, margemOrdem]);

  // --- Movimentações ---
  const [rangeMov, setRangeMov] = useState<DateRange>(null);
  const [tipoFiltro, setTipoFiltro] = useState<"todos" | "entrada" | "saida">("todos");
  const [origemFiltro, setOrigemFiltro] = useState<MovimentacaoOrigem | "todas">(TODAS_ORIGENS);
  const movimentosFiltrados = useMemo(
    () =>
      movimentos.filter(
        (m) =>
          dentroDoRange(m.created_at, rangeMov) &&
          (tipoFiltro === "todos" || m.tipo === tipoFiltro) &&
          (origemFiltro === TODAS_ORIGENS || m.origem === origemFiltro),
      ),
    [movimentos, rangeMov, tipoFiltro, origemFiltro],
  );

  return (
    <div className="space-y-4">
      <div className="flex gap-1.5">
        <Button
          type="button"
          variant={relatorio === "situacao" ? "secondary" : "outline"}
          size="sm"
          onClick={() => setRelatorio("situacao")}
        >
          Situação do estoque
        </Button>
        <Button
          type="button"
          variant={relatorio === "movimentacoes" ? "secondary" : "outline"}
          size="sm"
          onClick={() => setRelatorio("movimentacoes")}
        >
          Movimentações
        </Button>
        <Button
          type="button"
          variant={relatorio === "margem" ? "secondary" : "outline"}
          size="sm"
          onClick={() => setRelatorio("margem")}
        >
          Margem
        </Button>
      </div>

      {relatorio === "situacao" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:max-w-xl">
            <Card>
              <CardContent className="flex items-center gap-3 py-4">
                <PackageSearch className="size-5 shrink-0 text-gold" />
                <div>
                  <p className="text-xs text-muted-foreground">Valor total do estoque (custo)</p>
                  <p className="text-xl font-semibold text-foreground">
                    {formatCurrency(valorTotalEstoqueCusto)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Custo de aquisição × quantidade atual
                  </p>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="flex items-center gap-3 py-4">
                <Wallet className="size-5 shrink-0 text-gold" />
                <div>
                  <p className="text-xs text-muted-foreground">Valor total do estoque (venda)</p>
                  <p className="text-xl font-semibold text-foreground">
                    {formatCurrency(valorTotalEstoqueVenda)}
                  </p>
                  <p className="text-xs text-muted-foreground">Preço de venda × quantidade atual</p>
                </div>
              </CardContent>
            </Card>
          </div>
          <EstoqueSituacao produtos={produtos} />
        </div>
      )}

      {relatorio === "movimentacoes" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <DateRangeFilter onChange={setRangeMov} />
            <div className="flex gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={tipoFiltro === "todos" ? "secondary" : "outline"}
                onClick={() => setTipoFiltro("todos")}
              >
                Todas
              </Button>
              <Button
                type="button"
                size="sm"
                variant={tipoFiltro === "entrada" ? "secondary" : "outline"}
                onClick={() => setTipoFiltro("entrada")}
              >
                Entradas
              </Button>
              <Button
                type="button"
                size="sm"
                variant={tipoFiltro === "saida" ? "secondary" : "outline"}
                onClick={() => setTipoFiltro("saida")}
              >
                Saídas
              </Button>
            </div>
            <Select
              value={origemFiltro}
              onValueChange={(v) => v && setOrigemFiltro(v as MovimentacaoOrigem | "todas")}
            >
              <SelectTrigger className="w-48">
                <SelectValue>
                  {() =>
                    origemFiltro === TODAS_ORIGENS
                      ? "Todas as origens"
                      : movimentacaoOrigemLabels[origemFiltro]
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODAS_ORIGENS}>Todas as origens</SelectItem>
                {Object.entries(movimentacaoOrigemLabels).map(([valor, label]) => (
                  <SelectItem key={valor} value={valor}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-max text-sm">
              <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Data</th>
                  <th className="px-4 py-2.5 font-medium">Produto</th>
                  <th className="px-4 py-2.5 font-medium">Origem</th>
                  <th className="px-4 py-2.5 font-medium">Motivo</th>
                  <th className="px-4 py-2.5 font-medium text-right">Quantidade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {movimentosFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                      Nenhuma movimentação encontrada.
                    </td>
                  </tr>
                ) : (
                  movimentosFiltrados.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {formatDateTime(m.created_at)}
                      </td>
                      <td className="px-4 py-2.5 text-foreground">
                        {m.produto_variantes?.nome ?? "—"}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {movimentacaoOrigemLabels[m.origem]}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">{m.motivo}</td>
                      <td className="px-4 py-2.5 text-right font-medium text-foreground">
                        {m.tipo === "entrada" ? "+" : "-"}
                        {m.quantidade}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {relatorio === "margem" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={margemBusca}
                onChange={(e) => setMargemBusca(e.target.value)}
                placeholder="Pesquisar produto ou código"
                className="pl-8"
              />
            </div>
            <div className="flex gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={margemOrdem === "melhores" ? "secondary" : "outline"}
                onClick={() => setMargemOrdem("melhores")}
              >
                Melhores margens
              </Button>
              <Button
                type="button"
                size="sm"
                variant={margemOrdem === "piores" ? "secondary" : "outline"}
                onClick={() => setMargemOrdem("piores")}
              >
                Piores margens
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-max text-sm">
              <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Produto</th>
                  <th className="px-4 py-2.5 font-medium text-right">Custo</th>
                  <th className="px-4 py-2.5 font-medium text-right">Valor de venda</th>
                  <th className="px-4 py-2.5 font-medium text-right">Margem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {margemFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">
                      Nenhum produto encontrado.
                    </td>
                  </tr>
                ) : (
                  margemFiltrados.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5 font-medium text-foreground">
                        {p.produto_nome !== p.nome ? `${p.produto_nome} — ${p.nome}` : p.nome}
                        <span className="block text-xs font-normal text-muted-foreground">
                          {p.codigo_interno}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">
                        {formatCurrency(p.custo)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">
                        {formatCurrency(p.preco_venda)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-medium ${
                          p.margem < 0 ? "text-destructive" : "text-foreground"
                        }`}
                      >
                        {p.margem.toFixed(1)}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

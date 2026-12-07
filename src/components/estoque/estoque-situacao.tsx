"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, PackageX, CalendarClock, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DateRangeFilter, type DateRange } from "@/components/ui/date-range-filter";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SortableTh, toggleSort, type SortState } from "@/components/ui/sortable-th";
import { ImagemLightbox } from "@/components/produtos/imagem-lightbox";
import { cn } from "@/lib/utils";
import { DIAS_PROXIMO_DA_VALIDADE, type ProdutoComEstoque } from "@/modules/estoque/types";

type Filtro = "todos" | "abaixo_minimo" | "sem_movimentacao" | "proximo_validade";
type SortKey = "produto" | "atual" | "minimo" | "validade";

function formatDate(value: string) {
  return new Date(value + "T00:00:00").toLocaleDateString("pt-BR");
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function LoteIndicador({ lotes }: { lotes: ProdutoComEstoque["lotes"] }) {
  if (lotes.length === 0) return null;

  return (
    <Popover>
      <PopoverTrigger className="rounded border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted">
        {lotes.length === 1 ? `Lote ${lotes[0].numero}` : `${lotes.length} lotes`}
      </PopoverTrigger>
      <PopoverContent className="w-64" align="start">
        <p className="mb-2 text-xs font-medium text-foreground">Lotes em estoque</p>
        <div className="space-y-1.5 text-sm">
          {lotes.map((l) => (
            <div key={l.numero} className="flex items-center justify-between gap-2">
              <span className="text-foreground">Lote {l.numero}</span>
              <span className="text-xs text-muted-foreground">
                {l.quantidade_restante} un · custo {formatCurrency(l.custo_unitario)}
              </span>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function EstoqueSituacao({ produtos }: { produtos: ProdutoComEstoque[] }) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [busca, setBusca] = useState("");
  const [validadeRange, setValidadeRange] = useState<DateRange>(null);
  const [sort, setSort] = useState<SortState<SortKey>>(null);

  const hoje = new Date().toISOString().slice(0, 10);
  const limiteValidade = new Date();
  limiteValidade.setDate(limiteValidade.getDate() + DIAS_PROXIMO_DA_VALIDADE);
  const limiteValidadeStr = limiteValidade.toISOString().slice(0, 10);

  const classificados = useMemo(
    () =>
      produtos.map((p) => ({
        ...p,
        abaixoMinimo: p.tem_movimentacao && p.quantidade_atual < p.estoque_minimo,
        proximoValidade: !!p.validade && p.validade <= limiteValidadeStr,
        vencido: !!p.validade && p.validade < hoje,
      })),
    [produtos, hoje, limiteValidadeStr],
  );

  const abaixoMinimo = classificados.filter((p) => p.abaixoMinimo);
  const semMovimentacao = classificados.filter((p) => !p.tem_movimentacao);
  const proximoValidade = classificados.filter((p) => p.proximoValidade);

  const filtradosPorCard =
    filtro === "abaixo_minimo"
      ? abaixoMinimo
      : filtro === "sem_movimentacao"
        ? semMovimentacao
        : filtro === "proximo_validade"
          ? proximoValidade
          : classificados;

  const termoBusca = busca.trim().toLowerCase();
  const filtrados = filtradosPorCard.filter((p) => {
    if (termoBusca) {
      const alvo = `${p.produto_nome} ${p.nome} ${p.codigo_interno}`.toLowerCase();
      if (!alvo.includes(termoBusca)) return false;
    }
    if (validadeRange) {
      if (!p.validade || p.validade < validadeRange.from || p.validade > validadeRange.to) {
        return false;
      }
    }
    return true;
  });

  const ordenados = useMemo(() => {
    if (!sort) return filtrados;
    const fator = sort.dir === "asc" ? 1 : -1;
    return [...filtrados].sort((a, b) => {
      switch (sort.key) {
        case "produto":
          return a.nome.localeCompare(b.nome) * fator;
        case "atual":
          return (a.quantidade_atual - b.quantidade_atual) * fator;
        case "minimo":
          return (a.estoque_minimo - b.estoque_minimo) * fator;
        case "validade":
          return ((a.validade ?? "") < (b.validade ?? "") ? -1 : (a.validade ?? "") > (b.validade ?? "") ? 1 : 0) * fator;
      }
    });
  }, [filtrados, sort]);

  function toggle(f: Filtro) {
    setFiltro((prev) => (prev === f ? "todos" : f));
  }

  return (
    <div>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button type="button" onClick={() => toggle("abaixo_minimo")} className="text-left">
          <Card
            className={cn(
              "transition-colors hover:border-gold/60",
              filtro === "abaixo_minimo" && "border-gold ring-1 ring-gold/40",
            )}
          >
            <CardContent className="flex items-center gap-3 py-4">
              <AlertTriangle className="size-5 shrink-0 text-gold" />
              <div>
                <p className="text-xl font-semibold text-foreground">{abaixoMinimo.length}</p>
                <p className="text-xs text-muted-foreground">Abaixo do estoque mínimo</p>
              </div>
            </CardContent>
          </Card>
        </button>

        <button type="button" onClick={() => toggle("sem_movimentacao")} className="text-left">
          <Card
            className={cn(
              "transition-colors hover:border-gold/60",
              filtro === "sem_movimentacao" && "border-gold ring-1 ring-gold/40",
            )}
          >
            <CardContent className="flex items-center gap-3 py-4">
              <PackageX className="size-5 shrink-0 text-gold" />
              <div>
                <p className="text-xl font-semibold text-foreground">{semMovimentacao.length}</p>
                <p className="text-xs text-muted-foreground">Sem movimentação</p>
              </div>
            </CardContent>
          </Card>
        </button>

        <button type="button" onClick={() => toggle("proximo_validade")} className="text-left">
          <Card
            className={cn(
              "transition-colors hover:border-gold/60",
              filtro === "proximo_validade" && "border-gold ring-1 ring-gold/40",
            )}
          >
            <CardContent className="flex items-center gap-3 py-4">
              <CalendarClock className="size-5 shrink-0 text-gold" />
              <div>
                <p className="text-xl font-semibold text-foreground">{proximoValidade.length}</p>
                <p className="text-xs text-muted-foreground">
                  Próximo da validade ({DIAS_PROXIMO_DA_VALIDADE} dias)
                </p>
              </div>
            </CardContent>
          </Card>
        </button>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3">
          <div className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">
              Situação do estoque
              {filtro !== "todos" && (
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  (filtrado — clique no card de novo para limpar)
                </span>
              )}
            </CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Pesquisar produto ou código"
                className="pl-8"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Validade</span>
              <DateRangeFilter onChange={setValidadeRange} />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="rounded-b-lg border-t border-border">
            <table className="w-full table-fixed text-sm">
              <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <SortableTh
                    label="Produto"
                    sortKey="produto"
                    sort={sort}
                    onSort={(key) => setSort((prev) => toggleSort(prev, key))}
                    className="w-[38%] px-4 py-2.5"
                  />
                  <SortableTh
                    label="Atual"
                    sortKey="atual"
                    sort={sort}
                    onSort={(key) => setSort((prev) => toggleSort(prev, key))}
                    className="w-[11%] px-4 py-2.5"
                  />
                  <SortableTh
                    label="Mínimo"
                    sortKey="minimo"
                    sort={sort}
                    onSort={(key) => setSort((prev) => toggleSort(prev, key))}
                    className="w-[11%] px-4 py-2.5"
                  />
                  <SortableTh
                    label="Validade"
                    sortKey="validade"
                    sort={sort}
                    onSort={(key) => setSort((prev) => toggleSort(prev, key))}
                    className="w-[14%] px-4 py-2.5"
                  />
                  <th className="w-[26%] px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ordenados.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                      Nenhum produto encontrado.
                    </td>
                  </tr>
                ) : (
                  ordenados.map((produto) => (
                    <tr key={produto.id}>
                      <td className="px-4 py-2.5 font-medium text-foreground">
                        <div className="flex items-center gap-2">
                          <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-muted">
                            {produto.imagem_thumb && (
                              <ImagemLightbox
                                thumbSrc={produto.imagem_thumb}
                                fullSrc={produto.imagem_medium ?? produto.imagem_thumb}
                                alt={produto.nome}
                                className="size-full object-contain"
                              />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate" title={produto.produto_nome !== produto.nome
                              ? `${produto.produto_nome} — ${produto.nome}`
                              : produto.nome}>
                              {produto.produto_nome !== produto.nome
                                ? `${produto.produto_nome} — ${produto.nome}`
                                : produto.nome}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {produto.codigo_interno}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-foreground">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{produto.quantidade_atual}</span>
                          <LoteIndicador lotes={produto.lotes} />
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {produto.estoque_minimo}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {produto.validade ? formatDate(produto.validade) : "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {!produto.tem_movimentacao && (
                            <Badge variant="outline" className="gap-1 text-muted-foreground">
                              <PackageX className="size-3" />
                              Sem movimentação
                            </Badge>
                          )}
                          {produto.abaixoMinimo && (
                            <Badge variant="destructive" className="gap-1">
                              <AlertTriangle className="size-3" />
                              Abaixo do mínimo
                            </Badge>
                          )}
                          {produto.vencido ? (
                            <Badge variant="destructive" className="gap-1">
                              <CalendarClock className="size-3" />
                              Vencido
                            </Badge>
                          ) : (
                            produto.proximoValidade && (
                              <Badge variant="outline" className="gap-1 border-gold/40 text-plum">
                                <CalendarClock className="size-3" />
                                Vence em breve
                              </Badge>
                            )
                          )}
                          {produto.tem_movimentacao &&
                            !produto.abaixoMinimo &&
                            !produto.proximoValidade && <Badge variant="secondary">OK</Badge>}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

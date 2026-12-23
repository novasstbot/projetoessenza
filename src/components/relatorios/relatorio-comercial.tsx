"use client";

import { useMemo, useState } from "react";
import { ArrowDownUp, LayoutGrid, List, Users, Search } from "lucide-react";
import { DateRangeFilter, type DateRange } from "@/components/ui/date-range-filter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Autocomplete } from "@/components/ui/autocomplete";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ProdutoEstoqueDetalhado } from "@/modules/estoque/types";
import type { VendaCaixa } from "@/modules/pdv/types";
import { computeRange } from "@/lib/date-range";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function dentroDoRange(dataIso: string, range: DateRange) {
  if (!range) return true;
  const data = dataIso.slice(0, 10);
  return data >= range.from && data <= range.to;
}

export type Relatorio = "vendidos" | "clientes" | "cliente-por-produto" | "produto-por-cliente" | "margem";

type Ranking = { chave: string; label: string; quantidade: number; valor: number; posicao: number };

function RankingTable({
  linhas,
  colunaPrincipal,
  vazio,
  imagemPorNome,
  margemPorNome,
}: {
  linhas: Ranking[];
  colunaPrincipal: string;
  vazio: string;
  imagemPorNome?: Map<string, string | null>;
  margemPorNome?: Map<string, number | null>;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-max text-sm">
        <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
          <tr>
            <th className="px-4 py-2.5 font-medium">{colunaPrincipal}</th>
            <th className="px-4 py-2.5 font-medium">Quantidade</th>
            <th className="px-4 py-2.5 font-medium">Valor</th>
            {margemPorNome && <th className="px-4 py-2.5 font-medium">Margem</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {linhas.length === 0 ? (
            <tr>
              <td colSpan={margemPorNome ? 4 : 3} className="px-4 py-10 text-center text-muted-foreground">
                {vazio}
              </td>
            </tr>
          ) : (
            linhas.map((linha) => {
              const imagem = imagemPorNome?.get(linha.label);
              const margem = margemPorNome?.get(linha.label);
              return (
                <tr key={linha.chave}>
                  <td className="px-4 py-2.5 font-medium text-foreground">
                    {imagemPorNome ? (
                      <div className="flex items-center gap-2">
                        <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-muted">
                          {imagem && <img src={imagem} alt="" className="size-full object-contain" />}
                        </div>
                        {linha.label}
                      </div>
                    ) : (
                      linha.label
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-foreground">{linha.quantidade}</td>
                  <td className="px-4 py-2.5 text-foreground">{formatCurrency(linha.valor)}</td>
                  {margemPorNome && (
                    <td
                      className={`px-4 py-2.5 font-medium ${
                        margem != null && margem < 0 ? "text-destructive" : "text-foreground"
                      }`}
                    >
                      {margem != null ? `${margem.toFixed(1)}%` : "—"}
                    </td>
                  )}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

function RankingCards({
  linhas,
  vazio,
  imagemPorNome,
}: {
  linhas: Ranking[];
  vazio: string;
  imagemPorNome: Map<string, string | null>;
}) {
  if (linhas.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">{vazio}</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {linhas.map((linha) => {
        const imagem = imagemPorNome.get(linha.label);
        const precoMedio = linha.quantidade > 0 ? linha.valor / linha.quantidade : 0;
        return (
          <Card key={linha.chave}>
            <CardContent className="space-y-3 p-4">
              <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
                {imagem && <img src={imagem} alt="" className="size-full object-contain" />}
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-foreground">{linha.label}</p>

                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                    {linha.quantidade} vendido{linha.quantidade === 1 ? "" : "s"}
                  </span>
                  <span className="text-xs text-muted-foreground">{linha.posicao}º lugar</span>
                </div>

                <div>
                  <p className="text-2xl font-bold text-foreground">{formatCurrency(linha.valor)}</p>
                  <p className="text-xs text-muted-foreground">Faturamento no período</p>
                </div>

                <hr className="border-border" />

                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Preço médio por venda</span>
                  <span className="font-semibold text-foreground">{formatCurrency(precoMedio)}</span>
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export function RelatorioComercial({
  vendas,
  produtos,
  custoOperacionalPercentual,
  provisaoTributariaPercentual,
  relatorioInicial,
  periodoInicial,
  visualizacaoInicial,
}: {
  vendas: VendaCaixa[];
  produtos: ProdutoEstoqueDetalhado[];
  custoOperacionalPercentual: number;
  provisaoTributariaPercentual: number;
  relatorioInicial?: Relatorio;
  periodoInicial?: "hoje" | "semana" | "mes";
  visualizacaoInicial?: "lista" | "cards";
}) {
  const [relatorio, setRelatorio] = useState<Relatorio>(relatorioInicial ?? "vendidos");
  const imagemPorNome = useMemo(
    () => new Map(produtos.map((p) => [p.nome, p.imagem_thumb ?? null])),
    [produtos],
  );
  const imagemMedioPorNome = useMemo(
    () => new Map(produtos.map((p) => [p.nome, p.imagem_medium ?? p.imagem_thumb ?? null])),
    [produtos],
  );
  const vendasConcluidas = useMemo(() => vendas.filter((v) => v.status === "concluida"), [vendas]);

  // --- Mais e menos vendidos (produto) ---
  const [rangeVendidos, setRangeVendidos] = useState<DateRange>(
    periodoInicial ? computeRange(periodoInicial) : null,
  );
  const [ordemVendidos, setOrdemVendidos] = useState<"desc" | "asc">("desc");
  const [visualizacaoVendidos, setVisualizacaoVendidos] = useState<"lista" | "cards">(
    visualizacaoInicial ?? "lista",
  );
  // Margem calculada com o custo gravado em cada venda (itens_venda.custo_unitario,
  // o custo real do lote FIFO consumido naquele momento) — não com o custo/preço
  // atual do catálogo, que só reflete o lote vigente hoje e distorceria vendas
  // de períodos passados.
  const { ranqueamentoProdutos, margemVendidosPorNome } = useMemo(() => {
    const porProduto = new Map<string, Ranking>();
    const custoPorProduto = new Map<string, number>();
    for (const venda of vendasConcluidas) {
      if (!dentroDoRange(venda.created_at, rangeVendidos)) continue;
      for (const item of venda.itens_venda) {
        const nome = item.produto_variantes?.nome ?? "Produto removido";
        const atual = porProduto.get(nome) ?? { chave: nome, label: nome, quantidade: 0, valor: 0, posicao: 0 };
        atual.quantidade += item.quantidade;
        atual.valor += item.subtotal;
        porProduto.set(nome, atual);
        custoPorProduto.set(
          nome,
          (custoPorProduto.get(nome) ?? 0) + item.custo_unitario * item.quantidade,
        );
      }
    }
    const lista = Array.from(porProduto.values());
    const porQuantidadeDesc = [...lista].sort((a, b) => b.quantidade - a.quantidade);
    let posicaoAtual = 0;
    let quantidadeAnterior: number | null = null;
    porQuantidadeDesc.forEach((item, indice) => {
      if (item.quantidade !== quantidadeAnterior) {
        posicaoAtual = indice + 1;
        quantidadeAnterior = item.quantidade;
      }
      item.posicao = posicaoAtual;
    });
    lista.sort((a, b) => (ordemVendidos === "desc" ? b.quantidade - a.quantidade : a.quantidade - b.quantidade));
    const margem = new Map(
      lista.map((l) => [
        l.label,
        l.valor > 0 ? ((l.valor - (custoPorProduto.get(l.label) ?? 0)) / l.valor) * 100 : null,
      ]),
    );
    return { ranqueamentoProdutos: lista, margemVendidosPorNome: margem };
  }, [vendasConcluidas, rangeVendidos, ordemVendidos]);

  // --- Margem (melhores/piores) ---
  const [margemOrdem, setMargemOrdem] = useState<"melhores" | "piores">("melhores");
  const [margemBusca, setMargemBusca] = useState("");
  const margemFiltrados = useMemo(() => {
    const termo = margemBusca.trim().toLowerCase();
    const comMargem = produtos
      .map((p) => {
        const despesasOperacionais = p.preco_venda * (custoOperacionalPercentual / 100);
        const provisaoTributaria = p.preco_venda * (provisaoTributariaPercentual / 100);
        const contribuicao = p.preco_venda - p.custo - despesasOperacionais - provisaoTributaria;
        return {
          ...p,
          margem: p.preco_venda > 0 ? ((p.preco_venda - p.custo) / p.preco_venda) * 100 : null,
          despesasOperacionais,
          provisaoTributaria,
          contribuicao,
          contribuicaoPercentual: p.preco_venda > 0 ? (contribuicao / p.preco_venda) * 100 : 0,
        };
      })
      .filter((p): p is typeof p & { margem: number } => p.margem !== null);
    const filtrados = termo
      ? comMargem.filter((p) =>
          `${p.produto_nome} ${p.nome} ${p.codigo_interno}`.toLowerCase().includes(termo),
        )
      : comMargem;
    return [...filtrados].sort((a, b) =>
      margemOrdem === "melhores" ? b.margem - a.margem : a.margem - b.margem,
    );
  }, [produtos, margemBusca, margemOrdem, custoOperacionalPercentual, provisaoTributariaPercentual]);

  // --- Melhores clientes ---
  const [rangeClientes, setRangeClientes] = useState<DateRange>(null);
  const [ordemClientes, setOrdemClientes] = useState<"desc" | "asc">("desc");
  const ranqueamentoClientes = useMemo(() => {
    const porCliente = new Map<string, Ranking>();
    for (const venda of vendasConcluidas) {
      if (!venda.customers) continue;
      if (!dentroDoRange(venda.created_at, rangeClientes)) continue;
      const atual = porCliente.get(venda.customers.id) ?? {
        chave: venda.customers.id,
        label: venda.customers.full_name,
        quantidade: 0,
        valor: 0,
        posicao: 0,
      };
      atual.quantidade += venda.itens_venda.reduce((sum, i) => sum + i.quantidade, 0);
      atual.valor += venda.total;
      porCliente.set(venda.customers.id, atual);
    }
    const lista = Array.from(porCliente.values());
    lista.sort((a, b) => (ordemClientes === "desc" ? b.valor - a.valor : a.valor - b.valor));
    return lista;
  }, [vendasConcluidas, rangeClientes, ordemClientes]);

  // --- Cliente por produto: escolhe um produto, ranqueia clientes ---
  const produtosVendidos = useMemo(() => {
    const nomes = new Set<string>();
    for (const venda of vendasConcluidas) {
      for (const item of venda.itens_venda) {
        if (item.produto_variantes?.nome) nomes.add(item.produto_variantes.nome);
      }
    }
    return Array.from(nomes).sort((a, b) => a.localeCompare(b));
  }, [vendasConcluidas]);
  const [produtoEscolhido, setProdutoEscolhido] = useState("");
  const clientesPorProduto = useMemo(() => {
    if (!produtoEscolhido) return [];
    const porCliente = new Map<string, Ranking>();
    for (const venda of vendasConcluidas) {
      if (!venda.customers) continue;
      for (const item of venda.itens_venda) {
        if (item.produto_variantes?.nome !== produtoEscolhido) continue;
        const atual = porCliente.get(venda.customers.id) ?? {
          chave: venda.customers.id,
          label: venda.customers.full_name,
          quantidade: 0,
          valor: 0,
          posicao: 0,
        };
        atual.quantidade += item.quantidade;
        atual.valor += item.subtotal;
        porCliente.set(venda.customers.id, atual);
      }
    }
    return Array.from(porCliente.values()).sort((a, b) => b.valor - a.valor);
  }, [vendasConcluidas, produtoEscolhido]);

  // --- Produto por cliente: escolhe um cliente, ranqueia produtos ---
  const clientesComVenda = useMemo(() => {
    const porId = new Map<string, string>();
    for (const venda of vendasConcluidas) {
      if (venda.customers) porId.set(venda.customers.id, venda.customers.full_name);
    }
    return Array.from(porId, ([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome));
  }, [vendasConcluidas]);
  const [clienteEscolhido, setClienteEscolhido] = useState("");
  const produtosPorCliente = useMemo(() => {
    if (!clienteEscolhido) return [];
    const porProduto = new Map<string, Ranking>();
    for (const venda of vendasConcluidas) {
      if (venda.customers?.id !== clienteEscolhido) continue;
      for (const item of venda.itens_venda) {
        const nome = item.produto_variantes?.nome ?? "Produto removido";
        const atual = porProduto.get(nome) ?? { chave: nome, label: nome, quantidade: 0, valor: 0, posicao: 0 };
        atual.quantidade += item.quantidade;
        atual.valor += item.subtotal;
        porProduto.set(nome, atual);
      }
    }
    return Array.from(porProduto.values()).sort((a, b) => b.valor - a.valor);
  }, [vendasConcluidas, clienteEscolhido]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          variant={relatorio === "vendidos" ? "secondary" : "outline"}
          size="sm"
          onClick={() => setRelatorio("vendidos")}
        >
          Mais e menos vendidos
        </Button>
        <Button
          type="button"
          variant={relatorio === "clientes" ? "secondary" : "outline"}
          size="sm"
          onClick={() => setRelatorio("clientes")}
        >
          Melhores clientes
        </Button>
        <Button
          type="button"
          variant={relatorio === "cliente-por-produto" ? "secondary" : "outline"}
          size="sm"
          onClick={() => setRelatorio("cliente-por-produto")}
        >
          Cliente por produto
        </Button>
        <Button
          type="button"
          variant={relatorio === "produto-por-cliente" ? "secondary" : "outline"}
          size="sm"
          onClick={() => setRelatorio("produto-por-cliente")}
        >
          Produto por cliente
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

      {relatorio === "vendidos" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <DateRangeFilter onChange={setRangeVendidos} defaultPreset={periodoInicial} />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => setOrdemVendidos((o) => (o === "desc" ? "asc" : "desc"))}
              >
                <ArrowDownUp className="size-3.5" />
                {ordemVendidos === "desc" ? "Mais vendidos" : "Menos vendidos"}
              </Button>
            </div>
            <div className="flex gap-1.5">
              <Button
                type="button"
                variant={visualizacaoVendidos === "lista" ? "secondary" : "outline"}
                size="icon-sm"
                aria-label="Ver em lista"
                onClick={() => setVisualizacaoVendidos("lista")}
              >
                <List className="size-4" />
              </Button>
              <Button
                type="button"
                variant={visualizacaoVendidos === "cards" ? "secondary" : "outline"}
                size="icon-sm"
                aria-label="Ver em cards"
                onClick={() => setVisualizacaoVendidos("cards")}
              >
                <LayoutGrid className="size-4" />
              </Button>
            </div>
          </div>
          {visualizacaoVendidos === "lista" ? (
            <RankingTable
              linhas={ranqueamentoProdutos}
              colunaPrincipal="Produto"
              vazio="Nenhuma venda nesse período."
              imagemPorNome={imagemPorNome}
              margemPorNome={margemVendidosPorNome}
            />
          ) : (
            <RankingCards
              linhas={ranqueamentoProdutos}
              vazio="Nenhuma venda nesse período."
              imagemPorNome={imagemMedioPorNome}
            />
          )}
        </div>
      )}

      {relatorio === "clientes" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <DateRangeFilter onChange={setRangeClientes} />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => setOrdemClientes((o) => (o === "desc" ? "asc" : "desc"))}
            >
              <ArrowDownUp className="size-3.5" />
              {ordemClientes === "desc" ? "Maior volume" : "Menor volume"}
            </Button>
          </div>
          <RankingTable
            linhas={ranqueamentoClientes}
            colunaPrincipal="Cliente"
            vazio="Nenhuma venda com cliente identificado nesse período."
          />
        </div>
      )}

      {relatorio === "cliente-por-produto" && (
        <div className="space-y-4">
          <div className="w-72">
            <Autocomplete
              items={produtosVendidos}
              value={produtoEscolhido}
              onChange={setProdutoEscolhido}
              getId={(nome) => nome}
              getLabel={(nome) => nome}
              placeholder="Buscar produto"
            />
          </div>
          {produtoEscolhido ? (
            <RankingTable
              linhas={clientesPorProduto}
              colunaPrincipal="Cliente"
              vazio="Nenhum cliente comprou esse produto ainda."
            />
          ) : (
            <p className="flex items-center gap-2 py-8 text-center text-sm text-muted-foreground">
              <Users className="size-4" />
              Escolha um produto pra ver quem mais comprou.
            </p>
          )}
        </div>
      )}

      {relatorio === "produto-por-cliente" && (
        <div className="space-y-4">
          <Select value={clienteEscolhido} onValueChange={(v) => setClienteEscolhido(v ?? "")}>
            <SelectTrigger className="w-72">
              <SelectValue>
                {() =>
                  clientesComVenda.find((c) => c.id === clienteEscolhido)?.nome ??
                  "Selecione um cliente"
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {clientesComVenda.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {clienteEscolhido ? (
            <RankingTable
              linhas={produtosPorCliente}
              colunaPrincipal="Produto"
              vazio="Esse cliente ainda não comprou nada."
              imagemPorNome={imagemPorNome}
            />
          ) : (
            <p className="flex items-center gap-2 py-8 text-center text-sm text-muted-foreground">
              <Users className="size-4" />
              Escolha um cliente pra ver o que ele mais comprou.
            </p>
          )}
        </div>
      )}

      {relatorio === "margem" && (
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Margem do catálogo hoje (custo do lote vigente) — não é a margem realizada em vendas
            passadas. Pra isso, veja a margem em &quot;Mais e menos vendidos&quot;.
          </p>
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Margem bruta</span> só desconta o
            custo do produto. <span className="font-medium text-foreground">Contribuição</span>{" "}
            desconta também despesas operacionais ({custoOperacionalPercentual}%) e provisão
            tributária ({provisaoTributariaPercentual}%) — ainda não é lucro líquido, despesas
            fixas não entram nessa conta. Edite os percentuais em Configurações → Geral.
          </p>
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
                  <th className="px-4 py-2.5 font-medium text-right">Margem bruta</th>
                  <th className="px-4 py-2.5 font-medium text-right whitespace-nowrap">
                    Desp. operacionais
                  </th>
                  <th className="px-4 py-2.5 font-medium text-right whitespace-nowrap">
                    Provisão tributária
                  </th>
                  <th className="px-4 py-2.5 font-medium text-right">Contribuição</th>
                  <th className="px-4 py-2.5 font-medium text-right whitespace-nowrap">
                    Contribuição %
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {margemFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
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
                      <td className="px-4 py-2.5 text-right text-muted-foreground">
                        {formatCurrency(p.despesasOperacionais)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">
                        {formatCurrency(p.provisaoTributaria)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-medium ${
                          p.contribuicao < 0 ? "text-destructive" : "text-foreground"
                        }`}
                      >
                        {formatCurrency(p.contribuicao)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-medium ${
                          p.contribuicaoPercentual < 0 ? "text-destructive" : "text-foreground"
                        }`}
                      >
                        {p.contribuicaoPercentual.toFixed(1)}%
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

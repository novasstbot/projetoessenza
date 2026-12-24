import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  DollarSign,
  ShoppingCart,
  Receipt,
  TrendingUp,
  Trophy,
  AlertTriangle,
  PackageX,
  Mail,
  CalendarClock,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { SalesChart } from "@/components/dashboard/sales-chart";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { resolverThumb } from "@/lib/produtos/imagem";
import { unwrapRelacao } from "@/lib/supabase/relations";

function IconeCartao({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gold/15 text-gold">
      <Icon className="size-4" />
    </span>
  );
}

function ImagemProduto({ src }: { src: string | null | undefined }) {
  return (
    <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
      {src && <img src={src} alt="" className="size-full object-contain" />}
    </div>
  );
}

const weekdayLabels = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

// O servidor (Vercel) roda em UTC — usar getFullYear/getMonth/getDate direto
// no Date faria uma venda feita entre ~21h e 23h59 (horário de Brasília)
// virar o dia 3h antes do que deveria. "YYYY-MM-DD" em America/Sao_Paulo
// garante que "hoje"/"mês" sigam o fuso real da loja, não o do servidor.
function dataBrasil(valor: string | Date) {
  const data = typeof valor === "string" ? new Date(valor) : valor;
  return data.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

type VendaComItens = {
  id: string;
  total: number;
  created_at: string;
  itens_venda: {
    quantidade: number;
    preco_unitario: number;
    custo_unitario: number;
    variante_id: string;
    produto_variantes: { nome: string } | null;
  }[];
};

export default async function DashboardPage() {
  const supabase = await createClient();
  const now = new Date();
  const hojeBr = dataBrasil(now);
  const mesAtualBr = hojeBr.slice(0, 7);

  const trintaCincoDiasAtras = new Date(now);
  trintaCincoDiasAtras.setDate(now.getDate() - 35);

  // Ancorado ao meio-dia UTC do dia de hoje (em BR) pra deslocar por dias
  // inteiros sem risco de virar de fuso no meio da conta.
  const hojeAncora = new Date(hojeBr + "T12:00:00Z");
  const daquiSeteDias = new Date(hojeAncora);
  daquiSeteDias.setUTCDate(hojeAncora.getUTCDate() + 7);

  const [
    { count: emailsSentCount },
    { data: vendasRecentes },
    { data: produtosAtivos },
    { data: estoqueAtual },
    { data: contasPagarProximas },
    { data: contasReceberProximas },
    { count: contasPagarCount },
    { count: contasReceberCount },
  ] = await Promise.all([
    supabase.from("email_logs").select("id", { count: "exact", head: true }),
    supabase
      .from("vendas")
      .select(
        "id, total, created_at, itens_venda(quantidade, preco_unitario, custo_unitario, variante_id, produto_variantes(nome))",
      )
      .eq("status", "concluida")
      .gte("created_at", trintaCincoDiasAtras.toISOString())
      .order("created_at", { ascending: false }),
    supabase
      .from("produto_variantes")
      .select(
        "id, nome, estoque_minimo, variante_imagens(path_thumb, principal, ordem), produtos!inner(ativo, produto_imagens(path_thumb, principal, ordem), categorias(imagem_thumb))",
      )
      .eq("ativo", true)
      .eq("produtos.ativo", true),
    supabase.from("estoque_atual").select("variante_id, quantidade_atual"),
    supabase
      .from("contas_pagar")
      .select("id, descricao, valor, vencimento")
      .eq("status", "pendente")
      .lte("vencimento", daquiSeteDias.toISOString().slice(0, 10))
      .order("vencimento")
      .limit(5),
    supabase
      .from("contas_receber")
      .select("id, descricao, valor, vencimento")
      .eq("status", "pendente")
      .lte("vencimento", daquiSeteDias.toISOString().slice(0, 10))
      .order("vencimento")
      .limit(5),
    supabase
      .from("contas_pagar")
      .select("id", { count: "exact", head: true })
      .eq("status", "pendente")
      .lte("vencimento", daquiSeteDias.toISOString().slice(0, 10)),
    supabase
      .from("contas_receber")
      .select("id", { count: "exact", head: true })
      .eq("status", "pendente")
      .lte("vencimento", daquiSeteDias.toISOString().slice(0, 10)),
  ]);

  const vendas = (vendasRecentes as unknown as VendaComItens[]) ?? [];

  const vendasHoje = vendas.filter((v) => dataBrasil(v.created_at) === hojeBr);
  const vendasMes = vendas.filter((v) => dataBrasil(v.created_at).slice(0, 7) === mesAtualBr);

  const faturamentoHoje = vendasHoje.reduce((sum, v) => sum + v.total, 0);
  const faturamentoMes = vendasMes.reduce((sum, v) => sum + v.total, 0);
  const ticketMedio = vendasHoje.length > 0 ? faturamentoHoje / vendasHoje.length : 0;

  const itensMes = vendasMes.flatMap((v) => v.itens_venda);
  const receitaMes = itensMes.reduce((sum, i) => sum + i.preco_unitario * i.quantidade, 0);
  const custoMes = itensMes.reduce((sum, i) => sum + i.custo_unitario * i.quantidade, 0);
  const margemEstimada = receitaMes > 0 ? ((receitaMes - custoMes) / receitaMes) * 100 : 0;

  const vendasPorProduto = new Map<string, { nome: string; quantidade: number }>();
  for (const item of itensMes) {
    const atual = vendasPorProduto.get(item.variante_id) ?? {
      nome: item.produto_variantes?.nome ?? "—",
      quantidade: 0,
    };
    atual.quantidade += item.quantidade;
    vendasPorProduto.set(item.variante_id, atual);
  }
  const topProdutosSemImagem = [...vendasPorProduto.entries()]
    .sort((a, b) => b[1].quantidade - a[1].quantidade)
    .slice(0, 5)
    .map(([varianteId, dados]) => ({ varianteId, ...dados }));

  const salesChartData = Array.from({ length: 7 }).map((_, i) => {
    const dia = new Date(hojeAncora);
    dia.setUTCDate(hojeAncora.getUTCDate() - (6 - i));
    const diaBr = dataBrasil(dia);
    const total = vendas
      .filter((v) => dataBrasil(v.created_at) === diaBr)
      .reduce((sum, v) => sum + v.total, 0);
    return { day: weekdayLabels[dia.getUTCDay()], total };
  });

  const estoquePorProduto = new Map(
    (estoqueAtual ?? []).map((item) => [item.variante_id, item.quantidade_atual]),
  );
  const imagemPorVarianteId = new Map(
    (produtosAtivos ?? []).map((p) => {
      const produto = unwrapRelacao(p.produtos);
      return [
        p.id,
        resolverThumb(
          { variante_imagens: p.variante_imagens },
          { produto_imagens: produto?.produto_imagens ?? [] },
          unwrapRelacao(produto?.categorias),
        ),
      ];
    }),
  );
  const produtosComEstoque = (produtosAtivos ?? []).map((p) => ({
    id: p.id,
    nome: p.nome,
    estoque_minimo: p.estoque_minimo,
    quantidade_atual: estoquePorProduto.get(p.id) ?? 0,
    tem_movimentacao: estoquePorProduto.has(p.id),
    imagem_thumb: imagemPorVarianteId.get(p.id) ?? null,
  }));
  const topProdutos = topProdutosSemImagem.map((p) => ({
    ...p,
    imagem_thumb: imagemPorVarianteId.get(p.varianteId) ?? null,
  }));
  const MAX_ITENS_CARD = 3;

  const abaixoDoMinimoTotal = produtosComEstoque.filter(
    (p) => p.tem_movimentacao && p.quantidade_atual < p.estoque_minimo,
  );
  const abaixoDoMinimo = abaixoDoMinimoTotal.slice(0, MAX_ITENS_CARD);

  const semMovimentacaoTotal = produtosComEstoque.filter((p) => !p.tem_movimentacao);
  const semMovimentacao = semMovimentacaoTotal.slice(0, MAX_ITENS_CARD);

  const contasVencendoTotal = (contasPagarCount ?? 0) + (contasReceberCount ?? 0);
  const contasVencendo = [
    ...(contasPagarProximas ?? []).map((c) => ({ ...c, tipo: "pagar" as const })),
    ...(contasReceberProximas ?? []).map((c) => ({ ...c, tipo: "receber" as const })),
  ]
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento))
    .slice(0, MAX_ITENS_CARD);

  function formatDataBr(value: string) {
    return new Date(value + "T00:00:00").toLocaleDateString("pt-BR");
  }

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Visão geral da operação da Essenza Perfumaria & Cosméticos."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Faturamento do dia" value={formatCurrency(faturamentoHoje)} icon={DollarSign} />
        <KpiCard label="Faturamento do mês" value={formatCurrency(faturamentoMes)} icon={TrendingUp} />
        <KpiCard label="Vendas no dia" value={String(vendasHoje.length)} icon={ShoppingCart} />
        <KpiCard
          label="Ticket médio"
          value={formatCurrency(ticketMedio)}
          icon={Receipt}
          hint={`Margem estimada (mês): ${margemEstimada.toFixed(1)}%`}
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <IconeCartao icon={TrendingUp} />
              Vendas dos últimos 7 dias
            </CardTitle>
          </CardHeader>
          <CardContent>
            <SalesChart data={salesChartData} />
          </CardContent>
        </Card>

        <Link href="/relatorios?categoria=comercial&relatorio=vendidos&periodo=mes&visualizacao=cards">
          <Card className="h-full transition-colors hover:border-gold/60">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <IconeCartao icon={Trophy} />
                Produtos mais vendidos (mês)
              </CardTitle>
            </CardHeader>
            <CardContent>
              {topProdutos.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhuma venda registrada no mês.</p>
              ) : (
                <div className="divide-y divide-border">
                  {topProdutos.map((produto) => (
                    <div key={produto.varianteId} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                      <ImagemProduto src={produto.imagem_thumb} />
                      <span className="flex-1 text-sm text-foreground">{produto.nome}</span>
                      <span className="shrink-0 rounded-full bg-gold/15 px-2 py-0.5 text-xs font-medium text-gold">
                        {produto.quantidade} un.
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-3 text-sm font-medium text-gold">Ver todos os produtos →</p>
            </CardContent>
          </Card>
        </Link>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-4">
        <Link href="/estoque" className="lg:col-span-1">
          <Card className="h-full transition-colors hover:border-gold/60">
            <CardHeader>
              <CardTitle className="flex items-center justify-between gap-2 text-base">
                <span className="flex items-center gap-2">
                  <IconeCartao icon={AlertTriangle} />
                  Abaixo do estoque mínimo
                </span>
                {abaixoDoMinimoTotal.length > 0 && (
                  <span className="shrink-0 rounded-full bg-gold/15 px-2 py-0.5 text-xs font-medium text-gold">
                    {abaixoDoMinimoTotal.length} {abaixoDoMinimoTotal.length === 1 ? "item" : "itens"}
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {abaixoDoMinimo.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum produto abaixo do mínimo.</p>
              ) : (
                <div className="divide-y divide-border">
                  {abaixoDoMinimo.map((item) => (
                    <div key={item.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                      <ImagemProduto src={item.imagem_thumb} />
                      <div className="min-w-0">
                        <p className="truncate text-sm text-foreground">{item.nome}</p>
                        <p className="text-xs text-muted-foreground">
                          Estoque:{" "}
                          <span
                            className={
                              item.quantidade_atual <= 0 ? "font-medium text-destructive" : "font-medium"
                            }
                          >
                            {item.quantidade_atual}
                          </span>{" "}
                          | Mínimo: {item.estoque_minimo}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {abaixoDoMinimoTotal.length > 0 && (
                <p className="mt-3 text-sm font-medium text-gold">
                  Ver todos os {abaixoDoMinimoTotal.length} itens →
                </p>
              )}
            </CardContent>
          </Card>
        </Link>

        <Link href="/estoque" className="lg:col-span-1">
          <Card className="h-full transition-colors hover:border-gold/60">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <IconeCartao icon={PackageX} />
                Sem movimentação
              </CardTitle>
            </CardHeader>
            <CardContent>
              {semMovimentacao.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Todos os produtos já tiveram movimentação.
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {semMovimentacao.map((item) => (
                    <div key={item.id} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                      <ImagemProduto src={item.imagem_thumb} />
                      <div className="min-w-0">
                        <p className="truncate text-sm text-foreground">{item.nome}</p>
                        <p className="text-xs text-muted-foreground">Nunca movimentado</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {semMovimentacaoTotal.length > 0 && (
                <p className="mt-3 text-sm font-medium text-gold">
                  Ver todos os {semMovimentacaoTotal.length} itens →
                </p>
              )}
            </CardContent>
          </Card>
        </Link>

        <Link href="/financeiro" className="lg:col-span-1">
          <Card className="h-full transition-colors hover:border-gold/60">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <IconeCartao icon={CalendarClock} />
                Contas próximas do vencimento
              </CardTitle>
            </CardHeader>
            <CardContent>
              {contasVencendo.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nada vencendo nos próximos 7 dias.</p>
              ) : (
                <div className="divide-y divide-border">
                  {contasVencendo.map((conta) => (
                    <div key={`${conta.tipo}-${conta.id}`} className="py-2 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 truncate text-sm text-foreground">{conta.descricao}</p>
                        <span
                          className={
                            conta.tipo === "pagar"
                              ? "shrink-0 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive"
                              : "shrink-0 rounded-full bg-gold/15 px-2 py-0.5 text-xs font-medium text-gold"
                          }
                        >
                          {formatCurrency(conta.valor)}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Vence em {formatDataBr(conta.vencimento)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
              {contasVencendoTotal > 0 && (
                <p className="mt-3 text-sm font-medium text-gold">
                  Ver todas as {contasVencendoTotal} contas →
                </p>
              )}
            </CardContent>
          </Card>
        </Link>

        <Link href="/marketing" className="lg:col-span-1">
          <Card className="h-full transition-colors hover:border-gold/60">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <IconeCartao icon={Mail} />
                Marketing por e-mail
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-3 py-2 text-center">
              <p className="text-3xl font-semibold text-foreground">{emailsSentCount ?? 0}</p>
              <p className="text-xs text-muted-foreground">e-mails registrados até agora</p>
              <span className="mt-1 rounded-lg bg-gold px-4 py-2 text-sm font-medium text-plum">
                Cadastrar contatos
              </span>
            </CardContent>
          </Card>
        </Link>
      </div>
    </div>
  );
}

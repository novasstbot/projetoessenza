import { PageHeader } from "@/components/layout/page-header";
import { MovementDialog } from "@/components/estoque/movement-dialog";
import { EstoqueSituacao } from "@/components/estoque/estoque-situacao";
import { HistoricoMovimentacoesDialog } from "@/components/estoque/historico-movimentacoes-dialog";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelacao } from "@/lib/supabase/relations";
import { resolverThumb, resolverMedium } from "@/lib/produtos/imagem";
import { getProfile } from "@/server/auth/session";
import type { LoteResumo, ProdutoComEstoque } from "@/modules/estoque/types";

export default async function EstoquePage() {
  const [supabase, profile] = await Promise.all([createClient(), getProfile()]);
  const canManage =
    profile?.role === "admin" || profile?.role === "gerente" || profile?.role === "estoquista";

  const [{ data: variantes }, { data: estoqueAtual }] = await Promise.all([
    supabase
      .from("produto_variantes")
      .select(
        "id, nome, codigo_interno, estoque_minimo, validade, variante_imagens(id, path_thumb, path_medium, principal, ordem), produtos!inner(nome, ativo, produto_imagens(id, path_thumb, path_medium, principal, ordem), categorias(imagem_thumb, imagem_medium))",
      )
      .eq("ativo", true)
      .eq("produtos.ativo", true)
      .order("nome"),
    supabase.from("estoque_atual").select("variante_id, quantidade_atual"),
  ]);

  const varianteIds = (variantes ?? []).map((v) => v.id);
  const { data: lotes } =
    varianteIds.length > 0
      ? await supabase
          .from("lotes_estoque")
          .select("variante_id, quantidade_restante, custo_unitario, preco_venda")
          .in("variante_id", varianteIds)
          .order("created_at", { ascending: true })
      : { data: [] };

  // Numera os lotes na ordem em que foram criados (1 = mais antigo) e só
  // mantém os que ainda têm saldo — a numeração não muda quando um lote
  // anterior esgota, então "lote 2" continua sendo o mesmo lote de sempre.
  const lotesAtivosPorVariante = new Map<string, LoteResumo[]>();
  const contadorPorVariante = new Map<string, number>();
  for (const lote of lotes ?? []) {
    const numero = (contadorPorVariante.get(lote.variante_id) ?? 0) + 1;
    contadorPorVariante.set(lote.variante_id, numero);
    if (lote.quantidade_restante > 0) {
      const lista = lotesAtivosPorVariante.get(lote.variante_id) ?? [];
      lista.push({
        numero,
        quantidade_restante: lote.quantidade_restante,
        custo_unitario: lote.custo_unitario,
        preco_venda: lote.preco_venda,
      });
      lotesAtivosPorVariante.set(lote.variante_id, lista);
    }
  }

  const estoquePorVariante = new Map(
    (estoqueAtual ?? []).map((item) => [item.variante_id, item.quantidade_atual]),
  );

  const produtosComEstoque: ProdutoComEstoque[] = (variantes ?? []).map((v) => {
    const produtoDaVariante = unwrapRelacao(v.produtos);
    return {
      id: v.id,
      nome: v.nome,
      produto_nome: produtoDaVariante?.nome ?? "—",
      codigo_interno: v.codigo_interno,
      estoque_minimo: v.estoque_minimo,
      validade: v.validade,
      quantidade_atual: estoquePorVariante.get(v.id) ?? 0,
      tem_movimentacao: estoquePorVariante.has(v.id),
      imagem_thumb: resolverThumb(
        { variante_imagens: v.variante_imagens },
        { produto_imagens: produtoDaVariante?.produto_imagens ?? [] },
        unwrapRelacao(produtoDaVariante?.categorias),
      ),
      imagem_medium: resolverMedium(
        { variante_imagens: v.variante_imagens },
        { produto_imagens: produtoDaVariante?.produto_imagens ?? [] },
        unwrapRelacao(produtoDaVariante?.categorias),
      ),
      lotes: lotesAtivosPorVariante.get(v.id) ?? [],
    };
  });

  const variantesList = (variantes ?? []).map((v) => ({
    id: v.id,
    nome: v.nome,
    codigo_interno: v.codigo_interno,
    produto_nome: unwrapRelacao(v.produtos)?.nome ?? "—",
  }));

  return (
    <div>
      <PageHeader
        title="Estoque"
        description="Situação atual, estoque mínimo, validade e histórico de movimentações."
        actions={
          <div className="flex gap-2">
            <HistoricoMovimentacoesDialog />
            {canManage && <MovementDialog variantes={variantesList} />}
          </div>
        }
      />

      <EstoqueSituacao produtos={produtosComEstoque} />
    </div>
  );
}

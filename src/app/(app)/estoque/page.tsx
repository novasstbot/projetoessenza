import { PageHeader } from "@/components/layout/page-header";
import { MovementDialog } from "@/components/estoque/movement-dialog";
import { EstoqueSituacao } from "@/components/estoque/estoque-situacao";
import { HistoricoMovimentacoesDialog } from "@/components/estoque/historico-movimentacoes-dialog";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelacao } from "@/lib/supabase/relations";
import { resolverThumb } from "@/lib/produtos/imagem";
import { getProfile } from "@/server/auth/session";
import type { Movimentacao, ProdutoComEstoque } from "@/modules/estoque/types";

export default async function EstoquePage() {
  const [supabase, profile] = await Promise.all([createClient(), getProfile()]);
  const canManage =
    profile?.role === "admin" || profile?.role === "gerente" || profile?.role === "estoquista";

  const [{ data: variantes }, { data: estoqueAtual }, { data: movimentacoes }] = await Promise.all([
    supabase
      .from("produto_variantes")
      .select(
        "id, nome, codigo_interno, estoque_minimo, validade, variante_imagens(id, path_thumb, principal, ordem), produtos!inner(nome, ativo, produto_imagens(id, path_thumb, principal, ordem), categorias(imagem_thumb))",
      )
      .eq("ativo", true)
      .eq("produtos.ativo", true)
      .order("nome"),
    supabase.from("estoque_atual").select("variante_id, quantidade_atual"),
    supabase
      .from("movimentacoes_estoque")
      .select(
        "id, variante_id, tipo, quantidade, motivo, origem, created_at, produto_variantes(nome, codigo_interno), profiles(full_name)",
      )
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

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
            <HistoricoMovimentacoesDialog
              movimentacoes={(movimentacoes as unknown as Movimentacao[]) ?? []}
            />
            {canManage && <MovementDialog variantes={variantesList} />}
          </div>
        }
      />

      <EstoqueSituacao produtos={produtosComEstoque} />
    </div>
  );
}

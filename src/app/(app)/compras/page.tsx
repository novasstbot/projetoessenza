import { PageHeader } from "@/components/layout/page-header";
import { ComprasList } from "@/components/compras/compras-list";
import { NovaCompraDialog } from "@/components/compras/nova-compra-dialog";
import { ImportarCompraDialog } from "@/components/compras/importar-compra-dialog";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelacao } from "@/lib/supabase/relations";
import { getProfile } from "@/server/auth/session";
import type { Compra } from "@/modules/compras/types";

export default async function ComprasPage() {
  const [supabase, profile] = await Promise.all([createClient(), getProfile()]);
  const canManage =
    profile?.role === "admin" || profile?.role === "gerente" || profile?.role === "estoquista";
  const canExcluir = profile?.role === "admin" || profile?.role === "gerente";

  const [
    { data: compras },
    { data: fornecedores },
    { data: produtos },
    { data: categorias },
    { data: marcas },
    { data: linhas },
    { data: contas },
    { data: configEmpresa },
  ] = await Promise.all([
    supabase
      .from("compras")
      .select(
        "id, fornecedor_id, status, observacao, created_at, recebida_em, valor_frete, fornecedores(nome), itens_compra(quantidade, custo_unitario, subtotal)",
      )
      .order("created_at", { ascending: false }),
    supabase.from("fornecedores").select("id, nome, cnpj_cpf, telefone, email, ativo").eq("ativo", true).order("nome"),
    supabase
      .from("produto_variantes")
      .select("id, nome, codigo_interno, custo, preco_venda, produtos!inner(nome, ativo)")
      .eq("ativo", true)
      .eq("produtos.ativo", true)
      .order("nome"),
    supabase.from("categorias").select("id, nome").order("nome"),
    supabase.from("marcas").select("id, nome").order("nome"),
    supabase.from("produto_linhas").select("id, nome").order("nome"),
    supabase.from("contas_financeiras").select("id, nome").eq("ativo", true).order("nome"),
    supabase.from("configuracoes_empresa").select("margem_padrao_preco_venda").limit(1).maybeSingle(),
  ]);

  const margemPadrao = configEmpresa?.margem_padrao_preco_venda ?? 150;

  const produtosCompra = (produtos ?? []).map((v) => ({
    id: v.id,
    nome: v.nome,
    produto_nome: unwrapRelacao(v.produtos)?.nome ?? "—",
    codigo_interno: v.codigo_interno,
    custo: v.custo,
    preco_venda: v.preco_venda,
  }));

  return (
    <div>
      <PageHeader
        title="Compras"
        description="Pedidos de compra e recebimento de mercadorias — recebido dá entrada automática no estoque."
        actions={
          canManage && (
            <div className="flex gap-2">
              <ImportarCompraDialog
                fornecedores={fornecedores ?? []}
                produtos={produtosCompra}
                categorias={categorias ?? []}
                marcas={marcas ?? []}
                linhas={linhas ?? []}
                contas={contas ?? []}
                margemPadrao={margemPadrao}
              />
              <NovaCompraDialog
                fornecedores={fornecedores ?? []}
                produtos={produtosCompra}
                contas={contas ?? []}
                margemPadrao={margemPadrao}
              />
            </div>
          )
        }
      />
      <ComprasList
        compras={(compras as unknown as Compra[]) ?? []}
        canManage={canManage}
        canExcluir={canExcluir}
      />
    </div>
  );
}

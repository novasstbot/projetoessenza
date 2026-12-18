"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/server/auth/session";
import {
  produtoRapidoSchema,
  produtoSchema,
  type ProdutoRapidoFormValues,
  type ProdutoFormValues,
} from "@/modules/produtos/schemas";
import type { ResumoExclusaoProduto } from "@/modules/produtos/types";

export async function getCodigosInternosExistentes() {
  await requireRole(["admin", "gerente"]);

  const supabase = await createClient();
  const { data, error } = await supabase.from("produto_variantes").select("codigo_interno");

  if (error) throw new Error(error.message);

  return (data ?? []).map((v) => v.codigo_interno);
}

function tipoDoCodigo(codigo: string) {
  if (codigo.length === 13) return "ean_13";
  if (codigo.length === 8) return "ean_8";
  if (codigo.length === 12) return "upc_a";
  return "outro";
}

function normalizeProduto(values: ProdutoRapidoFormValues) {
  return {
    nome: values.nome,
    descricao: values.descricao || null,
    fabricante: values.fabricante || null,
    categoria_id: values.categoria_id || null,
    marca_id: values.marca_id || null,
    linha_id: values.linha_id || null,
  };
}

function normalizeVariante(values: ProdutoRapidoFormValues, produto_id: string) {
  return {
    produto_id,
    nome: values.nome,
    codigo_interno: values.codigo_interno,
    custo: values.custo,
    preco_venda: values.preco_venda,
    estoque_minimo: values.estoque_minimo,
    validade: values.validade || null,
  };
}

// Cadastro rápido: cria o produto principal e sua variação padrão em
// sequência. Valida os códigos antes de criar qualquer linha — assim um
// código duplicado nunca chega a criar um produto órfão que precise ser
// desfeito.
export async function createProduto(values: ProdutoRapidoFormValues) {
  const profile = await requireRole(["admin", "gerente"]);
  const parsed = produtoRapidoSchema.parse(values);

  const supabase = await createClient();

  const { data: codigoInternoExistente } = await supabase
    .from("produto_variantes")
    .select("id")
    .eq("codigo_interno", parsed.codigo_interno)
    .maybeSingle();
  if (codigoInternoExistente) {
    throw new Error("Já existe uma variação com esse código interno.");
  }

  if (parsed.codigo_ean) {
    const { data: codigoEanExistente } = await supabase
      .from("produto_codigos_barra")
      .select("id")
      .eq("codigo", parsed.codigo_ean)
      .maybeSingle();
    if (codigoEanExistente) {
      throw new Error("Esse código de barras já está em uso.");
    }
  }

  const { data: produto, error: produtoError } = await supabase
    .from("produtos")
    .insert(normalizeProduto(parsed))
    .select("id")
    .single();

  if (produtoError) {
    throw new Error(produtoError.message);
  }

  const { data: variante, error: varianteError } = await supabase
    .from("produto_variantes")
    .insert(normalizeVariante(parsed, produto.id))
    .select("id")
    .single();

  if (varianteError) {
    await supabase.from("produtos").delete().eq("id", produto.id);
    throw new Error(
      varianteError.code === "23505"
        ? "Já existe uma variação com esse código interno."
        : varianteError.message,
    );
  }

  if (parsed.codigo_ean) {
    const { error: codigoError } = await supabase.from("produto_codigos_barra").insert({
      variante_id: variante.id,
      codigo: parsed.codigo_ean,
      tipo: tipoDoCodigo(parsed.codigo_ean),
      principal: true,
    });
    if (codigoError) {
      await supabase.from("produtos").delete().eq("id", produto.id);
      throw new Error(
        codigoError.code === "23505" ? "Esse código de barras já está em uso." : codigoError.message,
      );
    }
  }

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "create",
    entity: "produtos",
    entity_id: produto.id,
  });

  revalidatePath("/produtos");

  return { produtoId: produto.id as string, varianteId: variante.id as string };
}

// Fase B: edita só os dados gerais do produto principal — variações têm
// suas próprias ações (src/server/actions/produtos/variantes.ts).
export async function updateProdutoPrincipal(id: string, values: ProdutoFormValues) {
  const profile = await requireRole(["admin", "gerente"]);
  const parsed = produtoSchema.parse(values);

  const supabase = await createClient();
  const { error } = await supabase
    .from("produtos")
    .update({
      nome: parsed.nome,
      descricao: parsed.descricao || null,
      fabricante: parsed.fabricante || null,
      categoria_id: parsed.categoria_id || null,
      marca_id: parsed.marca_id || null,
      linha_id: parsed.linha_id || null,
    })
    .eq("id", id);

  if (error) {
    throw new Error(error.message);
  }

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: "update",
    entity: "produtos",
    entity_id: id,
  });

  revalidatePath("/produtos");
  revalidatePath(`/produtos/${id}`);
}

export async function toggleProdutoAtivo(id: string, ativo: boolean) {
  const profile = await requireRole(["admin", "gerente"]);

  const supabase = await createClient();
  const { error } = await supabase.from("produtos").update({ ativo }).eq("id", id);

  if (error) {
    throw new Error(error.message);
  }

  await supabase.from("audit_logs").insert({
    user_id: profile.id,
    action: ativo ? "activate" : "deactivate",
    entity: "produtos",
    entity_id: id,
  });

  revalidatePath("/produtos");
}

// Vínculos que a UI mostra antes de confirmar a exclusão — vendas/compras já
// registradas continuam intocadas no financeiro mesmo depois de excluído.
export async function getResumoExclusaoProduto(produtoId: string): Promise<ResumoExclusaoProduto> {
  await requireRole(["admin", "gerente"]);
  const supabase = await createClient();

  const { data: variantes } = await supabase
    .from("produto_variantes")
    .select("id")
    .eq("produto_id", produtoId);
  const varianteIds = (variantes ?? []).map((v) => v.id as string);

  if (varianteIds.length === 0) {
    return { vendas: 0, compras: 0, estoque: 0 };
  }

  const [{ data: itensVenda }, { data: itensCompra }, { data: estoque }] = await Promise.all([
    supabase.from("itens_venda").select("venda_id").in("variante_id", varianteIds),
    supabase.from("itens_compra").select("compra_id").in("variante_id", varianteIds),
    supabase.from("estoque_atual").select("quantidade_atual").in("variante_id", varianteIds),
  ]);

  return {
    vendas: new Set((itensVenda ?? []).map((i) => i.venda_id)).size,
    compras: new Set((itensCompra ?? []).map((i) => i.compra_id)).size,
    estoque: (estoque ?? []).reduce((acc, e) => acc + e.quantidade_atual, 0),
  };
}

// Exclusão definitiva (diferente de inativar): remove o produto, variações e
// estoque. Vendas/compras vinculadas perdem só a linha desse produto — o
// valor já lançado no financeiro/compra não é recalculado nem alterado.
export async function excluirProduto(produtoId: string) {
  await requireRole(["admin", "gerente"]);
  const supabase = await createClient();

  const { data: imagensProduto } = await supabase
    .from("produto_imagens")
    .select("path_thumb, path_medium")
    .eq("produto_id", produtoId);

  const { data: variantes } = await supabase
    .from("produto_variantes")
    .select("id")
    .eq("produto_id", produtoId);
  const varianteIds = (variantes ?? []).map((v) => v.id as string);

  const { data: imagensVariantes } =
    varianteIds.length > 0
      ? await supabase.from("variante_imagens").select("path_thumb, path_medium").in("variante_id", varianteIds)
      : { data: [] as { path_thumb: string; path_medium: string }[] };

  const { error } = await supabase.rpc("excluir_produto", { p_produto_id: produtoId });
  if (error) throw new Error(error.message);

  const paths = [...(imagensProduto ?? []), ...(imagensVariantes ?? [])].flatMap((img) => [
    img.path_thumb,
    img.path_medium,
  ]);
  if (paths.length > 0) {
    const { error: storageError } = await supabase.storage.from("produto-imagens").remove(paths);
    if (storageError) {
      console.error("Falha ao remover imagens do produto excluído:", storageError.message);
    }
  }

  revalidatePath("/produtos");
}

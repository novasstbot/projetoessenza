"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Upload, FileUp, Plus, AlertTriangle, ArrowLeft, Search } from "lucide-react";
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
import { Autocomplete } from "@/components/ui/autocomplete";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProdutoRapidoForm } from "@/components/compras/produto-rapido-modal";
import { FornecedorRapidoForm } from "@/components/compras/fornecedor-rapido-modal";
import {
  extrairDadosImportacao,
  buscarVariantePorEan,
} from "@/server/actions/compras/importacao";
import { criarCompra } from "@/server/actions/compras/compras";
import { somenteDigitos } from "@/lib/importacao-compras/tipos";
import { sugerirProdutoPorNome } from "@/lib/importacao-compras/matching";
import type { CompraImportada } from "@/lib/importacao-compras";
import type { ProdutoCompra, ContaCompra } from "@/modules/compras/types";
import type { Fornecedor } from "@/modules/fornecedores/types";
import type { Categoria, Linha, Marca } from "@/modules/produtos/types";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

type LinhaConferencia = {
  descricaoFornecedor: string;
  codigoFornecedor: string | null;
  varianteId: string;
  quantidade: number;
  custoUnitario: number;
  precoVendaDefinido?: number;
};

type Reajuste = { usarSugestao: boolean; precoSugerido: number };

function UploadStep({ onExtraido }: { onExtraido: (dados: CompraImportada) => void }) {
  const [enviando, setEnviando] = useState(false);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setEnviando(true);
    try {
      const formData = new FormData();
      formData.set("file", file);
      const dados = await extrairDadosImportacao(formData);
      onExtraido(dados);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível ler o arquivo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Envie a NF-e (XML, de preferência, ou o PDF do DANFE) ou um pedido do fornecedor em PDF.
        A gente tenta reconhecer o formato e extrai os itens pra você conferir antes de salvar.
      </p>
      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-border p-8 text-center hover:bg-muted">
        <Upload className="size-6 text-muted-foreground" />
        <span className="text-sm text-foreground">
          {enviando ? "Analisando arquivo..." : "Clique pra escolher um arquivo (.pdf ou .xml)"}
        </span>
        <input
          type="file"
          accept=".pdf,.xml"
          className="hidden"
          disabled={enviando}
          onChange={handleFile}
        />
      </label>
    </div>
  );
}

function ConferenciaStep({
  dados,
  fornecedores,
  produtos,
  categorias,
  marcas,
  linhasTaxonomia,
  contas,
  margemPadrao,
  onDone,
}: {
  dados: CompraImportada;
  fornecedores: Fornecedor[];
  produtos: ProdutoCompra[];
  categorias: Categoria[];
  marcas: Marca[];
  linhasTaxonomia: Linha[];
  contas: ContaCompra[];
  margemPadrao: number;
  onDone: () => void;
}) {
  const router = useRouter();
  const [fornecedoresLista, setFornecedoresLista] = useState(fornecedores);
  const [produtosLista, setProdutosLista] = useState(produtos);
  const [fornecedorId, setFornecedorId] = useState(() => {
    if (!dados.fornecedorCnpjCpf) return "";
    const digitos = somenteDigitos(dados.fornecedorCnpjCpf);
    return fornecedores.find((f) => f.cnpj_cpf && somenteDigitos(f.cnpj_cpf) === digitos)?.id ?? "";
  });
  // Sem Dialog aninhado de propósito: abrir um segundo Dialog dentro deste
  // fecha o diálogo pai (clique dentro do filho é visto como "fora" do
  // pai, já que o conteúdo do filho é portalizado separadamente) — então
  // o cadastro rápido de fornecedor/produto troca o conteúdo do MESMO
  // diálogo em vez de empilhar outro.
  const [subView, setSubView] = useState<"conferencia" | "fornecedor" | "produto" | "reajuste">(
    "conferencia",
  );
  const [reajustes, setReajustes] = useState<Record<number, Reajuste>>({});

  const [linhas, setLinhas] = useState<LinhaConferencia[]>(() =>
    dados.itens.map((item) => ({
      descricaoFornecedor: item.descricaoFornecedor,
      codigoFornecedor: item.codigoFornecedor,
      varianteId: "",
      quantidade: item.quantidade,
      custoUnitario: item.valorUnitario,
    })),
  );
  const [carregandoMatch, setCarregandoMatch] = useState(true);
  const [produtoRapidoIndex, setProdutoRapidoIndex] = useState<number | null>(null);
  const [filtroLinhas, setFiltroLinhas] = useState("");

  const [formaPagamento, setFormaPagamento] = useState<"a_vista" | "a_prazo">("a_vista");
  const [vencimentoPagamento, setVencimentoPagamento] = useState("");
  const [parcelas, setParcelas] = useState(1);
  const [valorFrete, setValorFrete] = useState(dados.valorFrete);
  const [contaFinanceiraId, setContaFinanceiraId] = useState(contas[0]?.id ?? "");
  const [observacao, setObservacao] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Tenta casar cada item automaticamente: primeiro por EAN (quando o
  // documento trouxe código de barras de verdade), senão por aproximação
  // de nome entre os produtos já cadastrados.
  useEffect(() => {
    let cancelado = false;

    async function tentarCasar() {
      const resultado = await Promise.all(
        dados.itens.map(async (item) => {
          if (item.ean) {
            try {
              const variante = await buscarVariantePorEan(item.ean);
              if (variante) return variante.id;
            } catch {
              // segue pra tentativa por nome
            }
          }
          const sugestao = sugerirProdutoPorNome(
            item.descricaoFornecedor,
            produtosLista,
            (p) => `${p.produto_nome} ${p.nome}`,
          );
          return sugestao?.id ?? "";
        }),
      );

      if (!cancelado) {
        setLinhas((prev) => prev.map((linha, i) => ({ ...linha, varianteId: resultado[i] })));
        setCarregandoMatch(false);
      }
    }

    tentarCasar();
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateLinha(index: number, patch: Partial<LinhaConferencia>) {
    setLinhas((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  }

  const totalSemMatch = linhas.filter((l) => !l.varianteId).length;
  const totalItens = linhas.reduce((sum, l) => sum + l.quantidade * l.custoUnitario, 0);
  const total = totalItens + valorFrete;

  const termoLinhas = filtroLinhas.trim().toLowerCase();
  const linhasExibidas = linhas
    .map((linha, index) => ({ linha, index }))
    .filter(({ linha }) => {
      if (!termoLinhas) return true;
      const produtoCasado = produtosLista.find((p) => p.id === linha.varianteId);
      const alvo = `${linha.descricaoFornecedor} ${produtoCasado?.produto_nome ?? ""} ${produtoCasado?.nome ?? ""}`
        .toLowerCase();
      return alvo.includes(termoLinhas);
    });

  // Só conta como "alteração" quando o produto já tinha custo > 0 — produto
  // novo (primeira compra) segue a regra padrão de margem, sem alerta.
  const itensAlterados = linhas
    .map((linha, index) => ({ linha, index, produto: produtosLista.find((p) => p.id === linha.varianteId) }))
    .filter(({ produto, linha }) => produto && produto.custo > 0 && linha.custoUnitario !== produto.custo);

  function abrirReajuste() {
    setReajustes((prev) => {
      const next = { ...prev };
      for (const { index, linha } of itensAlterados) {
        if (next[index]) continue;
        next[index] = {
          usarSugestao: true,
          precoSugerido: Math.round(linha.custoUnitario * (1 + margemPadrao / 100) * 100) / 100,
        };
      }
      return next;
    });
    setSubView("reajuste");
  }

  function aplicarReajustes() {
    setLinhas((prev) =>
      prev.map((linha, index) => {
        const decisao = reajustes[index];
        if (!decisao) return linha;
        const produto = produtosLista.find((p) => p.id === linha.varianteId);
        return {
          ...linha,
          precoVendaDefinido: decisao.usarSugestao ? decisao.precoSugerido : produto?.preco_venda,
        };
      }),
    );
    setSubView("conferencia");
  }

  async function handleConfirmar() {
    if (!fornecedorId) {
      toast.error("Selecione o fornecedor.");
      return;
    }
    if (totalSemMatch > 0) {
      toast.error("Ainda tem item sem produto correspondente.");
      return;
    }
    if (linhas.some((l) => !produtosLista.some((p) => p.id === l.varianteId))) {
      toast.error(
        "Algum produto selecionado não está mais na lista — escolha de novo antes de confirmar.",
      );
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
        itens: linhas.map((l) => ({
          variante_id: l.varianteId,
          quantidade: l.quantidade,
          custo_unitario: l.custoUnitario,
          preco_venda_definido: l.precoVendaDefinido,
        })),
      });
      toast.success("Compra importada como rascunho.");
      router.refresh();
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar a compra.");
    } finally {
      setSubmitting(false);
    }
  }

  if (subView === "reajuste") {
    return (
      <div className="space-y-4">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 gap-1.5"
          onClick={() => setSubView("conferencia")}
        >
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
                for (const { index } of itensAlterados) {
                  next[index] = { ...next[index], usarSugestao: true };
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
                for (const { index } of itensAlterados) {
                  next[index] = { ...next[index], usarSugestao: false };
                }
                return next;
              })
            }
          >
            Manter preço atual para todos
          </Button>
        </div>
        <div className="divide-y divide-border rounded-lg border border-border">
          {itensAlterados.map(({ linha, index, produto }) => {
            const decisao = reajustes[index];
            if (!decisao || !produto) return null;
            return (
              <div key={index} className="space-y-2 p-3">
                <p className="text-sm font-medium text-foreground">
                  {produto.produto_nome} — {produto.nome}
                </p>
                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                  <span>
                    Custo: {formatCurrency(produto.custo)} → {formatCurrency(linha.custoUnitario)}
                  </span>
                  <span>Preço atual: {formatCurrency(produto.preco_venda)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={decisao.usarSugestao ? "default" : "outline"}
                      onClick={() =>
                        setReajustes((prev) => ({ ...prev, [index]: { ...decisao, usarSugestao: true } }))
                      }
                    >
                      Usar sugestão
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={!decisao.usarSugestao ? "default" : "outline"}
                      onClick={() =>
                        setReajustes((prev) => ({ ...prev, [index]: { ...decisao, usarSugestao: false } }))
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
                          setReajustes((prev) => ({ ...prev, [index]: { ...decisao, precoSugerido: v } }))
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

  if (subView === "fornecedor") {
    return (
      <FornecedorRapidoForm
        nomeInicial={dados.fornecedorNome}
        cnpjCpfInicial={dados.fornecedorCnpjCpf}
        onCancelar={() => setSubView("conferencia")}
        onCreated={(id, nome) => {
          setFornecedoresLista((prev) => [...prev, { id, nome, cnpj_cpf: null, telefone: null, email: null, ativo: true }]);
          setFornecedorId(id);
          setSubView("conferencia");
        }}
      />
    );
  }

  if (subView === "produto" && produtoRapidoIndex !== null) {
    return (
      <ProdutoRapidoForm
        categorias={categorias}
        marcas={marcas}
        linhas={linhasTaxonomia}
        nomeInicial={linhas[produtoRapidoIndex]?.descricaoFornecedor ?? ""}
        custoInicial={linhas[produtoRapidoIndex]?.custoUnitario ?? 0}
        eanInicial={dados.itens[produtoRapidoIndex]?.ean ?? null}
        onCancelar={() => {
          setSubView("conferencia");
          setProdutoRapidoIndex(null);
        }}
        onCreated={(varianteId, nome, codigoInterno, custo) => {
          setProdutosLista((prev) => [
            ...prev,
            { id: varianteId, nome, produto_nome: nome, codigo_interno: codigoInterno, custo, preco_venda: 0 },
          ]);
          updateLinha(produtoRapidoIndex, { varianteId });
          setProdutoRapidoIndex(null);
          setSubView("conferencia");
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>Fornecedor</Label>
        <div className="flex gap-2">
          <Select value={fornecedorId} onValueChange={(v) => v && setFornecedorId(v)}>
            <SelectTrigger className="w-full">
              <SelectValue>
                {() =>
                  fornecedoresLista.find((f) => f.id === fornecedorId)?.nome ??
                  `Selecione (sugestão: ${dados.fornecedorNome})`
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {fornecedoresLista.map((f) => (
                <SelectItem key={f.id} value={f.id}>
                  {f.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Cadastrar fornecedor"
            onClick={() => setSubView("fornecedor")}
          >
            <Plus className="size-4" />
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Itens ({linhas.length})</Label>
          {totalSemMatch > 0 && !carregandoMatch && (
            <span className="flex items-center gap-1 text-xs text-destructive">
              <AlertTriangle className="size-3.5" />
              {totalSemMatch} sem produto correspondente
            </span>
          )}
        </div>
        {linhas.length > 1 && (
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={filtroLinhas}
              onChange={(e) => setFiltroLinhas(e.target.value)}
              placeholder="Filtrar itens por nome do produto"
              className="pl-8"
            />
          </div>
        )}
        <div className="divide-y divide-border rounded-lg border border-border">
          {linhasExibidas.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              Nenhum item bate com o filtro.
            </p>
          ) : (
          linhasExibidas.map(({ linha, index }) => (
            <div
              key={index}
              className={`space-y-2 p-2.5 ${!linha.varianteId && !carregandoMatch ? "bg-destructive/5" : ""}`}
            >
              <p className="text-sm text-foreground">
                {linha.descricaoFornecedor}
                {linha.codigoFornecedor && (
                  <span className="ml-1.5 text-xs text-muted-foreground">
                    (cód. fornecedor: {linha.codigoFornecedor})
                  </span>
                )}
              </p>
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <Autocomplete
                    items={produtosLista}
                    value={linha.varianteId}
                    onChange={(id) => updateLinha(index, { varianteId: id })}
                    getId={(p) => p.id}
                    getLabel={(p) => `${p.produto_nome} — ${p.nome}`}
                    getSublabel={(p) => p.codigo_interno}
                    placeholder={carregandoMatch ? "Buscando correspondência..." : "Buscar produto"}
                  />
                </div>
                <IntegerInput
                  min={1}
                  value={linha.quantidade}
                  onChange={(v) => updateLinha(index, { quantidade: v || 1 })}
                  className="w-16"
                />
                <div className="w-28">
                  <CurrencyInput
                    value={linha.custoUnitario}
                    onChange={(v) => updateLinha(index, { custoUnitario: v })}
                  />
                </div>
              </div>
              {!carregandoMatch && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    setProdutoRapidoIndex(index);
                    setSubView("produto");
                  }}
                >
                  <Plus className="size-3.5" />
                  {linha.varianteId ? "Produto errado? Cadastrar novo" : "Cadastrar produto"}
                </Button>
              )}
            </div>
          ))
          )}
        </div>
      </div>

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
        </div>
      )}

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label>Frete (opcional)</Label>
          <CurrencyInput value={valorFrete} onChange={setValorFrete} />
          {dados.valorFrete > 0 && (
            <p className="text-xs text-muted-foreground">Detectado na nota — confira se bate.</p>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Observação (opcional)</Label>
        <Input
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          placeholder={dados.numeroDocumento ? `Documento ${dados.numeroDocumento}` : undefined}
        />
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
          <span>Total da nota</span>
          <span>{formatCurrency(total)}</span>
        </div>
      </div>

      <Button onClick={handleConfirmar} disabled={submitting || carregandoMatch} className="w-full">
        {submitting ? "Salvando..." : "Importar compra (rascunho)"}
      </Button>
    </div>
  );
}

export function ImportarCompraDialog({
  fornecedores,
  produtos,
  categorias,
  marcas,
  linhas,
  contas,
  margemPadrao,
}: {
  fornecedores: Fornecedor[];
  produtos: ProdutoCompra[];
  categorias: Categoria[];
  marcas: Marca[];
  linhas: Linha[];
  contas: ContaCompra[];
  margemPadrao: number;
}) {
  const [open, setOpen] = useState(false);
  const [dados, setDados] = useState<CompraImportada | null>(null);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) setDados(null);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          <Button variant="outline" className="gap-1.5">
            <FileUp className="size-4" />
            Importar compra
          </Button>
        }
      />
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileUp className="size-4" />
            Importar compra
          </DialogTitle>
        </DialogHeader>
        {!open ? null : dados ? (
          <ConferenciaStep
            dados={dados}
            fornecedores={fornecedores}
            produtos={produtos}
            categorias={categorias}
            marcas={marcas}
            linhasTaxonomia={linhas}
            contas={contas}
            margemPadrao={margemPadrao}
            onDone={() => handleOpenChange(false)}
          />
        ) : (
          <UploadStep onExtraido={setDados} />
        )}
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus, Trash2, CreditCard, User, X, UserPlus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AutorizacaoDescontoDialog } from "@/components/pdv/autorizacao-desconto-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { CnpjCpfInput } from "@/components/ui/cnpj-cpf-input";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { finalizarVenda } from "@/server/actions/pdv/vendas";
import { createClienteRapido } from "@/server/actions/clientes/clientes";
import {
  clienteRapidoSchema,
  type ClienteRapidoFormValues,
} from "@/modules/clientes/schemas";
import { modalidadeLabels } from "@/modules/financeiro/types";
import { PARCELAS, labelParcela } from "@/modules/produtos/parcelas";
import type { CartItem, ClientePdv, FormaPagamento } from "@/modules/pdv/types";
import type { OperadoraCartao, OperadoraModalidadeTipo } from "@/modules/financeiro/types";

type TipoPagamento = "a_vista" | "parcelado";

type ModalidadeOpcao = {
  id: string;
  label: string;
  taxaPercentual: number;
  tipo: OperadoraModalidadeTipo;
  parcelas: number;
};

function montarOpcoesModalidade(operadoras: OperadoraCartao[]): ModalidadeOpcao[] {
  const opcoes: ModalidadeOpcao[] = [];
  for (const operadora of operadoras) {
    if (!operadora.ativo) continue;
    for (const m of operadora.operadora_modalidades) {
      if (!m.ativo) continue;
      const parcelasLabel = m.modalidade === "credito_parcelado" ? ` ${m.parcelas}x` : "";
      opcoes.push({
        id: m.id,
        label: `${operadora.nome} — ${modalidadeLabels[m.modalidade]}${parcelasLabel} (taxa ${m.taxa_percentual}%)`,
        taxaPercentual: m.taxa_percentual,
        tipo: m.modalidade,
        parcelas: m.parcelas,
      });
    }
  }
  return opcoes;
}

// Não tem vínculo direto no banco entre forma de pagamento e tipo de
// modalidade — "Boleto"/"débito"/"crédito" no nome é a única pista que
// temos pra não listar, por exemplo, Boleto quando a forma é Cartão.
function tiposModalidadeEsperados(nomeForma: string | undefined): OperadoraModalidadeTipo[] | null {
  if (!nomeForma) return null;
  const n = nomeForma.toLowerCase();
  if (n.includes("boleto")) return ["boleto"];
  if (n.includes("débito") || n.includes("debito")) return ["debito"];
  if (n.includes("crédito") || n.includes("credito")) return ["credito_vista", "credito_parcelado"];
  return null;
}

function modalidadeCombinaComParcela(opcao: ModalidadeOpcao, quantidadeParcelas: number) {
  if (opcao.tipo === "credito_vista") return quantidadeParcelas === 1;
  if (opcao.tipo === "credito_parcelado") return opcao.parcelas === quantidadeParcelas;
  return true;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

type PaymentLine = {
  id: string;
  forma_pagamento_id: string;
  valor: number;
  operadora_modalidade_id?: string;
  vencimento?: string;
};

// À vista cobra o preço Pix/Dinheiro; parcelado cobra o preço daquela
// quantidade de parcelas (cadastrado no produto) — preços diferentes,
// não é só dividir o valor à vista em N vezes.
function precoItem(produto: CartItem["produto"], tipoPagamento: TipoPagamento, parcela: number) {
  if (tipoPagamento === "a_vista") return produto.preco_venda;
  return produto.precos_parcelados[String(parcela)] ?? 0;
}

function calcularSubtotal(items: CartItem[], tipoPagamento: TipoPagamento, parcela: number) {
  return items.reduce((sum, i) => sum + precoItem(i.produto, tipoPagamento, parcela) * i.quantidade, 0);
}

// Divide igual entre as N parcelas, com o resto do arredondamento na
// última — mesma regra já usada no parcelamento de compras.
function splitParcelas(total: number, n: number) {
  const base = Math.floor((total / n) * 100) / 100;
  const resto = Math.round((total - base * n) * 100) / 100;
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? Math.round((base + resto) * 100) / 100 : base));
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

// Mesmo dia do mês, meses adiante (ex.: 07/12 -> 07/01 -> 07/02) — não é
// soma fixa de 30 dias, que vai derivando o dia conforme o mês.
function addMonths(iso: string, meses: number) {
  const d = new Date(iso + "T00:00:00");
  d.setMonth(d.getMonth() + meses);
  return d.toISOString().slice(0, 10);
}

function NovoClienteForm({
  onCreated,
  onCancel,
}: {
  onCreated: (cliente: ClientePdv) => void;
  onCancel: () => void;
}) {
  const form = useForm<ClienteRapidoFormValues>({
    resolver: zodResolver(clienteRapidoSchema),
    defaultValues: { full_name: "", cpf_cnpj: "", phone: "", email: "", data_nascimento: "" },
  });

  async function onSubmit(values: ClienteRapidoFormValues) {
    try {
      const cliente = await createClienteRapido(values);
      toast.success("Cliente cadastrado.");
      onCreated({ id: cliente.id, full_name: cliente.full_name, cpf_cnpj: values.cpf_cnpj || null });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível cadastrar o cliente.");
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-2 rounded-lg border border-border p-3"
      >
        <FormField
          control={form.control}
          name="full_name"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-xs">Nome</FormLabel>
              <FormControl>
                <Input placeholder="Maria Silva" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="grid grid-cols-2 gap-2">
          <FormField
            control={form.control}
            name="cpf_cnpj"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">CPF</FormLabel>
                <FormControl>
                  <CnpjCpfInput placeholder="000.000.000-00" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="phone"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">Telefone</FormLabel>
                <FormControl>
                  <PhoneInput placeholder="(00) 00000-0000" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">E-mail</FormLabel>
                <FormControl>
                  <Input type="email" placeholder="maria@email.com" {...field} />
                </FormControl>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="data_nascimento"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">Nascimento</FormLabel>
                <FormControl>
                  <Input type="date" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        {form.formState.errors.email && (
          <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
        )}
        <div className="flex gap-2 pt-1">
          <Button type="button" variant="ghost" size="sm" className="flex-1" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" size="sm" className="flex-1" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? "Salvando..." : "Confirmar cadastro"}
          </Button>
        </div>
      </form>
    </Form>
  );
}

function ClientePicker({
  clientes,
  clienteId,
  onChange,
}: {
  clientes: ClientePdv[];
  clienteId: string | null;
  onChange: (id: string | null) => void;
}) {
  const [term, setTerm] = useState("");
  const [cadastrando, setCadastrando] = useState(false);
  const [novosClientes, setNovosClientes] = useState<ClientePdv[]>([]);

  const todosClientes = useMemo(() => [...novosClientes, ...clientes], [novosClientes, clientes]);
  const selecionado = todosClientes.find((c) => c.id === clienteId);

  const matches = useMemo(() => {
    const t = term.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    if (!t) return [];
    return todosClientes
      .filter(
        (c) =>
          c.full_name.toLowerCase().includes(t) ||
          (digits && (c.cpf_cnpj ?? "").replace(/\D/g, "").includes(digits)),
      )
      .slice(0, 5);
  }, [todosClientes, term]);

  if (selecionado) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
        <span className="flex items-center gap-1.5 text-foreground">
          <User className="size-3.5" />
          {selecionado.full_name}
        </span>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="text-muted-foreground hover:text-destructive"
          aria-label="Remover cliente"
        >
          <X className="size-3.5" />
        </button>
      </div>
    );
  }

  if (cadastrando) {
    return (
      <NovoClienteForm
        onCancel={() => setCadastrando(false)}
        onCreated={(cliente) => {
          setNovosClientes((prev) => [cliente, ...prev]);
          onChange(cliente.id);
          setCadastrando(false);
        }}
      />
    );
  }

  return (
    <div className="flex items-start gap-2">
      <div className="relative flex-1">
        <Input
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Nome ou CPF (opcional)"
        />
        {matches.length > 0 && (
          <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-md">
            {matches.map((cliente) => (
              <button
                key={cliente.id}
                type="button"
                onClick={() => {
                  onChange(cliente.id);
                  setTerm("");
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <span>{cliente.full_name}</span>
                {cliente.cpf_cnpj && (
                  <span className="text-xs text-muted-foreground">{cliente.cpf_cnpj}</span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Cadastrar novo cliente"
        onClick={() => setCadastrando(true)}
      >
        <UserPlus className="size-4" />
      </Button>
    </div>
  );
}

function PaymentForm({
  items,
  desconto,
  formasPagamento,
  operadoras,
  clientes,
  onSuccess,
}: {
  items: CartItem[];
  desconto: number;
  formasPagamento: FormaPagamento[];
  operadoras: OperadoraCartao[];
  clientes: ClientePdv[];
  onSuccess: () => void;
}) {
  const router = useRouter();
  const [tipoPagamento, setTipoPagamento] = useState<TipoPagamento>("a_vista");
  const [quantidadeParcelas, setQuantidadeParcelas] = useState(1);
  const subtotal = calcularSubtotal(items, tipoPagamento, quantidadeParcelas);
  const total = Math.max(subtotal - desconto, 0);
  const opcoesModalidade = useMemo(() => montarOpcoesModalidade(operadoras), [operadoras]);
  const formasSemOperadora = useMemo(
    () => formasPagamento.filter((f) => !f.usa_operadora),
    [formasPagamento],
  );

  const [lines, setLines] = useState<PaymentLine[]>(() => [
    { id: crypto.randomUUID(), forma_pagamento_id: formasPagamento[0]?.id ?? "", valor: total },
  ]);
  const [clienteId, setClienteId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pedindoAutorizacao, setPedindoAutorizacao] = useState(false);

  const alocado = lines.reduce((sum, l) => sum + l.valor, 0);
  const restante = Math.round((total - alocado) * 100) / 100;

  function gerarLinhasParceladas(n: number, totalAlvo: number) {
    const hoje = todayIso();
    setLines(
      splitParcelas(totalAlvo, n).map((valor, i) => ({
        id: crypto.randomUUID(),
        forma_pagamento_id: formasSemOperadora[0]?.id ?? "",
        valor,
        vencimento: i === 0 ? hoje : "",
      })),
    );
  }

  function aplicarTipoPagamento(tipo: TipoPagamento) {
    setTipoPagamento(tipo);
    const novoTotal = Math.max(calcularSubtotal(items, tipo, quantidadeParcelas) - desconto, 0);
    if (tipo === "a_vista") {
      setLines([{ id: crypto.randomUUID(), forma_pagamento_id: formasPagamento[0]?.id ?? "", valor: novoTotal }]);
    } else {
      gerarLinhasParceladas(quantidadeParcelas, novoTotal);
    }
  }

  function aplicarQuantidadeParcelas(n: number) {
    setQuantidadeParcelas(n);
    const novoTotal = Math.max(calcularSubtotal(items, "parcelado", n) - desconto, 0);
    gerarLinhasParceladas(n, novoTotal);
  }

  function preencherDatas() {
    setLines((prev) => {
      const base = prev[0]?.vencimento || todayIso();
      return prev.map((l, i) => (i === 0 ? { ...l, vencimento: base } : { ...l, vencimento: addMonths(base, i) }));
    });
  }

  function addLine() {
    setLines((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        forma_pagamento_id: formasPagamento[0]?.id ?? "",
        valor: Math.max(restante, 0),
      },
    ]);
  }

  function removeLine(id: string) {
    setLines((prev) => prev.filter((l) => l.id !== id));
  }

  function updateLine(id: string, patch: Partial<PaymentLine>) {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }

  // Cartão (usa_operadora) já tem seu próprio parcelamento via modalidade da
  // operadora, com recebível no prazo dela — nada de data manual nem de
  // dividir em N linhas. Trocar pra uma forma de cartão nessas condições
  // junta tudo numa linha só, com o valor total.
  function handleFormaChange(lineId: string, formaId: string) {
    const novaForma = formasPagamento.find((f) => f.id === formaId);
    if (tipoPagamento === "parcelado" && novaForma?.usa_operadora) {
      setLines([{ id: crypto.randomUUID(), forma_pagamento_id: formaId, valor: total }]);
      return;
    }
    updateLine(lineId, { forma_pagamento_id: formaId, operadora_modalidade_id: undefined });
  }

  const linhaCartaoSemModalidade = lines.some(
    (l) => formasPagamento.find((f) => f.id === l.forma_pagamento_id)?.usa_operadora && !l.operadora_modalidade_id,
  );
  const itemSemPrecoParcelado =
    tipoPagamento === "parcelado" &&
    items.find((i) => !(i.produto.precos_parcelados[String(quantidadeParcelas)] > 0));
  const parcelaSemData =
    tipoPagamento === "parcelado" &&
    lines.some((l) => !formasPagamento.find((f) => f.id === l.forma_pagamento_id)?.usa_operadora && !l.vencimento);

  function montarPayload(autorizacaoId?: string) {
    return {
      itens: items.map((i) => ({ variante_id: i.produto.id, quantidade: i.quantidade })),
      pagamentos: lines.map((l) => {
        const forma = formasPagamento.find((f) => f.id === l.forma_pagamento_id);
        return {
          forma_pagamento_id: l.forma_pagamento_id,
          valor: l.valor,
          operadora_modalidade_id: l.operadora_modalidade_id,
          vencimento: tipoPagamento === "parcelado" && !forma?.usa_operadora ? l.vencimento : undefined,
        };
      }),
      desconto,
      clienteId: clienteId ?? undefined,
      autorizacaoId,
      tipoPagamento,
      parcela: tipoPagamento === "parcelado" ? quantidadeParcelas : undefined,
    };
  }

  async function handleFinalizar(autorizacaoId?: string) {
    if (linhaCartaoSemModalidade) {
      toast.error("Selecione a operadora/modalidade do cartão em todas as linhas de cartão.");
      return;
    }
    if (itemSemPrecoParcelado) {
      toast.error(
        `"${itemSemPrecoParcelado.produto.nome}" não tem preço configurado pra ${labelParcela(quantidadeParcelas)}.`,
      );
      return;
    }
    if (parcelaSemData) {
      toast.error("Informe a data de vencimento de todas as parcelas.");
      return;
    }
    setSubmitting(true);
    try {
      await finalizarVenda(montarPayload(autorizacaoId));
      toast.success("Venda finalizada.");
      onSuccess();
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível finalizar a venda.";
      if (message.includes("Peça autorização")) {
        setPedindoAutorizacao(true);
      } else {
        toast.error(message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label>Cliente</Label>
        <ClientePicker clientes={clientes} clienteId={clienteId} onChange={setClienteId} />
      </div>

      <div className="space-y-1.5">
        <Label>Tipo de pagamento</Label>
        <div className="flex gap-1">
          <Button
            type="button"
            size="sm"
            variant={tipoPagamento === "a_vista" ? "default" : "outline"}
            onClick={() => aplicarTipoPagamento("a_vista")}
          >
            À vista
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tipoPagamento === "parcelado" ? "default" : "outline"}
            onClick={() => aplicarTipoPagamento("parcelado")}
          >
            Parcelado
          </Button>
        </div>
      </div>

      {tipoPagamento === "parcelado" && (
        <div className="flex items-start gap-2">
          <div className="flex-1 space-y-1.5">
            <Label className="block h-5 leading-5">Quantidade de parcelas</Label>
            <Select
              value={String(quantidadeParcelas)}
              onValueChange={(value) => value && aplicarQuantidadeParcelas(Number(value))}
            >
              <SelectTrigger className="w-full">
                <SelectValue>{() => labelParcela(quantidadeParcelas)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {PARCELAS.map((p) => (
                  <SelectItem key={p} value={String(p)}>
                    {labelParcela(p)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="block h-5 leading-5" aria-hidden>
              &nbsp;
            </Label>
            <Button type="button" variant="outline" size="sm" onClick={preencherDatas}>
              Preencher datas
            </Button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
        <span className="text-muted-foreground">Total a pagar</span>
        <span className="font-semibold text-foreground">{formatCurrency(total)}</span>
      </div>

      {lines.map((line) => {
        const forma = formasPagamento.find((f) => f.id === line.forma_pagamento_id);
        const modalidadeSelecionada = opcoesModalidade.find((o) => o.id === line.operadora_modalidade_id);
        const tiposEsperados = tiposModalidadeEsperados(forma?.nome);
        const opcoesParaLinha = opcoesModalidade.filter((opcao) => {
          if (tiposEsperados && !tiposEsperados.includes(opcao.tipo)) return false;
          if (tipoPagamento === "parcelado" && !modalidadeCombinaComParcela(opcao, quantidadeParcelas)) return false;
          return true;
        });
        return (
          <div key={line.id} className="space-y-1.5">
            <div className="flex items-start gap-2">
              <div className="flex-1 space-y-1.5">
                <Label className="block h-5 leading-5">Forma de pagamento</Label>
                <Select
                  value={line.forma_pagamento_id}
                  onValueChange={(value) => value && handleFormaChange(line.id, value)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>{() => forma?.nome ?? "Selecione"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {formasPagamento.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="w-32 space-y-1.5">
                <Label className="block h-5 leading-5">Valor</Label>
                <CurrencyInput value={line.valor} onChange={(valor) => updateLine(line.id, { valor })} />
              </div>
              {lines.length > 1 && tipoPagamento === "a_vista" && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remover forma de pagamento"
                  className="mt-7"
                  onClick={() => removeLine(line.id)}
                >
                  <Trash2 className="size-3.5 text-destructive" />
                </Button>
              )}
            </div>

            {tipoPagamento === "parcelado" && !forma?.usa_operadora && (
              <div className="space-y-1.5">
                <Label className="block h-5 leading-5">Vencimento</Label>
                <Input
                  type="date"
                  value={line.vencimento ?? ""}
                  onChange={(e) => updateLine(line.id, { vencimento: e.target.value })}
                />
              </div>
            )}

            {forma?.usa_operadora && (
              <div className="space-y-1">
                <Select
                  value={line.operadora_modalidade_id ?? ""}
                  onValueChange={(value) => value && updateLine(line.id, { operadora_modalidade_id: value })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {() => modalidadeSelecionada?.label ?? "Selecione a operadora/modalidade"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {opcoesParaLinha.map((opcao) => (
                      <SelectItem key={opcao.id} value={opcao.id}>
                        {opcao.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {modalidadeSelecionada && (
                  <p className="text-xs text-muted-foreground">
                    Valor líquido estimado:{" "}
                    {formatCurrency(line.valor * (1 - modalidadeSelecionada.taxaPercentual / 100))}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}

      {tipoPagamento === "a_vista" && (
        <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={addLine}>
          <Plus className="size-3.5" />
          Dividir pagamento
        </Button>
      )}

      <div className="flex items-center justify-between border-t border-border pt-3 text-sm">
        <span className="text-muted-foreground">Restante</span>
        <span className={restante === 0 ? "text-foreground" : "font-medium text-destructive"}>
          {formatCurrency(restante)}
        </span>
      </div>

      <Button
        type="button"
        className="w-full"
        disabled={
          restante !== 0 ||
          submitting ||
          items.length === 0 ||
          linhaCartaoSemModalidade ||
          Boolean(itemSemPrecoParcelado) ||
          parcelaSemData
        }
        onClick={() => handleFinalizar()}
      >
        {submitting ? "Finalizando..." : "Finalizar venda"}
      </Button>

      <AutorizacaoDescontoDialog
        open={pedindoAutorizacao}
        onOpenChange={setPedindoAutorizacao}
        onAutorizado={(autorizacaoId) => {
          setPedindoAutorizacao(false);
          handleFinalizar(autorizacaoId);
        }}
      />
    </div>
  );
}

export function PaymentDialog({
  open,
  onOpenChange,
  items,
  desconto,
  formasPagamento,
  operadoras,
  clientes,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: CartItem[];
  desconto: number;
  formasPagamento: FormaPagamento[];
  operadoras: OperadoraCartao[];
  clientes: ClientePdv[];
  onSuccess: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CreditCard className="size-4" />
            Pagamento
          </DialogTitle>
        </DialogHeader>

        {open && (
          <PaymentForm
            items={items}
            desconto={desconto}
            formasPagamento={formasPagamento}
            operadoras={operadoras}
            clientes={clientes}
            onSuccess={onSuccess}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

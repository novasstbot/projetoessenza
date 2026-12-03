"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { createProduto } from "@/server/actions/produtos/products";
import { createMarca } from "@/server/actions/produtos/taxonomies";
import { produtoRapidoSchema, type ProdutoRapidoFormValues } from "@/modules/produtos/schemas";
import type { Categoria, Linha, Marca } from "@/modules/produtos/types";

const NONE = "none";

// Versão enxuta de ProductForm (src/components/produtos/product-form.tsx)
// pra uso dentro do fluxo de importação de compra: mesma action e schema,
// mas com valores iniciais vindos do item importado e callback em vez de
// navegar pra /produtos/[id] — o fluxo continua na tela de importação.
export function ProdutoRapidoModal({
  open,
  onOpenChange,
  categorias,
  marcas,
  linhas,
  nomeInicial,
  custoInicial,
  eanInicial,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categorias: Categoria[];
  marcas: Marca[];
  linhas: Linha[];
  nomeInicial: string;
  custoInicial: number;
  eanInicial: string | null;
  onCreated: (varianteId: string, nome: string, codigoInterno: string, custo: number) => void;
}) {
  const [marcasCriadas, setMarcasCriadas] = useState<Marca[]>([]);
  const marcasExibidas = [...marcas, ...marcasCriadas];
  const [criandoMarca, setCriandoMarca] = useState(false);
  const [novaMarcaNome, setNovaMarcaNome] = useState("");
  const [salvandoMarca, setSalvandoMarca] = useState(false);

  const form = useForm<ProdutoRapidoFormValues>({
    resolver: zodResolver(produtoRapidoSchema),
    defaultValues: {
      nome: nomeInicial,
      descricao: "",
      fabricante: "",
      categoria_id: "",
      marca_id: "",
      linha_id: "",
      codigo_interno: "",
      codigo_ean: eanInicial ?? "",
      custo: custoInicial,
      preco_venda: 0,
      estoque_minimo: 0,
      validade: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        nome: nomeInicial,
        descricao: "",
        fabricante: "",
        categoria_id: "",
        marca_id: "",
        linha_id: "",
        codigo_interno: "",
        codigo_ean: eanInicial ?? "",
        custo: custoInicial,
        preco_venda: 0,
        estoque_minimo: 0,
        validade: "",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, nomeInicial, custoInicial, eanInicial]);

  async function handleCriarMarca() {
    if (novaMarcaNome.trim().length < 2) {
      toast.error("Informe o nome da marca.");
      return;
    }
    setSalvandoMarca(true);
    try {
      const id = await createMarca({ nome: novaMarcaNome.trim() });
      setMarcasCriadas((prev) => [...prev, { id, nome: novaMarcaNome.trim() }]);
      form.setValue("marca_id", id);
      setNovaMarcaNome("");
      setCriandoMarca(false);
      toast.success("Marca criada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar a marca.");
    } finally {
      setSalvandoMarca(false);
    }
  }

  async function onSubmit(values: ProdutoRapidoFormValues) {
    try {
      const varianteId = await createProduto(values);
      toast.success("Produto criado.");
      onCreated(varianteId, values.nome, values.codigo_interno, values.custo);
      onOpenChange(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível salvar.";
      if (message.includes("código interno")) {
        form.setError("codigo_interno", { message });
      } else if (message.includes("código de barras")) {
        form.setError("codigo_ean", { message });
      } else {
        toast.error(message);
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Cadastrar produto</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="nome"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nome do produto</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="codigo_interno"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Código interno</FormLabel>
                    <FormControl>
                      <Input placeholder="ESS-0001" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="codigo_ean"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Código de barras (EAN)</FormLabel>
                    <FormControl>
                      <Input placeholder="7891234567890" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-3 gap-4">
              <FormField
                control={form.control}
                name="categoria_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Categoria</FormLabel>
                    <Select
                      value={field.value || NONE}
                      onValueChange={(value) => field.onChange(value === NONE ? "" : value)}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {() => categorias.find((c) => c.id === field.value)?.nome ?? "Nenhuma"}
                          </SelectValue>
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value={NONE}>Nenhuma</SelectItem>
                        {categorias.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.nome}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="marca_id"
                render={({ field }) => (
                  <FormItem>
                    <div className="flex items-center justify-between">
                      <FormLabel>Marca</FormLabel>
                      <button
                        type="button"
                        aria-label="Cadastrar marca"
                        onClick={() => setCriandoMarca((v) => !v)}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <Plus className="size-3.5" />
                      </button>
                    </div>
                    {criandoMarca ? (
                      <div className="flex gap-1">
                        <Input
                          value={novaMarcaNome}
                          onChange={(e) => setNovaMarcaNome(e.target.value)}
                          placeholder="Nome da marca"
                          className="h-8"
                          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleCriarMarca())}
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={salvandoMarca}
                          onClick={handleCriarMarca}
                        >
                          OK
                        </Button>
                      </div>
                    ) : (
                      <Select
                        value={field.value || NONE}
                        onValueChange={(value) => field.onChange(value === NONE ? "" : value)}
                      >
                        <FormControl>
                          <SelectTrigger className="w-full">
                            <SelectValue>
                              {() => marcasExibidas.find((m) => m.id === field.value)?.nome ?? "Nenhuma"}
                            </SelectValue>
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value={NONE}>Nenhuma</SelectItem>
                          {marcasExibidas.map((m) => (
                            <SelectItem key={m.id} value={m.id}>
                              {m.nome}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="linha_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Linha</FormLabel>
                    <Select
                      value={field.value || NONE}
                      onValueChange={(value) => field.onChange(value === NONE ? "" : value)}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {() => linhas.find((l) => l.id === field.value)?.nome ?? "Nenhuma"}
                          </SelectValue>
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value={NONE}>Nenhuma</SelectItem>
                        {linhas.map((l) => (
                          <SelectItem key={l.id} value={l.id}>
                            {l.nome}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="custo"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Custo (R$)</FormLabel>
                    <FormControl>
                      <CurrencyInput value={field.value} onChange={field.onChange} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="preco_venda"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Preço de venda (R$)</FormLabel>
                    <FormControl>
                      <CurrencyInput value={field.value} onChange={field.onChange} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "Salvando..." : "Criar produto"}
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

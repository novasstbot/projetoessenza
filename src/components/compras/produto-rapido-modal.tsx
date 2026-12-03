"use client";

import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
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
                    <FormLabel>Marca</FormLabel>
                    <Select
                      value={field.value || NONE}
                      onValueChange={(value) => field.onChange(value === NONE ? "" : value)}
                    >
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {() => marcas.find((m) => m.id === field.value)?.nome ?? "Nenhuma"}
                          </SelectValue>
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value={NONE}>Nenhuma</SelectItem>
                        {marcas.map((m) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.nome}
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

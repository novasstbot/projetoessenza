import { z } from "zod";

export const abrirCaixaSchema = z.object({
  valor_abertura: z.number().min(0, "Informe o valor inicial do caixa"),
});
export type AbrirCaixaFormValues = z.infer<typeof abrirCaixaSchema>;

export const pagamentoSchema = z.object({
  forma_pagamento_id: z.string().uuid(),
  valor: z.number().positive(),
  operadora_modalidade_id: z.string().uuid().optional(),
  vencimento: z.string().optional(),
});

export const finalizarVendaSchema = z.object({
  itens: z
    .array(
      z.object({
        variante_id: z.string().uuid(),
        quantidade: z.number().int().positive(),
      }),
    )
    .min(1, "Adicione ao menos um produto"),
  pagamentos: z.array(pagamentoSchema).min(1, "Informe ao menos uma forma de pagamento"),
  desconto: z.number().min(0).default(0),
  clienteId: z.string().uuid().optional(),
  autorizacaoId: z.string().uuid().optional(),
  tipoPagamento: z.enum(["a_vista", "parcelado"]).default("a_vista"),
  parcela: z.number().int().min(1).max(10).optional(),
});
export type FinalizarVendaValues = z.infer<typeof finalizarVendaSchema>;

export const cancelarVendaSchema = z.object({
  motivo: z.string().min(3, "Descreva o motivo"),
  codigoAutorizacao: z.string().optional(),
  autorizacaoId: z.string().uuid().optional(),
});
export type CancelarVendaValues = z.infer<typeof cancelarVendaSchema>;

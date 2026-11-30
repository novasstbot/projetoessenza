import { z } from "zod";

export const limiteDescontoSchema = z.object({
  limiteTipo: z.enum(["percentual", "valor_fixo"]),
  limiteValor: z.number().min(0, "Informe um valor válido"),
  cotaDiariaTipo: z.enum(["percentual", "valor_fixo"]).optional(),
  cotaDiariaValor: z.number().min(0).optional(),
});
export type LimiteDescontoFormValues = z.infer<typeof limiteDescontoSchema>;

export const dataEspecialDescontoSchema = z.object({
  data: z.string().min(1, "Informe a data"),
  descricao: z.string().min(2, "Descreva a data especial"),
  limiteTipo: z.enum(["percentual", "valor_fixo"]),
  limiteValor: z.number().min(0, "Informe um valor válido"),
});
export type DataEspecialDescontoFormValues = z.infer<typeof dataEspecialDescontoSchema>;

export const autorizarDescontoSchema = z.object({
  userId: z.string().uuid("Selecione quem vai autorizar"),
  password: z.string().min(1, "Informe a senha"),
});
export type AutorizarDescontoFormValues = z.infer<typeof autorizarDescontoSchema>;

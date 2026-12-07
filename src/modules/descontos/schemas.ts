import { z } from "zod";

export const limiteDescontoSchema = z.object({
  limiteTipo: z.enum(["percentual", "valor_fixo"]),
  limiteValor: z.number().min(0, "Informe um valor válido"),
  cotaDiariaTipo: z.enum(["percentual", "valor_fixo"]).optional(),
  cotaDiariaValor: z.number().min(0).optional(),
});
export type LimiteDescontoFormValues = z.infer<typeof limiteDescontoSchema>;

export const dataEspecialDescontoSchema = z
  .object({
    dataInicio: z.string().min(1, "Informe a data de início"),
    dataFim: z.string().min(1, "Informe a data de término"),
    descricao: z.string().min(2, "Descreva a data especial"),
    limiteTipo: z.enum(["percentual", "valor_fixo"]),
    limiteValor: z.number().min(0, "Informe um valor válido"),
  })
  .refine((v) => v.dataFim >= v.dataInicio, {
    message: "A data final não pode ser antes da inicial",
    path: ["dataFim"],
  });
export type DataEspecialDescontoFormValues = z.infer<typeof dataEspecialDescontoSchema>;

export const autorizarDescontoSchema = z.object({
  userId: z.string().uuid("Selecione quem vai autorizar"),
  password: z.string().min(1, "Informe a senha"),
});
export type AutorizarDescontoFormValues = z.infer<typeof autorizarDescontoSchema>;

export type LimiteDescontoTipo = "percentual" | "valor_fixo";

export type LimiteDescontoGeral = {
  id: string;
  limite_tipo: LimiteDescontoTipo;
  limite_valor: number;
  cota_diaria_tipo: LimiteDescontoTipo | null;
  cota_diaria_valor: number | null;
  ativo: boolean;
};

export type LimiteDescontoVendedor = {
  id: string;
  user_id: string;
  limite_tipo: LimiteDescontoTipo;
  limite_valor: number;
  cota_diaria_tipo: LimiteDescontoTipo | null;
  cota_diaria_valor: number | null;
  ativo: boolean;
};

export type DataEspecialDesconto = {
  id: string;
  data_inicio: string;
  data_fim: string;
  descricao: string;
  limite_tipo: LimiteDescontoTipo;
  limite_valor: number;
  ativo: boolean;
};

export const limiteDescontoTipoLabels: Record<LimiteDescontoTipo, string> = {
  percentual: "%",
  valor_fixo: "R$",
};

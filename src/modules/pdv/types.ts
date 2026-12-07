export type FormaPagamento = {
  id: string;
  nome: string;
  usa_operadora: boolean;
};

export type FormaPagamentoConfig = {
  id: string;
  nome: string;
  ativo: boolean;
  usa_operadora: boolean;
  conta_financeira_id: string | null;
};

export type ProdutoPdv = {
  id: string;
  nome: string;
  codigo_interno: string;
  codigo_ean: string | null;
  preco_venda: number;
  precos_parcelados: Record<string, number>;
  quantidade_atual: number;
  imagem_thumb: string | null;
};

export type CartItem = {
  produto: ProdutoPdv;
  quantidade: number;
};

export type ClientePdv = {
  id: string;
  full_name: string;
  cpf_cnpj: string | null;
};

export type ItemVendaCaixa = {
  quantidade: number;
  preco_unitario: number;
  custo_unitario: number;
  subtotal: number;
  produto_variantes: { nome: string } | null;
};

export type PagamentoVendaCaixa = {
  valor: number;
  formas_pagamento: { nome: string } | null;
};

export type VendaCaixa = {
  id: string;
  total: number;
  desconto: number;
  status: "concluida" | "cancelada";
  created_at: string;
  customers: { id: string; full_name: string } | null;
  itens_venda: ItemVendaCaixa[];
  venda_pagamentos: PagamentoVendaCaixa[];
};

export type Caixa = {
  id: string;
  status: "aberto" | "fechado";
  valor_abertura: number;
  saldo_cofre_na_abertura: number | null;
  aberto_em: string;
};

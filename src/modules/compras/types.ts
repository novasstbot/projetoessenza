export type CompraStatus = "rascunho" | "recebida" | "cancelada";

export type Compra = {
  id: string;
  fornecedor_id: string;
  status: CompraStatus;
  observacao: string | null;
  created_at: string;
  recebida_em: string | null;
  valor_frete: number;
  fornecedores: { nome: string } | null;
  itens_compra: { quantidade: number; custo_unitario: number; subtotal: number }[];
};

export type DetalhesCompra = {
  id: string;
  status: CompraStatus;
  observacao: string | null;
  created_at: string;
  recebida_em: string | null;
  forma_pagamento: "a_vista" | "a_prazo";
  vencimento_pagamento: string | null;
  parcelas: number;
  valor_frete: number;
  fornecedores: { nome: string; cnpj_cpf: string | null } | null;
  itens_compra: {
    quantidade: number;
    custo_unitario: number;
    subtotal: number;
    produto_variantes: {
      nome: string;
      codigo_interno: string;
      produtos: { nome: string } | null;
    } | null;
  }[];
};

export type ProdutoCompra = {
  id: string;
  nome: string;
  produto_nome: string;
  codigo_interno: string;
  custo: number;
  preco_venda: number;
};

export type ContaCompra = {
  id: string;
  nome: string;
};

export type ResumoExclusaoCompra = {
  valorFinanceiro: number;
  itens: {
    produtoNome: string;
    quantidadeRemover: number;
    ficariaNegativo: boolean;
  }[];
};

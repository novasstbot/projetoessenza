export type ContaFinanceiraTipo =
  | "caixa_fisico"
  | "cofre"
  | "banco"
  | "pix"
  | "recebiveis_cartao"
  | "transito";

export type ContaFinanceira = {
  id: string;
  nome: string;
  tipo: ContaFinanceiraTipo;
  ativo: boolean;
  banco_nome: string | null;
  agencia: string | null;
  numero_conta: string | null;
  saldo_inicial: number;
  data_saldo_inicial: string | null;
};

export type SangriaDestinoTipo =
  | "cofre"
  | "deposito_bancario"
  | "transito"
  | "retirada_proprietario"
  | "outro";

export const sangriaDestinoLabels: Record<SangriaDestinoTipo, string> = {
  cofre: "Cofre",
  deposito_bancario: "Depósito bancário",
  transito: "Dinheiro em trânsito",
  retirada_proprietario: "Retirada do proprietário",
  outro: "Outro",
};

export type MovimentacaoCategoria =
  | "venda"
  | "suprimento"
  | "sangria"
  | "despesa"
  | "devolucao"
  | "ajuste"
  | "transferencia"
  | "pagamento"
  | "recebimento"
  | "aporte"
  | "retirada_socio"
  | "abertura"
  | "fechamento";

export const movimentacaoCategoriaLabels: Record<MovimentacaoCategoria, string> = {
  venda: "Venda",
  suprimento: "Suprimento",
  sangria: "Sangria",
  despesa: "Despesa",
  devolucao: "Devolução",
  ajuste: "Ajuste",
  transferencia: "Transferência",
  pagamento: "Pagamento",
  recebimento: "Recebimento",
  aporte: "Aporte",
  retirada_socio: "Retirada do proprietário",
  abertura: "Abertura de caixa",
  fechamento: "Fechamento de caixa",
};

export type OperadoraModalidadeTipo =
  | "debito"
  | "credito_vista"
  | "credito_parcelado"
  | "boleto";

export const modalidadeLabels: Record<OperadoraModalidadeTipo, string> = {
  debito: "Débito",
  credito_vista: "Crédito à vista",
  credito_parcelado: "Crédito parcelado",
  boleto: "Boleto",
};

export type OperadoraModalidade = {
  id: string;
  operadora_id: string;
  modalidade: OperadoraModalidadeTipo;
  parcelas: number;
  taxa_percentual: number;
  taxa_antecipacao_percentual: number | null;
  prazo_dias: number;
  conta_destino_id: string | null;
  ativo: boolean;
};

export type OperadoraCartao = {
  id: string;
  nome: string;
  ativo: boolean;
  tipo: "cartao" | "boleto";
  baixa_automatica: boolean;
  operadora_modalidades: OperadoraModalidade[];
};

export type RecebivelCartaoSituacao = "pendente" | "recebido_parcial" | "recebido" | "divergente";

export const recebivelSituacaoLabels: Record<RecebivelCartaoSituacao, string> = {
  pendente: "Pendente",
  recebido_parcial: "Recebido parcial",
  recebido: "Recebido",
  divergente: "Divergente",
};

export type RecebivelCartao = {
  id: string;
  valor_bruto: number;
  taxa_percentual: number;
  valor_liquido: number;
  taxa_antecipacao_percentual: number | null;
  parcelas: number;
  numero_parcela: number;
  data_venda: string;
  data_prevista_recebimento: string;
  data_recebimento: string | null;
  valor_recebido: number;
  antecipado: boolean;
  situacao: RecebivelCartaoSituacao;
  observacao: string | null;
  operadoras_cartao: { nome: string; tipo: "cartao" | "boleto" } | null;
  contas_financeiras: { nome: string } | null;
};

export type MovimentoExtratoConta = {
  id: string;
  tipo: "entrada" | "saida";
  categoria: MovimentacaoCategoria;
  valor: number;
  descricao: string;
  created_at: string;
  venda_id: string | null;
  movimentacao_caixa_id: string | null;
  conta_pagar_id: string | null;
  conta_receber_id: string | null;
  recebivel_cartao_id: string | null;
  transferencia_grupo_id: string | null;
  estorno_de_id: string | null;
  estornada: boolean;
};

export type MovimentacaoCaixaDetalhe = {
  id: string;
  tipo: "entrada" | "saida";
  categoria: MovimentacaoCategoria;
  valor: number;
  descricao: string;
  created_at: string;
  profiles: { full_name: string | null } | null;
  autorizado_por_profile: { full_name: string | null } | null;
  contraparte: string | null;
  estorno_de_id: string | null;
  estornada: boolean;
};

export type ContaPagarStatus = "pendente" | "pago" | "cancelado";

export type ContaPagar = {
  id: string;
  descricao: string;
  categoria: string;
  valor: number;
  vencimento: string;
  status: ContaPagarStatus;
  pago_em: string | null;
  compra_id: string | null;
  conta_financeira_id: string | null;
  compras: { status: "rascunho" | "recebida" | "cancelada" } | null;
  fornecedores: { nome: string } | null;
};

export type ContaReceberStatus = "pendente" | "recebido" | "cancelado";

export type ContaReceber = {
  id: string;
  descricao: string;
  valor: number;
  vencimento: string;
  status: ContaReceberStatus;
  recebido_em: string | null;
  conta_financeira_id: string | null;
  customers: { full_name: string } | null;
};

export type CaixaDetalhe = {
  id: string;
  status: "aberto" | "fechado";
  valor_abertura: number;
  aberto_em: string;
  fechado_em: string | null;
  valor_fechamento_informado: number | null;
  observacao_fechamento: string | null;
  contagem_cedulas: Record<string, number> | null;
};

export type CaixaPeriodo = {
  id: string;
  status: "aberto" | "fechado";
  valor_abertura: number;
  aberto_em: string;
  fechado_em: string | null;
  valor_fechamento_informado: number | null;
  entradas: number;
  saidas: number;
  esperado: number;
  diferenca: number | null;
};

export type CategoriaResumoPeriodo = {
  categoria: MovimentacaoCategoria;
  entradas: number;
  saidas: number;
};

export type MovimentoCaixaPeriodo = {
  caixa_id: string;
  tipo: "entrada" | "saida";
  categoria: MovimentacaoCategoria;
  valor: number;
  created_at: string;
};

export type LancamentoTipo = "pagar" | "receber" | "caixa";
export type LancamentoOrigem = "manual" | "compra" | "cartao" | "boleto" | "caixa";

export const lancamentoTipoLabels: Record<LancamentoTipo, string> = {
  pagar: "A pagar",
  receber: "A receber",
  caixa: "Caixa",
};

export const lancamentoOrigemLabels: Record<LancamentoOrigem, string> = {
  manual: "Manual",
  compra: "Compra",
  cartao: "Cartão",
  boleto: "Boleto",
  caixa: "Caixa",
};

export type LancamentoFinanceiro = {
  id: string;
  tipo: LancamentoTipo;
  origem: LancamentoOrigem;
  descricao: string;
  data: string;
  valor: number;
  statusLabel: string;
  entidadeId: string;
  statusRaw: string;
  descricaoRaw: string;
  categoria: string | null;
  fornecedorId: string | null;
  clienteId: string | null;
  compraId: string | null;
  compraStatus: "rascunho" | "recebida" | "cancelada" | null;
  valorRecebido: number | null;
  taxaAntecipacaoPercentual: number | null;
  contaFinanceiraId: string | null;
};

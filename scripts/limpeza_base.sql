-- Limpeza de dados de teste — operação única, não é migration de schema.
-- Mantém: configurações, produtos/variações/categorias/marcas, fornecedores
-- ZYONE/Palace Parfum, formas de pagamento, operadoras de cartão, perfis,
-- limites de desconto, audit_logs.

begin;

-- 1. Recebíveis de cartão (hoje 0 linhas, mas limpa antes de vendas por segurança)
delete from public.recebiveis_cartao;

-- 2. Lançamentos financeiros e de caixa (vendas, compras, despesas, sangria/suprimento)
delete from public.movimentacoes_financeiras;
delete from public.movimentacoes_caixa;

-- 3. Contas a receber e a pagar — fica tudo zerado
delete from public.contas_receber;
delete from public.contas_pagar;

-- 4. Vendas (cascata: itens_venda, itens_venda_lotes, venda_pagamentos)
delete from public.vendas;

-- 5. Despesas de teste e caixas (inclui o caixa aberto agora)
delete from public.despesas;
delete from public.caixas;

-- 6. Estoque: zera o saldo e remove os lotes; produtos continuam
delete from public.movimentacoes_estoque;
delete from public.lotes_estoque;

-- 7. Compras (cascata: itens_compra)
delete from public.compras;

-- 8. Fornecedor "Aroma" (sem compras/contas vinculadas)
delete from public.fornecedores where nome ilike '%aroma%';

-- 9. Clientes cadastrados
delete from public.customers;

-- 10. Contas financeiras legado (Pix / Recebíveis Cartão) — já inativas e sem referência
delete from public.contas_financeiras where nome in ('Pix', 'Recebíveis Cartão');

-- 11. Tokens de autorização de desconto/cancelamento de teste
delete from public.autorizacoes_desconto;
delete from public.autorizacoes_cancelamento;

commit;

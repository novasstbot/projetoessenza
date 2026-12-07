-- Dois percentuais globais usados no relatório de margem pra calcular a
-- "contribuição" (o que sobra depois de custo + despesas operacionais +
-- provisão tributária, mas ainda antes das despesas fixas) — não é lucro
-- líquido, é a contribuição que cada venda dá antes do rateio fixo.
alter table public.configuracoes_empresa
  add column if not exists custo_operacional_percentual numeric(9, 6) not null default 8,
  add column if not exists provisao_tributaria_percentual numeric(9, 6) not null default 7.278846;

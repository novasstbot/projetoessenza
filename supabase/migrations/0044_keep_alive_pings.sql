-- Tabela usada só pelo cron de "keep-alive" (src/app/api/cron/keep-alive) —
-- evita que o projeto do Supabase (plano free) seja pausado por 7 dias sem
-- atividade. O cron insere e apaga uma linha aqui todo dia; nunca guarda
-- nada de fato. Sem relação com nenhuma outra tabela do sistema.
create table public.keep_alive_pings (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

alter table public.keep_alive_pings enable row level security;
-- Sem policy nenhuma: só a service role (usada pelo cron) acessa, e ela
-- ignora RLS por padrão.

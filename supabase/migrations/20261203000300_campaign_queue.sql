-- =====================================================================
-- Fila de lotes (planilhas) por número: um despachante por sistema envia
-- um lote de cada vez, na ordem de data/hora, com ajustes próprios por lote.
-- Compatível com o código anterior: só acrescenta colunas e afrouxa regras.
-- =====================================================================

-- Horário livre: pode atravessar a meia-noite (ex.: 22:00 até 02:00) ou ser desligado
alter table public.campaigns drop constraint campaigns_check1;
alter table public.campaigns add constraint campaigns_window_check check (window_end <> window_start);

alter table public.campaigns
  add column window_enabled boolean not null default true,
  -- Se o horário de término chegar com leads pendentes: continua no dia seguinte ou encerra o lote
  add column on_overflow text not null default 'continue' check (on_overflow in ('continue', 'stop')),
  -- Pausa em blocos: a cada N envios, pausa entre min e max segundos
  add column batch_size int check (batch_size between 1 and 1000),
  add column batch_pause_min_s int not null default 300 check (batch_pause_min_s between 30 and 7200),
  add column batch_pause_max_s int not null default 600 check (batch_pause_max_s between 30 and 7200),
  add column batch_count int not null default 0,
  -- "digitando…" antes de cada mensagem
  add column typing boolean not null default true,
  add constraint campaigns_batch_pause_check check (batch_pause_max_s >= batch_pause_min_s);

-- Intervalos mais amplos (até 1 h) e limite diário opcional (vazio = sem limite), contado por lote
alter table public.campaigns drop constraint campaigns_min_interval_s_check;
alter table public.campaigns drop constraint campaigns_max_interval_s_check;
alter table public.campaigns drop constraint campaigns_daily_limit_check;
alter table public.campaigns
  add constraint campaigns_min_interval_s_check check (min_interval_s between 5 and 3600),
  add constraint campaigns_max_interval_s_check check (max_interval_s between 5 and 3600),
  add constraint campaigns_daily_limit_check check (daily_limit is null or daily_limit between 1 and 10000),
  alter column daily_limit drop not null;

-- Ordem da fila: lotes ativos por data/hora de início
create index campaigns_queue_idx on public.campaigns (system_id, scheduled_at) where status in ('scheduled', 'running');
-- Envios do dia por lote (limite diário)
create index campaign_recipients_campaign_sent_idx on public.campaign_recipients (campaign_id, last_sent_at);

-- Estado do despachante por número: quando pode sair a próxima mensagem
create table public.campaign_dispatch (
  system_id uuid primary key references public.systems (id) on delete cascade,
  next_at timestamptz,
  current_campaign_id uuid references public.campaigns (id) on delete set null,
  note text,
  updated_at timestamptz not null default now()
);
alter table public.campaign_dispatch enable row level security;
create policy "campaign_dispatch: membros veem" on public.campaign_dispatch
  for select to authenticated using (private.has_system_access(system_id));
alter publication supabase_realtime add table public.campaign_dispatch;

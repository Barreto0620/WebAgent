-- =====================================================================
-- Plantão: analistas avisados no WhatsApp quando o robô passa o lead
-- para um humano (rodízio: um analista por vez, em sequência).
-- Campanhas: intervalo padrão de 8 a 10 minutos entre leads.
-- =====================================================================

create table public.oncall_analysts (
  id uuid primary key default gen_random_uuid(),
  system_id uuid not null references public.systems (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  -- Só dígitos, com DDI (ex.: 5511988887777)
  phone text not null check (phone ~ '^\d{10,15}$'),
  -- Conta no painel (opcional): a conversa já fica em "Meus" para essa pessoa
  user_id uuid references auth.users (id) on delete set null,
  active boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (system_id, phone)
);
create index oncall_analysts_system_idx on public.oncall_analysts (system_id, position);

alter table public.system_settings
  add column oncall_enabled boolean not null default true,
  -- Último analista avisado (o próximo é o seguinte na ordem)
  add column oncall_last_id uuid references public.oncall_analysts (id) on delete set null;

-- Histórico dos avisos (o que foi enviado, para quem, e se chegou)
create table public.oncall_alerts (
  id uuid primary key default gen_random_uuid(),
  system_id uuid not null references public.systems (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete set null,
  analyst_id uuid references public.oncall_analysts (id) on delete set null,
  analyst_name text not null,
  phone text not null,
  reason text not null,
  body text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index oncall_alerts_system_idx on public.oncall_alerts (system_id, created_at desc);

alter table public.oncall_analysts enable row level security;
alter table public.oncall_alerts enable row level security;

create policy "oncall_analysts: membros veem" on public.oncall_analysts
  for select to authenticated using (private.has_system_access(system_id));
create policy "oncall_analysts: supervisor cria" on public.oncall_analysts
  for insert to authenticated with check (private.has_system_access(system_id, 'supervisor'));
create policy "oncall_analysts: supervisor edita" on public.oncall_analysts
  for update to authenticated
  using (private.has_system_access(system_id, 'supervisor'))
  with check (private.has_system_access(system_id, 'supervisor'));
create policy "oncall_analysts: supervisor remove" on public.oncall_analysts
  for delete to authenticated using (private.has_system_access(system_id, 'supervisor'));

create policy "oncall_alerts: membros veem" on public.oncall_alerts
  for select to authenticated using (private.has_system_access(system_id));

/**
 * Escolhe o analista da vez e avança o rodízio numa única transação
 * (dois leads ao mesmo tempo nunca caem no mesmo analista por engano).
 * Só a API (service_role) chama.
 */
create or replace function public.oncall_next(p_system uuid)
returns setof public.oncall_analysts
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_last uuid;
  v_last_pos int;
  v_last_created timestamptz;
  v_pick public.oncall_analysts;
begin
  select oncall_last_id into v_last from public.system_settings where system_id = p_system for update;
  select position, created_at into v_last_pos, v_last_created from public.oncall_analysts where id = v_last;

  select * into v_pick
  from public.oncall_analysts a
  where a.system_id = p_system and a.active
  order by
    -- primeiro quem vem depois do último avisado; depois volta ao começo da lista
    case when v_last_pos is null or (a.position, a.created_at) > (v_last_pos, v_last_created) then 0 else 1 end,
    a.position, a.created_at
  limit 1;

  if v_pick.id is null then
    return;
  end if;
  update public.system_settings set oncall_last_id = v_pick.id where system_id = p_system;
  return next v_pick;
end;
$$;
revoke execute on function public.oncall_next(uuid) from public, anon, authenticated;
grant execute on function public.oncall_next(uuid) to service_role;

-- Robô: mensagem fora do menu vai direto para o plantão (sem "Não entendi… responda com o número")
update public.system_settings
set lead_menu = jsonb_set(
  jsonb_set(lead_menu, '{max_fallbacks}', '0'::jsonb),
  '{fallback_handoff}',
  to_jsonb('Obrigado pela mensagem! 🙌 Um especialista vai continuar seu atendimento por aqui em instantes.'::text)
);
-- Sistemas novos já nascem assim: ajusta o padrão atual da coluna sem reescrever os menus
do $$
declare
  v_expr text;
  v_menu jsonb;
begin
  select pg_get_expr(d.adbin, d.adrelid) into v_expr
  from pg_attrdef d
  join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
  where d.adrelid = 'public.system_settings'::regclass and a.attname = 'lead_menu';
  execute 'select (' || v_expr || ')::jsonb' into v_menu;
  v_menu := jsonb_set(jsonb_set(v_menu, '{max_fallbacks}', '0'::jsonb), '{fallback_handoff}',
    to_jsonb('Obrigado pela mensagem! 🙌 Um especialista vai continuar seu atendimento por aqui em instantes.'::text));
  execute format('alter table public.system_settings alter column lead_menu set default %L::jsonb', v_menu::text);
end;
$$;

-- Campanhas: 8 a 10 minutos entre leads (padrão e lotes ainda não concluídos)
alter table public.campaigns alter column min_interval_s set default 480;
alter table public.campaigns alter column max_interval_s set default 600;
update public.campaigns
set min_interval_s = greatest(min_interval_s, 480),
    max_interval_s = greatest(max_interval_s, 600)
where status in ('draft', 'scheduled', 'running', 'paused');

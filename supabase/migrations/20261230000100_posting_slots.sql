-- =====================================================================
-- Publicações: horários fixos de postagem por sistema.
-- O calendário marca com um X os horários que ainda estão sem conteúdo.
-- Sem linha (ou sem horários) = o sistema não usa horários fixos.
-- =====================================================================
create table if not exists public.posting_slots (
  system_id uuid primary key references public.systems (id) on delete cascade,
  -- "HH:mm" no fuso do sistema
  times text[] not null default '{}'
    check (cardinality(times) <= 12 and (cardinality(times) = 0 or array_to_string(times, ',', '?') ~ '^([01]\d|2[0-3]):[0-5]\d(,([01]\d|2[0-3]):[0-5]\d)*$')),
  -- 0 = domingo ... 6 = sábado
  weekdays smallint[] not null default '{0,1,2,3,4,5,6}'
    check (cardinality(weekdays) between 1 and 7 and weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists posting_slots_updated_at on public.posting_slots;
create trigger posting_slots_updated_at before update on public.posting_slots
  for each row execute function private.set_updated_at();

alter table public.posting_slots enable row level security;
revoke all on public.posting_slots from anon, authenticated;
grant select, insert, update on public.posting_slots to authenticated;
grant all on public.posting_slots to service_role;

drop policy if exists "horários de postagem: membros veem" on public.posting_slots;
create policy "horários de postagem: membros veem" on public.posting_slots
  for select to authenticated using (private.has_system_access(system_id));
drop policy if exists "horários de postagem: supervisor cria" on public.posting_slots;
create policy "horários de postagem: supervisor cria" on public.posting_slots
  for insert to authenticated
  with check (private.has_system_access(system_id, 'supervisor') and updated_by = (select auth.uid()));
drop policy if exists "horários de postagem: supervisor edita" on public.posting_slots;
create policy "horários de postagem: supervisor edita" on public.posting_slots
  for update to authenticated
  using (private.has_system_access(system_id, 'supervisor'))
  with check (private.has_system_access(system_id, 'supervisor') and updated_by = (select auth.uid()));

-- VAR do Boteco já posta sempre nestes três horários
insert into public.posting_slots (system_id, times)
select id, '{12:00,19:00,21:30}' from public.systems where slug = 'vardoboteco'
on conflict (system_id) do nothing;

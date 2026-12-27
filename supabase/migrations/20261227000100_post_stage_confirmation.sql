-- =====================================================================
-- Publicações: confirmação manual em duas etapas (Programada → Concluída).
--
-- Para quem posta por fora (Instagram, Meta Business Suite...): a publicação
-- continua "draft" para a automação, e estas marcas dizem em que pé ela está,
-- quem confirmou e quando. Nada aqui publica ou agenda sozinho.
-- =====================================================================

alter table public.posts
  add column if not exists programmed_at timestamptz,
  add column if not exists programmed_by uuid references auth.users (id) on delete set null,
  add column if not exists completed_at timestamptz,
  add column if not exists completed_by uuid references auth.users (id) on delete set null;

alter table public.posts drop constraint if exists posts_stage_order;
alter table public.posts add constraint posts_stage_order check (completed_at is null or programmed_at is not null);

comment on column public.posts.programmed_at is 'Confirmação manual: conteúdo programado fora do painel';
comment on column public.posts.completed_at is 'Confirmação manual: conteúdo já publicado fora do painel';

/**
 * Mantém as confirmações verdadeiras, venha a alteração de onde vier:
 *   · autor e hora são sempre os reais (o navegador não consegue informar outros);
 *   · publicação nova ou duplicada começa sem confirmação;
 *   · agendada para sair sozinha: a automação assume e as marcas manuais saem;
 *   · mudou de data depois de programada: precisa confirmar de novo.
 */
create or replace function private.posts_track_stage()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.programmed_at := null;
    new.programmed_by := null;
    new.completed_at := null;
    new.completed_by := null;
    return new;
  end if;

  if new.status = 'scheduled' and old.status is distinct from 'scheduled' then
    new.programmed_at := null;
    new.programmed_by := null;
    new.completed_at := null;
    new.completed_by := null;
    return new;
  end if;

  if old.programmed_at is not null
     and new.programmed_at is not distinct from old.programmed_at
     and new.completed_at is null
     and date_trunc('minute', new.scheduled_at) is distinct from date_trunc('minute', old.scheduled_at) then
    new.programmed_at := null;
  end if;

  if new.programmed_at is distinct from old.programmed_at then
    new.programmed_by := case when new.programmed_at is null then null else (select auth.uid()) end;
    new.programmed_at := case when new.programmed_at is null then null else now() end;
  elsif new.programmed_by is not null then
    new.programmed_by := old.programmed_by;
  end if;

  if new.completed_at is distinct from old.completed_at then
    new.completed_by := case when new.completed_at is null then null else (select auth.uid()) end;
    new.completed_at := case when new.completed_at is null then null else now() end;
  elsif new.completed_by is not null then
    new.completed_by := old.completed_by;
  end if;

  return new;
end;
$$;
revoke all on function private.posts_track_stage() from public, anon, authenticated;

drop trigger if exists posts_track_stage on public.posts;
create trigger posts_track_stage before insert or update on public.posts
  for each row execute function private.posts_track_stage();

/**
 * Confirma (ou desfaz) a etapa de uma publicação: 'todo' | 'programmed' | 'done'.
 * Só supervisor ou administrador do sistema dela. Agendadas e publicadas pelo
 * painel ficam de fora: a etapa delas vem da própria automação.
 */
create or replace function public.set_post_stage(p_post uuid, p_stage text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.posts%rowtype;
begin
  if p_stage is null or p_stage not in ('todo', 'programmed', 'done') then
    raise exception 'Etapa inválida.' using errcode = '22023';
  end if;

  select * into v_post from public.posts where id = p_post for update;
  if not found or not private.has_system_access(v_post.system_id, 'supervisor') then
    raise exception 'Publicação não encontrada ou sem permissão.' using errcode = '42501';
  end if;
  if v_post.status in ('scheduled', 'publishing', 'published') then
    raise exception 'Esta publicação é acompanhada pela postagem automática.' using errcode = 'P0001';
  end if;

  update public.posts
     set programmed_at = case when p_stage = 'todo' then null else coalesce(programmed_at, now()) end,
         completed_at = case when p_stage = 'done' then coalesce(completed_at, now()) else null end
   where id = p_post;

  perform public.log_audit(
    v_post.system_id,
    'post.stage',
    'post',
    p_post::text,
    jsonb_build_object(
      'from', case when v_post.completed_at is not null then 'done' when v_post.programmed_at is not null then 'programmed' else 'todo' end,
      'to', p_stage
    )
  );
end;
$$;
revoke all on function public.set_post_stage(uuid, text) from public, anon;
grant execute on function public.set_post_stage(uuid, text) to authenticated;

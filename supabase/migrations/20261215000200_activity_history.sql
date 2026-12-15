-- =====================================================================
-- Quem fez o quê: autor e histórico de campanhas e publicações.
--
-- Os registros de auditoria continuam só para administradores (RLS intacta).
-- Estas duas funções liberam, para qualquer integrante do sistema, apenas:
--   · o histórico de UMA campanha ou publicação (entity_history);
--   · o nome de quem agiu nelas (people_names).
-- =====================================================================

create index if not exists audit_logs_entity_idx
  on public.audit_logs (system_id, entity, entity_id, created_at desc);

/** Nome para exibição (perfil sem nome não aparece em branco). */
create or replace function private.display_name(p_full_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(nullif(trim(p_full_name), ''), 'Integrante sem nome');
$$;
revoke all on function private.display_name(text) from public, anon;

/**
 * Histórico de uma campanha ou publicação do sistema, do mais recente para o mais antigo.
 * Só para integrantes do sistema; só entidades "campaign" e "post".
 */
create or replace function public.entity_history(p_system uuid, p_entity text, p_entity_id text)
returns table (id bigint, action text, actor_id uuid, actor_name text, metadata jsonb, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id,
         a.action,
         a.actor_id,
         case when a.actor_id is null then 'Usuário removido' else private.display_name(p.full_name) end,
         a.metadata,
         a.created_at
  from public.audit_logs a
  left join public.profiles p on p.id = a.actor_id
  where private.has_system_access(p_system)
    and p_entity in ('campaign', 'post')
    and a.system_id = p_system
    and a.entity = p_entity
    and a.entity_id = p_entity_id
  order by a.created_at desc, a.id desc
  limit 200;
$$;
revoke all on function public.entity_history(uuid, text, text) from public, anon;
grant execute on function public.entity_history(uuid, text, text) to authenticated;

/**
 * Nomes de quem criou ou agiu em campanhas e publicações do sistema
 * (inclui ex-integrantes, que a RLS de perfis já não mostra).
 * Só devolve pessoas ligadas ao sistema: integrante, autor ou alguém com ação registrada nele.
 */
create or replace function public.people_names(p_system uuid, p_ids uuid[])
returns table (id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, private.display_name(p.full_name)
  from public.profiles p
  where private.has_system_access(p_system)
    and p.id = any (p_ids)
    and (
      exists (select 1 from public.system_members m where m.system_id = p_system and m.user_id = p.id)
      or exists (select 1 from public.campaigns c where c.system_id = p_system and c.created_by = p.id)
      or exists (select 1 from public.posts s where s.system_id = p_system and s.created_by = p.id)
      or exists (select 1 from public.audit_logs a where a.system_id = p_system and a.actor_id = p.id)
    );
$$;
revoke all on function public.people_names(uuid, uuid[]) from public, anon;
grant execute on function public.people_names(uuid, uuid[]) to authenticated;

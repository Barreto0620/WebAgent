-- =====================================================================
-- Campanhas de leads: nunca abordar duas vezes o mesmo lead.
--
-- 1ª verificação (número): o contato já recebeu mensagem de outra campanha
--    ou já tem conversa com mensagens no atendimento (ativa ou encerrada).
-- 2ª verificação (empresa): o nome da empresa, normalizado, já foi abordado
--    por outro número (em campanha ou no atendimento), ou se repete no mesmo lote.
--
-- Vale na importação (o lead já entra como "Pulado", com o motivo) e de novo
-- no envio (lotes na fila ao mesmo tempo: quem sair primeiro leva, o outro é pulado).
-- Só a API (service_role) chama as funções de verificação.
-- =====================================================================

/**
 * Chave de comparação do nome da empresa: sem acentos, maiúsculas, pontuação, espaços
 * e sufixos societários no final (LTDA, ME, EPP, EIRELI, MEI, S/A, & Cia).
 * "Padaria São João Ltda." = "PADARIA SAO JOAO - ME" → "padariasaojoao".
 * Nomes curtos ou genéricos demais (menos de 4 letras, só números, "sem nome") → null (não compara).
 */
create or replace function public.company_key(p_name text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when length(k) < 4 or k ~ '^[0-9]+$'
      or k in ('semnome', 'naoinformado', 'naoinformada', 'null', 'nulo', 'teste', 'empresa', 'cliente', 'negocio')
    then null
    else k
  end
  from (
    select replace(
      regexp_replace(
        ' ' || trim(regexp_replace(regexp_replace(
          lower(translate(coalesce(p_name, ''),
            'áàâãäåéèêëíìîïóòôõöúùûüçñýÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝ',
            'aaaaaaeeeeiiiiooooouuuucnyaaaaaaeeeeiiiiooooouuuucny')),
          '&', ' e ', 'g'),
          '[^a-z0-9]+', ' ', 'g')),
        '(\s(ltda|limitada|eireli|epp|me|mei|sa|s a|e cia|cia))+$', '', 'g'),
      ' ', '') as k
  ) n
$$;

-- Chave gravada em cada lead (calculada pelo próprio banco: uma regra só, sem divergência)
alter table public.campaign_recipients
  add column company_key text generated always as (public.company_key(lead_name)) stored;

-- Buscas das verificações
create index campaign_recipients_contacted_idx on public.campaign_recipients (contact_id) where step >= 1;
create index campaign_recipients_company_idx on public.campaign_recipients (system_id, company_key)
  where step >= 1 and company_key is not null;
create index contacts_company_key_idx on public.contacts (system_id, public.company_key(name))
  where name is not null;

/** O contato já trocou mensagem com o número (qualquer conversa, ativa ou encerrada)? */
create or replace function private.contact_was_contacted(p_contact uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.contacts ct where ct.id = p_contact and ct.last_inbound_at is not null)
    or exists (
      select 1
      from public.conversations cv
      join public.messages m on m.conversation_id = cv.id
      where cv.contact_id = p_contact
        and not m.is_internal
        and (m.direction = 'in' or m.status <> 'failed')
    );
$$;
revoke all on function private.contact_was_contacted(uuid) from public, anon, authenticated;
grant execute on function private.contact_was_contacted(uuid) to service_role;

/**
 * Motivo para NÃO enviar a primeira mensagem a este lead (null = pode enviar).
 * Ordem: número (outra campanha, atendimento) → empresa (outro número em campanha ou atendimento).
 */
create or replace function public.lead_contact_conflict(p_recipient uuid)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  r record;
begin
  select id, system_id, contact_id, company_key into r from public.campaign_recipients where id = p_recipient;
  if r.id is null then
    return null;
  end if;

  -- 1ª verificação: o número
  if exists (
    select 1 from public.campaign_recipients o
    where o.contact_id = r.contact_id and o.step >= 1 and o.id <> r.id
  ) then
    return 'Número já contatado em outra campanha';
  end if;
  if private.contact_was_contacted(r.contact_id) then
    return 'Número já tem conversa no atendimento';
  end if;

  -- 2ª verificação: a empresa, por outro número
  if r.company_key is not null then
    if exists (
      select 1 from public.campaign_recipients o
      where o.system_id = r.system_id and o.company_key = r.company_key
        and o.step >= 1 and o.contact_id <> r.contact_id
    ) then
      return 'Empresa já contatada por outro número';
    end if;
    if exists (
      select 1 from public.contacts ct
      where ct.system_id = r.system_id and ct.name is not null
        and public.company_key(ct.name) = r.company_key
        and ct.id <> r.contact_id
        and private.contact_was_contacted(ct.id)
    ) then
      return 'Empresa já contatada por outro número';
    end if;
  end if;

  return null;
end;
$$;
revoke all on function public.lead_contact_conflict(uuid) from public, anon, authenticated;
grant execute on function public.lead_contact_conflict(uuid) to service_role;

/**
 * Importação: marca como "Pulado" os leads pendentes do lote já contatados (número ou empresa)
 * e as empresas repetidas no próprio lote com outro número (fica a primeira).
 * Devolve quantos foram pulados por motivo. Idempotente (pode rodar a cada atualização da planilha).
 */
create or replace function public.campaign_skip_contacted(p_campaign uuid)
returns table (reason text, total int)
language plpgsql
volatile
set search_path = ''
as $$
begin
  return query
  with conflicts as (
    select r.id, public.lead_contact_conflict(r.id) as why
    from public.campaign_recipients r
    where r.campaign_id = p_campaign and r.status = 'pending'
  ),
  dup as (
    select d.id
    from (
      select r.id, row_number() over (
        partition by r.company_key
        order by r.send_after asc nulls first, r.lead_name, r.id
      ) as n
      from public.campaign_recipients r
      join conflicts c on c.id = r.id and c.why is null
      where r.company_key is not null
    ) d
    where d.n > 1
  ),
  marked as (
    update public.campaign_recipients r
    set status = 'skipped',
        error = coalesce(c.why, 'Empresa repetida neste lote (outro número)')
    from conflicts c
    where r.id = c.id
      and (c.why is not null or r.id in (select id from dup))
    returning r.error
  )
  select m.error, count(*)::int from marked m group by m.error;
end;
$$;
revoke all on function public.campaign_skip_contacted(uuid) from public, anon, authenticated;
grant execute on function public.campaign_skip_contacted(uuid) to service_role;

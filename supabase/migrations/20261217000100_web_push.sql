-- =====================================================================
-- Notificações no celular (Web Push / PWA), como no WhatsApp.
--
-- Cada aparelho em que a pessoa ativa os avisos vira uma linha aqui.
-- A API (service role) lê as assinaturas e envia o push quando:
--   · chega mensagem numa conversa atribuída à pessoa;
--   · chega mensagem na Fila (sem atendente) → plantão ativo e quem
--     escolheu receber avisos da Fila;
--   · o robô passa um lead para humano ou a conversa é transferida.
-- Assinaturas recusadas pelo serviço de push (404/410) são apagadas
-- automaticamente pela API.
-- =====================================================================

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Endereço único do aparelho no serviço de push (Google, Apple, Mozilla…)
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1024),
  p256dh text not null check (char_length(p256dh) between 40 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  -- "Celular Android · Chrome": só para a pessoa reconhecer o aparelho
  device text not null default 'Aparelho' check (char_length(device) <= 80),
  -- all = minhas conversas + Fila sem atendente · mine = só minhas conversas e plantão
  scope text not null default 'all' check (scope in ('all', 'mine')),
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failures int not null default 0
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

-- Cada pessoa só enxerga e gerencia os próprios aparelhos
create policy "push_subscriptions: ver os próprios" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "push_subscriptions: cadastrar os próprios" on public.push_subscriptions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "push_subscriptions: editar os próprios" on public.push_subscriptions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "push_subscriptions: remover os próprios" on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

-- O painel só altera estas colunas (contadores de entrega são da API)
revoke update on public.push_subscriptions from authenticated, anon;
grant update (device, scope, p256dh, auth) on public.push_subscriptions to authenticated;

/**
 * Mesmo aparelho, outra conta (troca de login no celular): o endpoint é único,
 * então o painel não consegue "tomar" a linha de outra pessoa via RLS.
 * Esta função transfere o aparelho para quem está logado agora.
 */
create or replace function public.claim_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_device text,
  p_scope text default 'all'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'não autenticado' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device, scope)
  values (v_uid, p_endpoint, p_p256dh, p_auth, left(coalesce(nullif(trim(p_device), ''), 'Aparelho'), 80),
          case when p_scope = 'mine' then 'mine' else 'all' end)
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        device = excluded.device,
        -- mesmo dono: mantém a preferência que ele já escolheu
        scope = case when public.push_subscriptions.user_id = excluded.user_id
                     then public.push_subscriptions.scope else excluded.scope end,
        failures = 0
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.claim_push_subscription(text, text, text, text, text) from public, anon;
grant execute on function public.claim_push_subscription(text, text, text, text, text) to authenticated;

/**
 * Falha passageira ao entregar (rede, 5xx, 429): conta; depois de 20 falhas
 * seguidas sem nenhum sucesso, o aparelho é considerado abandonado e sai da lista.
 * Só a API (service_role) chama.
 */
create or replace function public.push_subscription_failed(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_failures int;
begin
  update public.push_subscriptions set failures = failures + 1 where id = p_id returning failures into v_failures;
  if v_failures >= 20 then
    delete from public.push_subscriptions where id = p_id;
  end if;
end;
$$;
revoke execute on function public.push_subscription_failed(uuid) from public, anon, authenticated;
grant execute on function public.push_subscription_failed(uuid) to service_role;

-- Conversas desconsideradas: testes internos, engano, spam.
-- Saem da fila sem mensagem de encerramento nem pesquisa e não entram em dashboard/relatórios.
alter table public.conversations
  add column discarded_at timestamptz,
  add column discarded_by uuid references auth.users (id) on delete set null,
  add column discard_reason text check (char_length(discard_reason) <= 200);

-- Relatórios e dashboard filtram só as válidas
create index conversations_valid_created_idx on public.conversations (system_id, created_at) where discarded_at is null;

-- Desconsiderada é sempre encerrada (protege a regra de "uma conversa ativa por contato")
alter table public.conversations
  add constraint conversations_discarded_is_resolved check (discarded_at is null or status = 'resolved');

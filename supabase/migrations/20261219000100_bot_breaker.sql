-- =====================================================================
-- Quebra-robô: quando o WhatsApp Business do lead responde sozinho
-- (saudação, ausência, menu numerado), o sistema não passa a conversa
-- para a equipe nem encerra os acompanhamentos. Envia UMA vez, com espera
-- de 1,5 a 4 minutos, um pedido para falar com o responsável.
--
-- Também cadastra respostas rápidas de prospecção em todos os sistemas
-- (e nos que forem criados depois). Atalhos já existentes não são alterados.
-- =====================================================================

alter table public.system_settings
  add column bot_breaker jsonb not null default jsonb_build_object(
    'enabled', true,
    'message', E'Oi, tudo bem? 😊\nAcho que minha mensagem caiu no atendimento automático. Você consegue me passar para o(a) responsável pela empresa? É rapidinho, coisa de 2 minutos.',
    'message_with_owner', E'Oi, tudo bem? 😊\nAcho que minha mensagem caiu no atendimento automático. Você consegue me passar para *{{responsavel}}*? É rapidinho, coisa de 2 minutos.',
    'min_delay_s', 90,
    'max_delay_s', 240
  );

-- Por lead: quantas respostas automáticas chegaram e quando o pedido foi enviado (no máximo 1 por lead).
-- O ID da mensagem permite cancelar o pedido se uma pessoa responder durante a espera.
alter table public.campaign_recipients
  add column auto_replies int not null default 0,
  add column bot_break_at timestamptz,
  add column bot_break_message_id uuid references public.messages (id) on delete set null;

create index campaign_recipients_bot_break_idx on public.campaign_recipients (campaign_id) where bot_break_at is not null;

-- ---------- Respostas rápidas de prospecção ----------
create or replace function private.prospect_quick_replies()
returns table (shortcut text, title text, body text)
language sql
immutable
set search_path = ''
as $$
  values
    ('robo-dono', 'Pedir o responsável (caiu no robô)',
     E'Oi, tudo bem? 😊\nAcho que minha mensagem caiu no atendimento automático. Você consegue me passar para o(a) responsável pela empresa? É rapidinho, coisa de 2 minutos.'),
    ('quem-e', 'Lead perguntou quem é',
     E'Oi! Sou da *WebCash*, empresa de software criadora do *{{sistema}}*. Encontrei vocês no Google e entrei em contato porque acredito que podemos ajudar na rotina da empresa.\n\nConsigo falar rapidinho com o(a) responsável?'),
    ('do-que-se-trata', 'Recepção perguntou do que se trata',
     E'Claro! Sou da *WebCash*, criadora do *{{sistema}}*. É uma apresentação rápida de uma ferramenta que facilita o dia a dia da empresa.\n\nComo é uma decisão do(a) responsável, prefiro explicar direto para ele(a). Qual o melhor horário ou contato para falar com ele(a)?'),
    ('recado-dono', 'Deixar recado para o responsável',
     E'Sem problemas! Você pode deixar um recado para o(a) responsável? 🙏\n\n"A *WebCash*, criadora do *{{sistema}}*, quer apresentar em 2 minutos uma ferramenta para facilitar a rotina da empresa."\n\nSe puder me passar o nome dele(a) e o melhor horário, eu retorno certinho.'),
    ('melhor-horario', 'Pedir o melhor horário',
     E'Perfeito! Qual o melhor dia e horário para conversarmos? Eu me adapto à sua agenda. 📅'),
    ('apresentacao', 'Apresentação ao responsável',
     E'Prazer falar com você! 😊 Sou da *WebCash*, criadora do *{{sistema}}*.\n\nEm poucos minutos consigo te mostrar como ele pode economizar tempo na rotina de vocês. Prefere que eu explique por aqui ou numa chamada rápida de 15 minutos?'),
    ('sem-tempo', 'Responsável sem tempo agora',
     E'Entendo totalmente, rotina corrida! 🙏\nPosso te mandar um resumo de 3 linhas por aqui para você ler quando puder? Se fizer sentido, marcamos 15 minutos no melhor horário para você.'),
    ('ja-tenho', 'Objeção: já tenho sistema',
     E'Que bom que vocês já usam uma ferramenta! 👏 Muitos clientes nossos também usavam.\n\nPosso te perguntar: tem algo nela que hoje incomoda ou que você gostaria que fosse mais simples? Se estiver tudo ótimo, fico feliz em saber que vocês estão bem atendidos.'),
    ('caro', 'Objeção: preço',
     E'Entendo, o investimento precisa fazer sentido. 💡\nPor isso você testa *grátis* antes, sem compromisso e sem fidelidade. Se não trouxer resultado, você não paga nada.\n\nQuer que eu libere o teste?'),
    ('vou-pensar', 'Objeção: vou pensar',
     E'Claro, decisão importante! 🙂\nPara te ajudar: o que mais pesa na decisão, preço, facilidade de uso ou tempo para começar? Assim te mando só o que importa.'),
    ('teste-gratis', 'Liberar teste grátis',
     E'Show! 🎉 Para liberar seu acesso de teste, me confirme, por favor:\n\n1. Nome da empresa\n2. Nome do responsável\n3. E-mail para o acesso\n\nAssim que receber, deixo tudo pronto para você.'),
    ('agendar-demo', 'Marcar demonstração',
     E'Perfeito! Vamos marcar uma demonstração rápida de 15 minutos por chamada de vídeo. Qual destes horários fica melhor?\n\n• [dia e hora 1]\n• [dia e hora 2]\n\nSe nenhum servir, me diga o seu melhor horário.'),
    ('golpe', 'Lead desconfiou (é golpe?)',
     E'Entendo a desconfiança, hoje em dia é importante mesmo! 🙏\nSomos a *WebCash*, empresa de software criadora do *{{sistema}}*. Não pedimos pagamento, senha nem código por aqui.\n\nVocê pode conferir nosso trabalho no perfil oficial do {{sistema}} no Instagram. Se preferir, também posso ligar.'),
    ('sem-resposta', 'Retomar conversa parada',
     E'Oi! Passando só para saber se você conseguiu ver minha mensagem anterior. 🙂\nSe agora não for um bom momento, sem problemas: me diga o melhor dia para retomarmos.'),
    ('lgpd-origem', 'LGPD: de onde veio meu número?',
     E'Ótima pergunta, e você tem todo o direito de saber. 🙏\nEncontramos o contato da empresa em fontes públicas (perfil comercial no Google ou site da empresa) e usamos apenas para esta apresentação comercial.\n\nSe preferir, removemos seus dados agora: é só responder *SAIR*.'),
    ('lgpd-remocao', 'LGPD: confirmar remoção (marque o descadastro)',
     E'Pronto! Você não vai mais receber mensagens nossas. Pedimos desculpas pelo incômodo e desejamos sucesso para vocês. 🙏'),
    ('encerrar', 'Encerrar com a porta aberta',
     E'Combinado! Obrigado pelo seu tempo. 🙏\nSe em algum momento fizer sentido, é só chamar por aqui. Sucesso para vocês!')
$$;
revoke all on function private.prospect_quick_replies() from public, anon, authenticated;

insert into public.quick_replies (system_id, shortcut, title, body)
select s.id, q.shortcut, q.title, q.body
from public.systems s
cross join private.prospect_quick_replies() q
on conflict (system_id, shortcut) do nothing;

-- Sistemas novos já nascem com as respostas de prospecção
create or replace function private.seed_prospect_quick_replies()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.quick_replies (system_id, shortcut, title, body)
  select new.id, q.shortcut, q.title, q.body
  from private.prospect_quick_replies() q
  on conflict (system_id, shortcut) do nothing;
  return new;
end;
$$;
revoke all on function private.seed_prospect_quick_replies() from public, anon, authenticated;

create trigger systems_seed_prospect_quick_replies
  after insert on public.systems
  for each row execute function private.seed_prospect_quick_replies();

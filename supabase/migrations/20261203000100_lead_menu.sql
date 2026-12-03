-- =====================================================================
-- Menu de opções para leads (1, 2, 3...) conduzido pelo robô
-- =====================================================================
alter table public.system_settings add column lead_menu jsonb not null default '{"enabled": true, "start": "inicio", "max_fallbacks": 2, "fallback": "Não entendi 🙂 Responda só com o *número* da opção, por favor.", "fallback_handoff": "Sem problemas! Vou passar sua mensagem para um especialista. Em instantes alguém fala com você por aqui. 🙌", "menus": {"inicio": {"prompt": "Como posso te ajudar? Responda com o *número*:", "options": [{"label": "Quero conhecer o {{sistema}}", "action": "reply", "next": "interesse", "text": "Que ótimo! 🙌\n\nO *{{sistema}}* cuida da sua agenda no automático:\n\n✅ Confirma cada horário pelo WhatsApp\n✅ Lembra o cliente antes do atendimento\n✅ Permite remarcar em um toque\n✅ Mostra tudo no celular, em tempo real\n\nE você testa *grátis por 30 dias*, sem compromisso."}, {"label": "Quanto custa?", "action": "reply", "next": "interesse", "text": "💰 *Investimento*\n\nVocê usa *30 dias grátis*, sem cartão.\nDepois, o plano começa em um valor mensal acessível e sem fidelidade.\n\nUm especialista pode te passar o valor ideal para o seu tamanho de negócio."}, {"label": "Falar com um especialista", "action": "handoff", "text": "Perfeito! 👍\nVou chamar um especialista agora. Em instantes ele fala com você por aqui."}, {"label": "Não tenho interesse", "action": "optout", "text": "Sem problemas, obrigado pelo retorno! 🙏\nVocê não vai receber mais mensagens nossas. Sucesso para vocês!"}]}, "interesse": {"prompt": "E agora, o que prefere?", "options": [{"label": "Quero testar grátis por 30 dias", "action": "handoff", "text": "Show! 🎉\nVou chamar um especialista para liberar seu acesso de teste. Em instantes ele fala com você por aqui."}, {"label": "Ver como funciona (vídeo)", "action": "reply", "next": "interesse", "text": "📲 Veja o {{sistema}} funcionando no nosso perfil. Qualquer dúvida, é só chamar!"}, {"label": "Falar com um especialista", "action": "handoff", "text": "Perfeito! 👍\nVou chamar um especialista agora. Em instantes ele fala com você por aqui."}, {"label": "Voltar ao início", "action": "goto", "next": "inicio", "key": "0"}]}}}'::jsonb;

-- Estado do robô na conversa (menu atual, tentativas sem entender)
alter table public.conversations add column bot_state jsonb;

-- Funil da campanha: o que cada lead escolheu
alter table public.campaign_recipients
  add column funnel text[] not null default '{}',
  add column stage text;

alter table public.campaigns add column with_menu boolean not null default true;

-- Fila = só quem espera atendente (conversas com o robô ficam fora da contagem)
create or replace function public.panel_context(p_active uuid default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile jsonb;
  v_systems jsonb;
  v_members jsonb;
  v_active uuid;
  v_tz text;
  v_status jsonb := null;
begin
  if v_uid is null then
    return null;
  end if;

  select to_jsonb(p) into v_profile
  from (select id, full_name, avatar_url, theme, is_platform_admin from public.profiles where id = v_uid) p;

  select coalesce(jsonb_agg(to_jsonb(s) order by s.name), '[]'::jsonb) into v_systems
  from (select id, slug, name, color, protocol_prefix, timezone, description, is_active from public.systems) s;

  select coalesce(jsonb_agg(jsonb_build_object('system_id', system_id, 'role', role)), '[]'::jsonb) into v_members
  from public.system_members where user_id = v_uid;

  select s.id, s.timezone into v_active, v_tz
  from public.systems s
  order by (s.id = p_active) desc, s.is_active desc, s.name
  limit 1;

  if v_active is not null then
    v_status := jsonb_build_object(
      'channels', (select coalesce(jsonb_agg(c.status), '[]'::jsonb) from public.channels c where c.system_id = v_active),
      'hours', (select coalesce(jsonb_agg(jsonb_build_object('weekday', h.weekday, 'enabled', h.enabled, 'opens_at', to_char(h.opens_at, 'HH24:MI'), 'closes_at', to_char(h.closes_at, 'HH24:MI'), 'break_start', to_char(h.break_start, 'HH24:MI'), 'break_end', to_char(h.break_end, 'HH24:MI'))), '[]'::jsonb) from public.business_hours h where h.system_id = v_active),
      'holidays', (select coalesce(jsonb_agg(jsonb_build_object('date', to_char(d.date, 'YYYY-MM-DD'), 'name', d.name)), '[]'::jsonb) from public.holidays d where (d.system_id is null or d.system_id = v_active) and d.date between (now() at time zone v_tz)::date - 1 and (now() at time zone v_tz)::date + 1),
      'queued', (select count(*) from public.conversations q where q.system_id = v_active and q.status = 'queued')
    );
  end if;

  return jsonb_build_object('profile', v_profile, 'systems', v_systems, 'members', v_members, 'active_id', v_active, 'status', v_status);
end;
$$;

-- Bookweb: valores e links reais (da planilha de prospecção)
update public.system_settings ss
set lead_menu = jsonb_set(
  jsonb_set(ss.lead_menu,
    '{menus,inicio,options,1,text}',
    to_jsonb(E'💰 *Investimento*\n\n✅ *30 dias grátis* para testar, sem compromisso\n✅ Depois, plano *PRO* por *R$ 104,99/mês*\n✅ Sem fidelidade: cancela quando quiser'::text)),
  '{menus,interesse,options,1,text}',
  to_jsonb(E'📲 Veja o BookWeb funcionando:\nhttps://www.instagram.com/_bookweb'::text))
from public.systems s
where s.id = ss.system_id and s.slug = 'bookweb';

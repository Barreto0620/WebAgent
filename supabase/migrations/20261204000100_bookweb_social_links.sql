-- Bookweb: opção "redes sociais" do menu de leads com links oficiais limpos (sem rastreio)
update public.system_settings ss
set lead_menu = jsonb_set(
  ss.lead_menu,
  '{menus,interesse,options,1}',
  jsonb_build_object(
    'label', 'Ver o BookWeb nas redes sociais'::text,
    'action', 'reply'::text,
    'next', 'interesse'::text,
    'text', E'📲 *BookWeb nas redes sociais*\nVídeos curtos mostrando o sistema funcionando:\n\n📸 *Instagram*\ninstagram.com/_bookweb\n\n🎵 *TikTok*\ntiktok.com/@_bookweb\n\n🎬 *Kwai*\nkwai-video.com/u/@bookweb/CQ7Ffxl3\n\n👍 *Facebook*\nfacebook.com/profile.php?id=61597312131012\n\n✅ Todos são perfis oficiais do BookWeb.'::text
  )
)
from public.systems s
where s.id = ss.system_id and s.slug = 'bookweb';

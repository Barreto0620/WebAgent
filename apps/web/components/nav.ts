import {
  LayoutDashboard,
  MessagesSquare,
  Users,
  Workflow,
  Clock,
  Megaphone,
  CalendarClock,
  Boxes,
  Plug,
  BarChart3,
  UserCog,
  ShieldCheck,
  Settings,
  Zap,
  Bot,
  BellRing,
  type LucideIcon,
} from "lucide-react";

export type Role = "agent" | "supervisor" | "admin";

export interface NavItem {
  href: string;
  label: string;
  /** Uma linha explicando para que serve (ajuda quem está começando). */
  hint: string;
  icon: LucideIcon;
  /** Entra numa próxima etapa: aparece com selo "em breve". */
  soon?: boolean;
  /** Papel mínimo para ver o item */
  min?: "supervisor" | "admin";
}

/** Menu organizado pelo que a pessoa quer fazer, não pelo nome técnico da tela. */
export const NAV: { group?: string; items: NavItem[] }[] = [
  {
    items: [{ href: "/dashboard", label: "Início", hint: "Resumo do dia", icon: LayoutDashboard }],
  },
  {
    group: "Atender",
    items: [
      { href: "/atendimento", label: "Conversas", hint: "Fila e chats do WhatsApp", icon: MessagesSquare },
      { href: "/contatos", label: "Contatos", hint: "Clientes e interessados", icon: Users },
      { href: "/respostas-rapidas", label: "Respostas rápidas", hint: "Textos prontos para o chat", icon: Zap, min: "supervisor" },
    ],
  },
  {
    group: "Automatizar",
    items: [
      { href: "/automacoes", label: "Mensagens automáticas", hint: "Boas-vindas, ausência, encerramento", icon: Workflow, min: "supervisor" },
      { href: "/menu-leads", label: "Menu de leads", hint: "Robô de opções no WhatsApp", icon: Bot, min: "supervisor" },
      { href: "/horarios", label: "Horários", hint: "Quando a equipe atende", icon: Clock, min: "supervisor" },
      { href: "/plantao", label: "Plantão", hint: "Aviso a analistas fora do horário", icon: BellRing, min: "supervisor" },
    ],
  },
  {
    group: "Divulgar",
    items: [
      { href: "/campanhas", label: "Campanhas", hint: "Envios em massa pelo WhatsApp", icon: Megaphone, min: "supervisor" },
      { href: "/publicacoes", label: "Publicações", hint: "Calendário de conteúdo", icon: CalendarClock },
    ],
  },
  {
    group: "Acompanhar e configurar",
    items: [
      { href: "/relatorios", label: "Relatórios", hint: "Desempenho do atendimento", icon: BarChart3, min: "supervisor" },
      { href: "/canais", label: "Canais", hint: "WhatsApp e redes sociais", icon: Plug, min: "admin" },
      { href: "/equipe", label: "Equipe", hint: "Logins e permissões", icon: UserCog, min: "admin" },
      { href: "/sistemas", label: "Sistemas", hint: "Bookweb, Promoforia e outros", icon: Boxes },
      { href: "/privacidade-dados", label: "Privacidade (LGPD)", hint: "Pedidos e dados dos contatos", icon: ShieldCheck, min: "supervisor" },
      { href: "/configuracoes", label: "Configurações", hint: "Seu perfil e aparência", icon: Settings },
    ],
  },
];

const RANK: Record<string, number> = { agent: 1, supervisor: 2, admin: 3 };

/** O papel alcança o mínimo exigido? */
export function hasRole(role: string | null, min?: "supervisor" | "admin") {
  return !min || (RANK[role ?? ""] ?? 0) >= RANK[min]!;
}

/**
 * Menu de opções numerado (1, 2, 3...) para conduzir a conversa com leads.
 * Funções puras: usadas pela API (robô) e pelo painel (editor e prévia).
 */
import { renderTemplate } from "./template";

export type MenuAction = "reply" | "handoff" | "optout" | "goto";

export interface MenuOption {
  label: string;
  action: MenuAction;
  text?: string;
  /** Menu mostrado depois (reply/goto). Sem valor em "reply" = robô encerra e aguarda o lead. */
  next?: string | null;
  /** Número fixo (ex.: "0" para voltar). Sem valor = posição na lista (1, 2, 3...). */
  key?: string;
}

export interface Menu {
  prompt: string;
  options: MenuOption[];
}

export interface LeadMenuConfig {
  enabled: boolean;
  start: string;
  max_fallbacks: number;
  fallback: string;
  fallback_handoff: string;
  menus: Record<string, Menu>;
}

export const MENU_ACTIONS: { id: MenuAction; label: string }[] = [
  { id: "reply", label: "Responder e mostrar outro menu" },
  { id: "handoff", label: "Passar para um atendente" },
  { id: "optout", label: "Descadastrar (não tenho interesse)" },
  { id: "goto", label: "Ir para outro menu" },
];

const KEYCAPS = ["0️⃣", "1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣"];

export function optionKeys(menu: Menu): string[] {
  let n = 0;
  return menu.options.map((o) => o.key ?? String(++n));
}

/** Texto do menu no WhatsApp: pergunta + uma linha por opção com o número em destaque. */
export function renderMenu(menu: Menu, vars: Record<string, string> = {}): string {
  const keys = optionKeys(menu);
  const lines = menu.options.map((o, i) => `${KEYCAPS[Number(keys[i])] ?? `*${keys[i]}*`} ${renderTemplate(o.label, vars)}`);
  return [renderTemplate(menu.prompt, vars), "", ...lines].join("\n").trim();
}

function normalize(t: string) {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Entende a escolha do lead: "2", "2️⃣", "opção 2", "2)", "*2*" ou o próprio texto da opção.
 * Devolve o índice da opção ou -1.
 */
export function matchOption(menu: Menu, text: string | null | undefined, vars: Record<string, string> = {}): number {
  const raw = (text ?? "").trim();
  if (!raw) return -1;
  const keys = optionKeys(menu);
  const keycap = KEYCAPS.findIndex((k) => raw.startsWith(k));
  if (keycap >= 0) return keys.indexOf(String(keycap));
  const digits = raw.replace(/[*_~.)\-:]/g, " ").trim().match(/^(?:op[cç][aã]o\s*)?(\d{1,2})\b/i);
  if (digits && raw.replace(/\D/g, "").length <= 2) return keys.indexOf(String(Number(digits[1])));
  const t = normalize(raw);
  if (t.length < 3) return -1;
  return menu.options.findIndex((o) => {
    const label = normalize(renderTemplate(o.label, vars));
    return label === t || (t.length >= 6 && label.includes(t));
  });
}

/**
 * Modelo de abertura recomendado para prospecção.
 * {{Coluna}} = coluna da planilha; {{busca}}, {{local}}, {{avaliacao}}, {{segmento}}, {{dor}} = calculadas (leadExtras).
 * [[ ]] = trecho opcional (sai se faltar o dado, ex.: lead sem nota boa no Google).
 */
export const OPENER_TEMPLATE = [
  "Olá! Tudo bem? 👋",
  "Falo com a equipe da *{{Negócio}}*?",
  "",
  "Sou da *WebCash*, criadora do *BookWeb*. Estava procurando *{{busca}}[[ em {{local}}]]* no Google e encontrei vocês.[[ Parabéns pelas avaliações: *{{avaliacao}}*, um trabalho muito bem reconhecido! 👏]]",
  "",
  "Ajudamos {{segmento}} a *{{dor}}*:",
  "✅ Confirma cada horário pelo WhatsApp de vocês",
  "✅ Lembra o cliente antes do atendimento",
  "✅ Permite remarcar em um toque",
  "",
  "Vocês podem testar *grátis por 30 dias*, sem compromisso.",
].join("\n");

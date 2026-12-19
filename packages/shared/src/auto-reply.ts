/**
 * Quebra-robô: reconhece a resposta automática do WhatsApp Business do lead
 * (saudação, ausência, menu numerado) e monta o pedido para falar com o responsável.
 * Funções puras: usadas pela API (recebimento) e pelo painel (prévia e testes).
 */
import { firstName, renderTemplate } from "./template";
import { normalizeKey, type LeadRow } from "./leads";

export interface BotBreakerConfig {
  enabled: boolean;
  /** Pedido quando a planilha não traz o nome do responsável. */
  message: string;
  /** Pedido quando a planilha traz o nome do responsável ({{responsavel}}). */
  message_with_owner: string;
  /** Espera antes de enviar, em segundos (sorteada entre o mínimo e o máximo). Parece gente e evita "pingue-pongue" entre robôs. */
  min_delay_s: number;
  max_delay_s: number;
}

export const DEFAULT_BOT_BREAKER: BotBreakerConfig = {
  enabled: true,
  message:
    "Oi, tudo bem? 😊\nAcho que minha mensagem caiu no atendimento automático. Você consegue me passar para o(a) responsável pela empresa? É rapidinho, coisa de 2 minutos.",
  message_with_owner:
    "Oi, tudo bem? 😊\nAcho que minha mensagem caiu no atendimento automático. Você consegue me passar para *{{responsavel}}*? É rapidinho, coisa de 2 minutos.",
  min_delay_s: 90,
  max_delay_s: 240,
};

/** Configuração salva + valores padrão para campos ausentes (configurações antigas continuam válidas). */
export function botBreakerConfig(raw: unknown): BotBreakerConfig {
  const c = (raw && typeof raw === "object" ? raw : {}) as Partial<BotBreakerConfig>;
  const min = Number.isFinite(c.min_delay_s) ? Math.max(30, Math.min(900, Number(c.min_delay_s))) : DEFAULT_BOT_BREAKER.min_delay_s;
  const max = Number.isFinite(c.max_delay_s) ? Math.max(min, Math.min(900, Number(c.max_delay_s))) : Math.max(min, DEFAULT_BOT_BREAKER.max_delay_s);
  return {
    enabled: typeof c.enabled === "boolean" ? c.enabled : DEFAULT_BOT_BREAKER.enabled,
    message: c.message?.trim() || DEFAULT_BOT_BREAKER.message,
    message_with_owner: c.message_with_owner?.trim() || DEFAULT_BOT_BREAKER.message_with_owner,
    min_delay_s: min,
    max_delay_s: max,
  };
}

export interface AutoReplyInput {
  text: string | null | undefined;
  /** Segundos entre a nossa última mensagem e a resposta (null = desconhecido). */
  secondsSinceOurMessage?: number | null;
}

export interface AutoReplyResult {
  isAuto: boolean;
  score: number;
  /** Sinais encontrados, em português (vai para a nota interna da conversa). */
  reasons: string[];
}

/** Pontos necessários para tratar como resposta automática. Conservador: na dúvida, é gente. */
export const AUTO_REPLY_THRESHOLD = 3;

function normalize(t: string) {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Frases típicas das mensagens automáticas (texto já sem acentos e em minúsculas). */
const PHRASES: { re: RegExp; points: number; label: string }[] = [
  { re: /\b(mensagem|resposta|atendimento) automatic[ao]\b/, points: 3, label: "diz que é mensagem automática" },
  { re: /\b(assistente|atendente) virtual\b|\bchat ?bot\b/, points: 3, label: "assistente virtual" },
  { re: /\b(retornaremos|responderemos|entraremos em contato|retornamos (o|a) (seu|sua|sua mensagem|contato))\b/, points: 3, label: "promete retorno" },
  { re: /\b(em breve|assim que possivel|o mais (rapido|breve) possivel)\b.{0,50}\b(nossa equipe|um de nossos|nossos atendentes|um atendente|(um|uma) (consultor|especialista))/, points: 3, label: "promete retorno" },
  { re: /\b(nosso|o nosso|o) horario de (atendimento|funcionamento)\b/, points: 3, label: "informa horário de atendimento" },
  { re: /\b(estamos|encontramo-nos|nos encontramos) (fora do (nosso )?horario|ausentes|fechados|indisponiveis)\b/, points: 3, label: "avisa que está fora do horário" },
  { re: /\bno momento,? (nao (estamos|podemos|conseguimos)|estamos (ausentes|fechados|em atendimento))\b/, points: 3, label: "avisa indisponibilidade" },
  { re: /\b(digite|escolha|selecione|responda com|envie) (o numero|a opcao|uma (das )?opcoes|uma opcao|o numero da opcao)\b/, points: 3, label: "pede para escolher opção" },
  { re: /\b(para|pra) (agendar|marcar|agendamento|reservar)\b.{0,40}(clique|acesse|link|https?:\/\/)/, points: 3, label: "manda link de agendamento" },
  { re: /\b(agradecemos|obrigad[oa]s?) (o|pelo|por|por entrar em) ?(seu )?(contato|mensagem)\b/, points: 2, label: "agradece o contato" },
  { re: /\bsej(a|am) bem[- ]?vind/, points: 2, label: "dá boas-vindas" },
  { re: /\b(aguarde|aguardem)( (um|uns|alguns) (momento|instante|minuto)| que (ja|logo|em breve))/, points: 2, label: "pede para aguardar" },
  { re: /\bcomo (podemos|posso) (te |lhe )?ajudar\b/, points: 1, label: "pergunta padrão de atendimento" },
];

/** A pessoa diz quem é: é gente respondendo, nunca robô ("não sou a responsável" não conta). */
const HUMAN_SIGNS = /(?<!\bnao )\b(sou (o|a) (dono|dona|proprietari[oa]|responsavel|gerente|socio|socia)|eu (mesmo|mesma) (cuido|sou)|(pode|podemos) falar (agora|sim)|tenho interesse|quanto custa|me (manda|explica|fala) mais)\b/;

/** O próprio texto se declara robô: vence qualquer sinal de pessoa. */
const SELF_DECLARED_BOT = /\b(mensagem|resposta|atendimento) automatic[ao]\b|\b(assistente|atendente) virtual\b|\bchat ?bot\b/;

/** Linhas de menu numerado: "1 - Agendar", "1) Preços", "*2* Endereço", "1️⃣ Horários". */
const MENU_LINE = /^\s*(\*?\d{1,2}\*?\s*[-–—).:]\s*\S|[0-9]\uFE0F?\u20E3)/u;

export function detectAutoReply({ text, secondsSinceOurMessage }: AutoReplyInput): AutoReplyResult {
  const raw = (text ?? "").trim();
  const reasons: string[] = [];
  if (!raw) return { isAuto: false, score: 0, reasons };
  const t = normalize(raw);
  if (HUMAN_SIGNS.test(t) && !SELF_DECLARED_BOT.test(t)) return { isAuto: false, score: 0, reasons: ["a pessoa se identificou ou fez pergunta"] };

  let score = 0;
  const seen = new Set<string>();
  for (const p of PHRASES) {
    if (seen.has(p.label) || !p.re.test(t)) continue;
    seen.add(p.label);
    score += p.points;
    reasons.push(p.label);
  }

  const menuLines = raw.split(/\r?\n/).filter((l) => MENU_LINE.test(l)).length;
  if (menuLines >= 2) {
    score += 3;
    reasons.push(`menu com ${menuLines} opções numeradas`);
  }

  // Velocidade só conta junto de texto longo: ninguém lê e escreve 60+ letras em segundos
  const s = secondsSinceOurMessage;
  if (s != null && s >= 0) {
    if (s <= 8 && raw.length >= 40) {
      score += 3;
      reasons.push(`respondeu em ${Math.round(s)} s`);
    } else if (s <= 25 && raw.length >= 60) {
      score += 2;
      reasons.push(`respondeu em ${Math.round(s)} s`);
    }
  }
  if (raw.length >= 220) {
    score += 1;
    reasons.push("texto longo");
  }

  // Resposta curta ("Bom dia", "Quem é?") só conta como robô se disser que é automática
  const isAuto = raw.length < 25 ? score >= AUTO_REPLY_THRESHOLD && seen.has("diz que é mensagem automática") : score >= AUTO_REPLY_THRESHOLD;
  return { isAuto, score, reasons };
}

const OWNER_KEYS = ["responsavel", "dono", "dona", "proprietario", "proprietaria", "socio", "socia", "socio_administrador", "decisor", "gestor", "gestora", "contato_responsavel", "nome_do_responsavel", "nome_responsavel"];

/** Primeiro nome do responsável, se a planilha tiver a coluna (Responsável, Dono, Sócio...). */
export function ownerFromRow(row: LeadRow | null | undefined): string {
  if (!row) return "";
  const byKey = new Map(Object.entries(row).map(([k, v]) => [normalizeKey(k), (v ?? "").trim()]));
  for (const k of OWNER_KEYS) {
    const v = byKey.get(k);
    if (!v) continue;
    const name = firstName(v.replace(/[^\p{L}\s'-]/gu, " "));
    if (name.length >= 2) return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
  }
  return "";
}

/** Texto do pedido para falar com o responsável. */
export function botBreakerText(cfg: BotBreakerConfig, vars: { responsavel?: string; empresa?: string; sistema: string }): string {
  const tpl = vars.responsavel ? cfg.message_with_owner : cfg.message;
  return renderTemplate(tpl, { ...vars, responsavel: vars.responsavel ?? "", empresa: vars.empresa ?? "" })
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

/** Espera sorteada antes do envio (ms). */
export function botBreakerDelayMs(cfg: BotBreakerConfig, rand = Math.random): number {
  return Math.round((cfg.min_delay_s + rand() * (cfg.max_delay_s - cfg.min_delay_s)) * 1000);
}

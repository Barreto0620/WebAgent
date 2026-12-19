/**
 * Plantão: aviso enviado no WhatsApp do analista da vez quando o robô
 * passa um lead para atendimento humano. Usado pela API e pela prévia do painel.
 */
import { firstName } from "./template";
import { formatPhone } from "./phone";

export type OnCallReason = "unrecognized" | "media" | "option" | "menu_off" | "bot_break" | "test";

export const ONCALL_REASONS: Record<OnCallReason, string> = {
  unrecognized: "O lead escreveu algo que o robô não reconheceu",
  media: "O lead enviou áudio, foto ou arquivo",
  option: "O lead pediu para falar com um especialista",
  menu_off: "O menu do robô está desligado",
  bot_break: "Uma pessoa respondeu depois que o robô do lead atendeu (peça o responsável)",
  test: "Teste de aviso (nenhum lead envolvido)",
};

export interface OnCallAlertInput {
  analystName: string;
  systemName: string;
  /** Nome do estabelecimento (nome do contato/lead) */
  establishment: string | null;
  /** Telefone do lead em E.164 sem "+" */
  phone: string;
  protocol: string;
  reason: OnCallReason;
  /** Opção escolhida no menu, quando houver */
  option?: string | null;
  /** Última mensagem do lead */
  lastMessage?: string | null;
  link: string;
}

const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

export function oncallAlertText(i: OnCallAlertInput): string {
  const who = firstName(i.analystName) || i.analystName;
  const last = (i.lastMessage ?? "").replace(/\s+/g, " ").trim();
  return [
    `🔔 *Novo lead aguardando atendimento — ${i.systemName}*`,
    "",
    `Olá, ${who}! Você é o analista de plantão da vez.`,
    "",
    `🏢 *Estabelecimento:* ${i.establishment?.trim() || "Não informado"}`,
    `📞 *Contato:* ${formatPhone(i.phone)}`,
    `🧾 *Protocolo:* ${i.protocol}`,
    `📌 *Motivo:* ${ONCALL_REASONS[i.reason]}${i.option ? ` (“${i.option}”)` : ""}`,
    ...(last ? [`💬 *Mensagem do lead:* “${clip(last, 300)}”`] : []),
    "",
    "Por favor, acesse o painel e responda o lead de forma profissional e completa, com todas as informações que ele precisa:",
    i.link,
  ].join("\n");
}

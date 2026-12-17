/**
 * Notificações no celular (Web Push): formato do aviso, usado pela API (envio)
 * e pelo painel (service worker e prévia). Sem dependências de Node ou navegador.
 */

export type PushKind = "message" | "handoff" | "transfer" | "test";

/** Conteúdo que o service worker recebe (cifrado de ponta a ponta pelo protocolo Web Push). */
export interface PushPayload {
  v: 1;
  kind: PushKind;
  /** Nome do contato (ou "Teste de notificação") */
  title: string;
  /** Prévia da mensagem */
  body: string;
  conversationId: string | null;
  systemName: string;
  /** Caminho no painel para abrir ao tocar (sempre relativo, ex.: /atendimento?c=…) */
  url: string;
  /** Agrupa avisos da mesma conversa numa notificação só (como o WhatsApp) */
  tag: string;
  /** Momento do evento (ms) */
  ts: number;
}

/**
 * Serviços de push oficiais dos navegadores. A API só envia para eles:
 * o endereço vem do navegador e, sem essa trava, alguém poderia fazer a API
 * chamar endereços internos (SSRF).
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge (Android), Samsung Internet, Opera
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/, // Firefox
  /^push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/, // Safari / iPhone (app instalado na Tela de Início)
  /^[a-z0-9-]+\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/, // Edge no Windows
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (endpoint.length > 1024) return false;
  try {
    const u = new URL(endpoint);
    if (u.protocol !== "https:" || u.port || u.username || u.password) return false;
    return PUSH_HOSTS.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
}

const clip = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

const MEDIA_LABEL: Record<string, string> = {
  image: "📷 Foto",
  video: "🎥 Vídeo",
  audio: "🎤 Áudio",
  document: "📄 Documento",
  sticker: "Figurinha",
  location: "📍 Localização",
  contact: "👤 Contato",
  other: "Nova mensagem",
};

/** Prévia curta, como na barra de notificações do WhatsApp. */
export function pushPreview(type: string, body: string | null | undefined): string {
  const text = (body ?? "").replace(/\s+/g, " ").trim();
  if (type === "text") return clip(text || "Nova mensagem", 160);
  const label = MEDIA_LABEL[type] ?? "Nova mensagem";
  return clip(text ? `${label} · ${text}` : label, 160);
}

export interface PushTextInput {
  kind: PushKind;
  contactName: string;
  preview: string;
  systemName: string;
  protocol?: string | null;
  /** Quem transferiu (só "transfer") */
  byName?: string | null;
}

/** Título e texto do aviso para cada situação. */
export function pushText(i: PushTextInput): { title: string; body: string } {
  const name = clip(i.contactName.trim() || "Contato", 60);
  switch (i.kind) {
    case "handoff":
      return { title: `🔥 Novo lead · ${name}`, body: clip(`Aguardando atendimento em ${i.systemName}. ${i.preview}`, 180) };
    case "transfer":
      return {
        title: `↪️ ${name}`,
        body: clip(`${i.byName ? `${i.byName} transferiu` : "Transferida"} para você${i.protocol ? ` · ${i.protocol}` : ""}. ${i.preview}`, 180),
      };
    case "test":
      return { title: "🔔 Notificações ativadas", body: `Tudo certo! Você vai receber os avisos do ${i.systemName} neste aparelho.` };
    default:
      return { title: name, body: i.preview };
  }
}

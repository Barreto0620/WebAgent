import type { FastifyBaseLogger } from "fastify";
import { botBreakerConfig, botBreakerDelayMs, botBreakerText, detectAutoReply, ownerFromRow, type LeadRow } from "@webagent/shared";
import { db } from "../lib/supabase";
import { previewFor, type InboundMessage } from "../evolution/parse";
import { CANCELLED_PREFIX, queueText } from "./outbound";
import type { SystemContext } from "./automations";

const CANCELLED_HUMAN = `${CANCELLED_PREFIX} uma pessoa respondeu antes do envio.`;

interface ConversationRef {
  id: string;
  status: string;
  bot_state: unknown;
}

/** Lead de campanha que ainda não teve resposta de uma pessoa (o robô do lead não conta). */
async function openLead(systemId: string, contactId: string) {
  const { data } = await db
    .from("campaign_recipients")
    .select("id, lead_name, row_data, last_sent_at, auto_replies, bot_break_at, stage, funnel")
    .eq("system_id", systemId)
    .eq("contact_id", contactId)
    .gte("step", 1)
    .is("replied_at", null)
    .order("last_sent_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  return data;
}

async function note(systemId: string, conversationId: string, body: string) {
  await db.from("messages").insert({
    system_id: systemId,
    conversation_id: conversationId,
    direction: "out",
    sender_type: "system",
    type: "text",
    body,
    status: "sent",
    is_internal: true,
  });
}

/**
 * Quebra-robô. Se a mensagem do lead é a resposta automática do WhatsApp Business dele:
 * - não vai para a Fila, não avisa o plantão e não encerra os acompanhamentos (+3/+7 dias);
 * - na primeira vez, agenda UM pedido para falar com o responsável (espera de 1,5 a 4 min);
 * - nas seguintes, não responde nada (evita conversa entre robôs e protege o número).
 * Devolve true quando tratou a mensagem.
 */
export async function handleLeadAutoReply(
  ctx: SystemContext,
  conversation: ConversationRef,
  contactId: string,
  msg: InboundMessage,
  log: FastifyBaseLogger,
): Promise<boolean> {
  const cfg = botBreakerConfig(ctx.settings.bot_breaker);
  // Atendente já conversando: quem decide é ele
  if (!cfg.enabled || msg.type !== "text" || conversation.status === "open") return false;

  const lead = await openLead(ctx.id, contactId);
  if (!lead) return false;

  const seconds = lead.last_sent_at ? (msg.timestamp.getTime() - new Date(lead.last_sent_at).getTime()) / 1000 : null;
  const verdict = detectAutoReply({ text: msg.body, secondsSinceOurMessage: seconds });
  if (!verdict.isAuto) return false;

  log.info({ conversation: conversation.id, score: verdict.score, reasons: verdict.reasons }, "resposta automática do lead reconhecida");

  await db
    .from("campaign_recipients")
    .update({
      auto_replies: (lead.auto_replies ?? 0) + 1,
      ...(lead.stage ? {} : { stage: "robo" }),
      ...(lead.bot_break_at ? {} : { funnel: [...(lead.funnel ?? []), "Robô do lead respondeu"].slice(-20) }),
    })
    .eq("id", lead.id);

  // Fica fora da Fila: aguardando uma pessoa do outro lado
  await db
    .from("conversations")
    .update({
      last_message_at: msg.timestamp.toISOString(),
      last_message_preview: previewFor(msg.type, msg.body),
      ...(conversation.status === "queued" ? { status: "pending" as const } : {}),
    })
    .eq("id", conversation.id);

  const signals = verdict.reasons.join(", ");

  // Um pedido por lead, mesmo com várias respostas automáticas chegando juntas (quem gravar primeiro envia)
  const { data: claimed } = await db
    .from("campaign_recipients")
    .update({ bot_break_at: new Date().toISOString() })
    .eq("id", lead.id)
    .is("bot_break_at", null)
    .select("id");

  if (!claimed?.length) {
    await note(ctx.id, conversation.id, `🤖 Outra resposta automática do WhatsApp do lead (${signals}). Nada foi respondido, para não criar conversa entre robôs.`);
    return true;
  }

  const owner = ownerFromRow(lead.row_data as LeadRow);
  const body = botBreakerText(cfg, { responsavel: owner || undefined, empresa: lead.lead_name ?? "", sistema: ctx.name });
  const delayMs = botBreakerDelayMs(cfg);
  const messageId = await queueText({
    systemId: ctx.id,
    conversationId: conversation.id,
    body,
    senderType: "bot",
    delayMs,
    typingMs: Math.min(6000, 1500 + body.length * 25),
  });
  await db.from("campaign_recipients").update({ bot_break_message_id: messageId }).eq("id", lead.id);

  // Conversa com o menu: a próxima resposta de uma pessoa vai direto para o atendente
  const state = conversation.bot_state as Record<string, unknown> | null;
  if (conversation.status === "bot" && state) {
    await db.from("conversations").update({ bot_state: { ...state, after_break: true } }).eq("id", conversation.id);
  }

  const minutes = Math.max(1, Math.round(delayMs / 60_000));
  await note(
    ctx.id,
    conversation.id,
    `🤖 O WhatsApp do lead respondeu sozinho (${signals}).\nO pedido para falar com ${owner ? `*${owner}*` : "o responsável"} sai em cerca de ${minutes} min. A conversa só vai para a Fila quando uma pessoa responder.`,
  );
  return true;
}

/** Uma pessoa respondeu: cancela o pedido do quebra-robô que ainda está esperando para sair. */
export async function cancelPendingBotBreak(systemId: string, contactId: string) {
  const { data } = await db
    .from("campaign_recipients")
    .select("bot_break_message_id")
    .eq("system_id", systemId)
    .eq("contact_id", contactId)
    .is("replied_at", null)
    .not("bot_break_message_id", "is", null);
  const ids = (data ?? []).map((r) => r.bot_break_message_id!).filter(Boolean);
  if (!ids.length) return;
  await db.from("messages").update({ status: "failed", error: CANCELLED_HUMAN }).in("id", ids).eq("status", "queued");
}

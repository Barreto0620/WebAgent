import type { Enums } from "@webagent/shared";
import { db } from "../lib/supabase";
import { enqueueOutbound } from "../queues";
import { evolution } from "../evolution/client";

interface QueueTextParams {
  systemId: string;
  conversationId: string;
  body: string;
  senderType: Extract<Enums<"sender_type">, "agent" | "bot" | "system">;
  senderId?: string | null;
  /** "digitando…" antes de enviar (campanhas). */
  typingMs?: number;
  /** Espera antes de enviar (ms). A mensagem já aparece na conversa como "na fila". */
  delayMs?: number;
}

/** Registra a mensagem como "queued" e agenda o envio. A fila garante intervalo entre envios. */
export async function queueText(p: QueueTextParams) {
  const { data, error } = await db
    .from("messages")
    .insert({
      system_id: p.systemId,
      conversation_id: p.conversationId,
      direction: "out",
      sender_type: p.senderType,
      sender_id: p.senderId ?? null,
      type: "text",
      body: p.body,
      status: "queued",
    })
    .select("id")
    .single();
  if (error) throw error;

  await db
    .from("conversations")
    .update({ last_message_at: new Date().toISOString(), last_message_preview: p.body.slice(0, 140) })
    .eq("id", p.conversationId);

  await enqueueOutbound(data.id, p.delayMs ?? 0, p.typingMs);
  return data.id;
}

export const CANCELLED_DISCARDED = "Cancelada: conversa desconsiderada.";
export const CANCELLED_PREFIX = "Cancelada:";

/** Executado pelo worker: envia de fato pela Evolution. */
export async function deliverMessage(messageId: string, typingMs?: number) {
  const { data: msg, error } = await db
    .from("messages")
    .select("id, body, status, error, conversation_id, conversations!inner(id, channel_id, discarded_at, contacts!inner(phone), channels!inner(instance_name, status))")
    .eq("id", messageId)
    .single();
  if (error || !msg) throw new Error(`Mensagem ${messageId} não encontrada`);
  if (msg.status !== "queued" && msg.status !== "failed") return; // já enviada
  if (msg.status === "failed" && msg.error?.startsWith(CANCELLED_PREFIX)) return; // cancelada antes de sair

  const conv = msg.conversations as unknown as {
    discarded_at: string | null;
    contacts: { phone: string };
    channels: { instance_name: string; status: string };
  };
  // Conversa desconsiderada (teste/engano): nada mais sai para o contato
  if (conv.discarded_at) {
    await db.from("messages").update({ status: "failed", error: CANCELLED_DISCARDED }).eq("id", messageId);
    return;
  }
  if (conv.channels.status !== "connected") {
    const reason = "WhatsApp desconectado. Reconecte o número em Canais e reenvie.";
    await db.from("messages").update({ status: "failed", error: reason }).eq("id", messageId);
    throw new Error(reason);
  }

  try {
    const res = await evolution.sendText(conv.channels.instance_name, conv.contacts.phone, msg.body ?? "", typingMs);
    await db
      .from("messages")
      .update({ status: "sent", external_id: res.key?.id ?? null, error: null })
      .eq("id", messageId);
  } catch (err) {
    await db
      .from("messages")
      .update({ status: "failed", error: err instanceof Error ? err.message.slice(0, 500) : "Falha no envio" })
      .eq("id", messageId);
    throw err;
  }
}

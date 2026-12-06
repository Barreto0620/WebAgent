import type { FastifyBaseLogger } from "fastify";
import { oncallAlertText, type OnCallReason } from "@webagent/shared";
import { config } from "../config";
import { db } from "../lib/supabase";
import { evolution } from "../evolution/client";
import { enqueueAlert } from "../queues";

/**
 * Plantão: quando o robô passa um lead para humano, avisa no WhatsApp o
 * analista da vez (rodízio feito no banco por oncall_next, sem corrida).
 * Nunca derruba o atendimento: qualquer falha fica registrada em oncall_alerts.
 */
export async function notifyOnCall(
  p: { systemId: string; systemName: string; conversationId: string; reason: OnCallReason; option?: string | null; lastMessage?: string | null },
  log: FastifyBaseLogger,
): Promise<void> {
  try {
    const { data: settings } = await db.from("system_settings").select("oncall_enabled").eq("system_id", p.systemId).single();
    if (!settings?.oncall_enabled) return;

    const { data: picked, error } = await db.rpc("oncall_next", { p_system: p.systemId });
    if (error) throw error;
    const analyst = picked?.[0];
    if (!analyst) return; // ninguém ativo: o lead continua na Fila do painel

    const { data: conv } = await db
      .from("conversations")
      .select("id, protocol, contacts!inner(name, push_name, phone)")
      .eq("id", p.conversationId)
      .single();
    if (!conv) return;
    const contact = conv.contacts as unknown as { name: string | null; push_name: string | null; phone: string };

    const body = oncallAlertText({
      analystName: analyst.name,
      systemName: p.systemName,
      establishment: contact.name ?? contact.push_name,
      phone: contact.phone,
      protocol: conv.protocol,
      reason: p.reason,
      option: p.option,
      lastMessage: p.lastMessage,
      link: `${config.PUBLIC_APP_URL}/atendimento?c=${conv.id}`,
    });

    const { data: alert, error: insErr } = await db
      .from("oncall_alerts")
      .insert({
        system_id: p.systemId,
        conversation_id: conv.id,
        analyst_id: analyst.id,
        analyst_name: analyst.name,
        phone: analyst.phone,
        reason: p.reason,
        body,
      })
      .select("id")
      .single();
    if (insErr) throw insErr;

    // Analista com conta no painel: a conversa já aparece em "Meus" para ele
    if (analyst.user_id) {
      const { data: member } = await db
        .from("system_members")
        .select("user_id")
        .eq("system_id", p.systemId)
        .eq("user_id", analyst.user_id)
        .maybeSingle();
      if (member) await db.from("conversations").update({ assignee_id: analyst.user_id, status: "open" }).eq("id", conv.id);
    }

    await enqueueAlert(alert.id);
    log.info({ conversation: conv.id, analyst: analyst.id, reason: p.reason }, "plantão avisado");
  } catch (err) {
    log.error({ err, conversation: p.conversationId }, "falha ao avisar o plantão");
  }
}

/** Aviso de teste (botão no painel): mesmo texto, com dados fictícios. */
export async function queueTestAlert(systemId: string, analystId: string) {
  const [{ data: analyst }, { data: system }] = await Promise.all([
    db.from("oncall_analysts").select("id, name, phone").eq("system_id", systemId).eq("id", analystId).single(),
    db.from("systems").select("name, protocol_prefix").eq("id", systemId).single(),
  ]);
  if (!analyst || !system) return null;
  const body = oncallAlertText({
    analystName: analyst.name,
    systemName: system.name,
    establishment: "Estabelecimento de Teste",
    phone: "5511900000000",
    protocol: `${system.protocol_prefix}-TESTE`,
    reason: "test",
    lastMessage: "Mensagem de exemplo do lead",
    link: `${config.PUBLIC_APP_URL}/plantao`,
  });
  const { data: alert, error } = await db
    .from("oncall_alerts")
    .insert({ system_id: systemId, analyst_id: analyst.id, analyst_name: analyst.name, phone: analyst.phone, reason: "test", body })
    .select("id")
    .single();
  if (error) throw error;
  await enqueueAlert(alert.id);
  return alert.id;
}

/** Executado pelo worker de envio: manda o aviso pelo número do sistema. */
export async function deliverAlert(alertId: string) {
  const { data: alert } = await db.from("oncall_alerts").select("id, system_id, phone, body, status, conversation_id").eq("id", alertId).single();
  if (!alert || alert.status === "sent") return;

  // Mesmo número da conversa; no teste (sem conversa), o número conectado do sistema
  let channel: { instance_name: string; status: string } | null = null;
  if (alert.conversation_id) {
    const { data } = await db.from("conversations").select("channels!inner(instance_name, status)").eq("id", alert.conversation_id).maybeSingle();
    channel = (data?.channels as unknown as { instance_name: string; status: string } | undefined) ?? null;
  }
  if (!channel || channel.status !== "connected") {
    const { data } = await db
      .from("channels")
      .select("instance_name, status")
      .eq("system_id", alert.system_id)
      .eq("status", "connected")
      .limit(1)
      .maybeSingle();
    channel = data ?? channel;
  }
  if (!channel || channel.status !== "connected") {
    const reason = "WhatsApp do sistema desconectado: o aviso não pôde ser enviado.";
    await db.from("oncall_alerts").update({ status: "failed", error: reason }).eq("id", alertId);
    throw new Error(reason);
  }

  try {
    await evolution.sendText(channel.instance_name, alert.phone, alert.body);
    await db.from("oncall_alerts").update({ status: "sent", sent_at: new Date().toISOString(), error: null }).eq("id", alertId);
  } catch (err) {
    await db
      .from("oncall_alerts")
      .update({ status: "failed", error: err instanceof Error ? err.message.slice(0, 500) : "Falha no envio" })
      .eq("id", alertId);
    throw err;
  }
}

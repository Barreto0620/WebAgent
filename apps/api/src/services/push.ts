import webpush, { WebPushError, type PushSubscription } from "web-push";
import type { FastifyBaseLogger } from "fastify";
import { isAllowedPushEndpoint, maskPhone, pushText, type PushPayload } from "@webagent/shared";
import { config } from "../config";
import { db } from "../lib/supabase";
import { enqueuePush, type PushJob } from "../queues";

/**
 * Notificações no celular (Web Push / PWA), como no WhatsApp.
 *
 * Quem recebe:
 *  · conversa com atendente → só o atendente (todos os aparelhos dele);
 *  · conversa na Fila (sem atendente) → analistas de plantão ativos com conta no painel
 *    + quem deixou "Avisar também da Fila" ligado no aparelho;
 *  · transferência / teste → só a pessoa indicada.
 * Nunca derruba o recebimento de mensagens: falhas só vão para o log.
 */

export const pushEnabled = Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY);
if (pushEnabled) {
  webpush.setVapidDetails(config.VAPID_SUBJECT || config.PUBLIC_APP_URL, config.VAPID_PUBLIC_KEY!, config.VAPID_PRIVATE_KEY!);
}

/** Agenda o aviso sem atrasar o webhook (o envio roda no worker "push"). */
export async function queuePush(job: PushJob, log: FastifyBaseLogger, jobId?: string) {
  if (!pushEnabled) return;
  try {
    await enqueuePush(job, jobId);
  } catch (err) {
    log.warn({ err, kind: job.kind, conversation: job.conversationId }, "falha ao agendar notificação no celular");
  }
}

interface SubRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  scope: string;
}

interface ConvRow {
  id: string;
  system_id: string;
  status: string;
  assignee_id: string | null;
  protocol: string;
  last_message_preview: string | null;
  contacts: { name: string | null; push_name: string | null; phone: string };
  systems: { name: string };
}

/** Quem recebe o aviso da Fila: plantão ativo (com conta) e quem pediu avisos da Fila. */
async function queueRecipients(systemId: string): Promise<{ members: Set<string>; oncall: Set<string> }> {
  const [{ data: members }, { data: settings }, { data: analysts }] = await Promise.all([
    db.from("system_members").select("user_id").eq("system_id", systemId),
    db.from("system_settings").select("oncall_enabled").eq("system_id", systemId).maybeSingle(),
    db.from("oncall_analysts").select("user_id").eq("system_id", systemId).eq("active", true).not("user_id", "is", null),
  ]);
  const memberSet = new Set((members ?? []).map((m) => m.user_id));
  const oncall = new Set(
    settings?.oncall_enabled ? (analysts ?? []).map((a) => a.user_id!).filter((id) => memberSet.has(id)) : [],
  );
  return { members: memberSet, oncall };
}

async function subscriptionsFor(userIds: string[]): Promise<SubRow[]> {
  if (userIds.length === 0) return [];
  const { data } = await db.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth, scope").in("user_id", userIds);
  return (data ?? []) as SubRow[];
}

/** Executado pelo worker: decide quem recebe e envia para cada aparelho. */
export async function deliverPush(job: PushJob, log: FastifyBaseLogger): Promise<{ sent: number; removed: number }> {
  if (!pushEnabled) return { sent: 0, removed: 0 };

  let payload: PushPayload;
  let subs: SubRow[];

  if (job.kind === "test") {
    if (!job.targetUserId) return { sent: 0, removed: 0 };
    const { title, body } = pushText({ kind: "test", contactName: "", preview: "", systemName: job.systemName ?? "WebAgent" });
    payload = { v: 1, kind: "test", title, body, conversationId: null, systemName: job.systemName ?? "WebAgent", url: "/atendimento", tag: "webagent-test", ts: Date.now() };
    subs = await subscriptionsFor([job.targetUserId]);
  } else {
    if (!job.conversationId) return { sent: 0, removed: 0 };
    const { data } = await db
      .from("conversations")
      .select("id, system_id, status, assignee_id, protocol, last_message_preview, contacts!inner(name, push_name, phone), systems!inner(name)")
      .eq("id", job.conversationId)
      .maybeSingle();
    const conv = data as unknown as ConvRow | null;
    if (!conv) return { sent: 0, removed: 0 };
    // Robô ainda conversando ou já encerrada (descadastro, CSAT): sem aviso
    if (conv.status === "resolved" || (job.kind === "message" && conv.status === "bot")) return { sent: 0, removed: 0 };

    const contact = conv.contacts;
    const contactName = contact.name || contact.push_name || maskPhone(contact.phone);
    const preview = job.preview ?? conv.last_message_preview ?? "Nova mensagem";
    const { title, body } = pushText({ kind: job.kind, contactName, preview, systemName: conv.systems.name, protocol: conv.protocol, byName: job.byName });
    payload = {
      v: 1,
      kind: job.kind,
      title,
      body,
      conversationId: conv.id,
      systemName: conv.systems.name,
      url: `/atendimento?c=${conv.id}`,
      tag: `conv-${conv.id}`,
      ts: Date.now(),
    };

    if (job.targetUserId) {
      subs = await subscriptionsFor([job.targetUserId]);
    } else if (conv.assignee_id) {
      subs = await subscriptionsFor([conv.assignee_id]);
    } else {
      const { members, oncall } = await queueRecipients(conv.system_id);
      // Aparelhos de integrantes do sistema: plantão sempre; os demais só se pediram avisos da Fila
      subs = (await subscriptionsFor([...members])).filter((s) => oncall.has(s.user_id) || s.scope === "all");
    }
  }

  if (job.actorId) subs = subs.filter((s) => s.user_id !== job.actorId);
  if (subs.length === 0) return { sent: 0, removed: 0 };

  const json = JSON.stringify(payload);
  let sent = 0;
  let removed = 0;
  const transient: unknown[] = [];

  await Promise.all(
    subs.map(async (s) => {
      // Endereço fora dos serviços oficiais de push: nunca chamar (proteção contra SSRF)
      if (!isAllowedPushEndpoint(s.endpoint)) {
        await db.from("push_subscriptions").delete().eq("id", s.id);
        removed++;
        return;
      }
      const sub: PushSubscription = { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } };
      try {
        // urgency high: o Android entrega na hora mesmo com o celular em economia de bateria
        await webpush.sendNotification(sub, json, { TTL: 6 * 3600, urgency: "high", timeout: 10_000 });
        sent++;
        await db.from("push_subscriptions").update({ last_success_at: new Date().toISOString(), failures: 0 }).eq("id", s.id);
      } catch (err) {
        const status = err instanceof WebPushError ? err.statusCode : 0;
        if (status === 404 || status === 410 || status === 403) {
          // Aparelho desinstalou o app, limpou dados ou as chaves VAPID mudaram: assinatura morta
          await db.from("push_subscriptions").delete().eq("id", s.id);
          removed++;
        } else {
          // Conta falhas seguidas; o banco apaga o aparelho que falha há muito tempo
          await db.rpc("push_subscription_failed", { p_id: s.id }).then(
            () => undefined,
            () => undefined,
          );
          transient.push(err);
          log.warn({ status, err: err instanceof Error ? err.message : String(err) }, "falha ao enviar notificação no celular");
        }
      }
    }),
  );

  // Nenhum aparelho recebeu por falha passageira (rede, 5xx, 429): tenta de novo pela fila
  if (sent === 0 && transient.length > 0 && transient.length === subs.length - removed) {
    throw new Error("Serviço de push indisponível no momento");
  }
  return { sent, removed };
}

import { Queue } from "bullmq";
import { createRedis } from "./lib/redis";

export const connection = createRedis();

export interface OutboundJob {
  /** Mensagem de conversa (tabela messages) */
  messageId?: string;
  /** Aviso ao analista de plantão (tabela oncall_alerts) */
  alertId?: string;
  /** Tempo de "digitando…" antes de enviar (campanhas). */
  typingMs?: number;
}

export const outboundQueue = new Queue<OutboundJob>("outbound", {
  connection,
  defaultJobOptions: {
    attempts: 4,
    backoff: { type: "exponential", delay: 5_000 },
    removeOnComplete: { age: 86_400, count: 5_000 },
    removeOnFail: { age: 7 * 86_400 },
  },
});

/** Aviso de plantão: mesma fila (1 envio por vez), sem furar o intervalo de proteção do número. */
export async function enqueueAlert(alertId: string) {
  await outboundQueue.add("alert", { alertId }, { jobId: `alert-${alertId}` });
}

export const maintenanceQueue = new Queue("maintenance", {
  connection,
  defaultJobOptions: { attempts: 5, backoff: { type: "exponential", delay: 60_000 }, removeOnComplete: 50, removeOnFail: 200 },
});

export async function enqueueOutbound(messageId: string, delayMs = 0, typingMs?: number) {
  await outboundQueue.add("send", typingMs ? { messageId, typingMs } : { messageId }, { jobId: `msg-${messageId}`, delay: delayMs });
}

/**
 * Campanhas: um "despachante" por número (sistema). Só existe um trabalho por sistema na fila
 * (jobId fixo), então o número nunca envia em dobro, mesmo com vários lotes agendados.
 * O intervalo entre envios fica gravado no banco (campaign_dispatch.next_at): acordar o despachante
 * antes da hora não envia nada, só recalcula a espera.
 */
export interface CampaignJob {
  systemId?: string;
  /** Formato antigo (um trabalho por campanha): convertido para o despachante do sistema. */
  campaignId?: string;
}

export const campaignsQueue = new Queue<CampaignJob>("campaigns", {
  connection,
  defaultJobOptions: { attempts: 1, removeOnComplete: true, removeOnFail: true },
});

const dispatchJobId = (systemId: string) => `disp-${systemId}`;
const wakeKey = (systemId: string) => `webagent:campaign-wake:${systemId}`;

/** Agenda o despachante do sistema. delay 0 = acordar agora (recalcula tudo a partir do banco). */
export async function scheduleDispatch(systemId: string, delayMs: number) {
  const delay = Math.max(0, Math.round(delayMs));
  const jobId = dispatchJobId(systemId);
  const job = await campaignsQueue.getJob(jobId);
  if (job) {
    const state = await job.getState();
    if (state === "delayed") {
      if (delay === 0) await job.promote().catch(() => undefined);
      else await job.changeDelay(delay).catch(() => undefined);
      return;
    }
    if (state === "waiting" || state === "prioritized" || state === "waiting-children") return;
    if (state === "active") {
      // Está rodando agora: ao terminar, roda de novo em seguida
      await connection.set(wakeKey(systemId), "1", "PX", 3_600_000);
      return;
    }
    await job.remove().catch(() => undefined);
  }
  await campaignsQueue.add("dispatch", { systemId }, { jobId, delay });
}

export const wakeDispatcher = (systemId: string) => scheduleDispatch(systemId, 0);

/** Lido pelo worker ao terminar um passo: alguém pediu para acordar enquanto rodava? */
export async function consumeWake(systemId: string) {
  const key = wakeKey(systemId);
  const v = await connection.get(key);
  if (v) await connection.del(key);
  return Boolean(v);
}

/** Garante que existe um trabalho para o sistema (usado pela varredura de segurança). */
export async function ensureDispatcher(systemId: string) {
  const job = await campaignsQueue.getJob(dispatchJobId(systemId));
  if (!job) await campaignsQueue.add("dispatch", { systemId }, { jobId: dispatchJobId(systemId) });
}

/** Notificações no celular (Web Push): rápidas, várias em paralelo, sem passar pela fila do WhatsApp. */
export interface PushJob {
  kind: "message" | "handoff" | "transfer" | "test";
  conversationId?: string;
  /** Prévia já pronta (mensagem recebida) */
  preview?: string;
  /** Só para esta pessoa (transferência, teste) */
  targetUserId?: string;
  /** Quem fez a ação: não recebe o próprio aviso */
  actorId?: string;
  /** Nome de quem transferiu */
  byName?: string;
  /** Teste: nome do sistema para o texto */
  systemName?: string;
}

export const pushQueue = new Queue<PushJob>("push", {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 3_000 },
    removeOnComplete: { age: 3_600, count: 2_000 },
    removeOnFail: { age: 86_400 },
  },
});

export async function enqueuePush(job: PushJob, jobId?: string) {
  await pushQueue.add(job.kind, job, jobId ? { jobId } : undefined);
}

export const publishingQueue = new Queue<{ postId: string }>("publishing", {
  connection,
  defaultJobOptions: { attempts: 1, removeOnComplete: 500, removeOnFail: 500 },
});

export async function schedulePublish(postId: string, delayMs: number) {
  await publishingQueue.add("publish", { postId }, { jobId: `post-${postId}-${Date.now()}`, delay: Math.max(0, Math.round(delayMs)) });
}

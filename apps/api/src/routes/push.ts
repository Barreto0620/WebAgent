import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "../lib/supabase";
import { requireSystemRole, requireUser } from "../lib/auth";
import { badRequest, notFound } from "../lib/errors";
import { deliverPush, pushEnabled, queuePush } from "../services/push";

const testSchema = z.object({ systemId: z.uuid() });
const transferSchema = z.object({ conversationId: z.uuid() });

export async function pushRoutes(app: FastifyInstance) {
  // O painel pergunta se os avisos no celular estão configurados no servidor
  app.get("/push/status", async (req) => {
    await requireUser(req);
    return { enabled: pushEnabled };
  });

  // Teste: manda um aviso para todos os aparelhos de quem pediu (na hora, sem fila)
  app.post("/push/test", { config: { rateLimit: { max: 6, timeWindow: "1 minute" } } }, async (req) => {
    const user = await requireUser(req);
    const { systemId } = testSchema.parse(req.body);
    await requireSystemRole(user.id, systemId);
    if (!pushEnabled) throw badRequest("As notificações no celular ainda não foram configuradas no servidor (chaves VAPID).");
    const { data: system } = await db.from("systems").select("name").eq("id", systemId).maybeSingle();
    const r = await deliverPush({ kind: "test", targetUserId: user.id, systemName: system?.name ?? "WebAgent" }, req.log);
    if (r.sent === 0) throw badRequest("Nenhum aparelho recebeu o teste. Ative as notificações neste aparelho e tente de novo.");
    return { ok: true, sent: r.sent };
  });

  // Conversa transferida no painel: avisa no celular quem recebeu
  app.post("/push/transfer", { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } }, async (req) => {
    const user = await requireUser(req);
    const { conversationId } = transferSchema.parse(req.body);
    const { data: conv } = await db.from("conversations").select("id, system_id, assignee_id, status").eq("id", conversationId).maybeSingle();
    if (!conv) throw notFound("Conversa não encontrada.");
    await requireSystemRole(user.id, conv.system_id);
    if (!conv.assignee_id || conv.assignee_id === user.id || conv.status === "resolved") return { ok: true, queued: false };
    const { data: me } = await db.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
    await queuePush(
      { kind: "transfer", conversationId: conv.id, targetUserId: conv.assignee_id, actorId: user.id, byName: me?.full_name?.trim().split(" ")[0] || undefined },
      req.log,
    );
    return { ok: true, queued: true };
  });
}

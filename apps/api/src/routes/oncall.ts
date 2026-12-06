import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireSystemRole, requireUser } from "../lib/auth";
import { notFound } from "../lib/errors";
import { queueTestAlert } from "../services/oncall";

const testSchema = z.object({ systemId: z.uuid(), analystId: z.uuid() });

export async function oncallRoutes(app: FastifyInstance) {
  // Envia um aviso de teste para o WhatsApp de um analista (confere número e conexão)
  app.post("/oncall/test", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req) => {
    const user = await requireUser(req);
    const b = testSchema.parse(req.body);
    await requireSystemRole(user.id, b.systemId, "supervisor");
    const id = await queueTestAlert(b.systemId, b.analystId);
    if (!id) throw notFound("Analista não encontrado.");
    return { ok: true, alertId: id };
  });
}

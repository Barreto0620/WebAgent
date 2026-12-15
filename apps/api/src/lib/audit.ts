import type { Json } from "@webagent/shared";
import { db } from "./supabase";

/**
 * Registra uma ação de um integrante (aparece no histórico da campanha ou publicação).
 * Nunca derruba a operação principal: se o registro falhar, só avisa no log.
 */
export async function audit(entry: { systemId: string; actorId: string; action: string; entity: string; entityId: string; metadata?: Record<string, unknown> }) {
  const { error } = await db.from("audit_logs").insert({
    system_id: entry.systemId,
    actor_id: entry.actorId,
    action: entry.action,
    entity: entry.entity,
    entity_id: entry.entityId,
    metadata: (entry.metadata ?? {}) as NonNullable<Json>,
  });
  if (error) console.error(`[audit] falha ao registrar ${entry.action}: ${error.message}`);
}

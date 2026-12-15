import "server-only";
import type { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Quem criou algo que não existe mais no sistema (conta excluída). */
export const REMOVED_PERSON = "Usuário removido";

/**
 * Nomes de quem criou ou agiu em campanhas e publicações do sistema, por id.
 * Usa people_names (inclui ex-integrantes, que a RLS de perfis não mostra).
 */
export async function loadPeople(supabase: Supabase, systemId: string, ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!unique.length) return new Map();
  const { data } = await supabase.rpc("people_names", { p_system: systemId, p_ids: unique });
  return new Map((data ?? []).map((p) => [p.id, p.name]));
}

/** Nome do autor para exibição: sem autor gravado = conta removida. */
export function authorName(people: Map<string, string>, id: string | null | undefined): string {
  return (id && people.get(id)) || REMOVED_PERSON;
}

export interface HistoryEntry {
  id: number;
  action: string;
  actorName: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

/** Histórico de uma campanha ou publicação (mais recente primeiro). */
export async function loadHistory(supabase: Supabase, systemId: string, entity: "campaign" | "post", entityId: string): Promise<HistoryEntry[]> {
  const { data } = await supabase.rpc("entity_history", { p_system: systemId, p_entity: entity, p_entity_id: entityId });
  return (data ?? []).map((h) => ({
    id: h.id,
    action: h.action,
    actorName: h.actor_name,
    metadata: (h.metadata ?? {}) as Record<string, unknown>,
    createdAt: h.created_at,
  }));
}

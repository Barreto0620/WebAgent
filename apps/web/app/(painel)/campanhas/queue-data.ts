import "server-only";
import { startOfDayInZone, type LoteSettings, type Tables } from "@webagent/shared";
import type { createClient } from "@/lib/supabase/server";
import { authorName, loadPeople } from "@/lib/people";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Campaign = Tables<"campaigns">;

/** Lote da fila, já serializável para os componentes do painel. */
export interface QueueLote {
  id: string;
  name: string;
  status: "running" | "scheduled";
  running: boolean;
  scheduledAt: number | null;
  createdAt: number;
  /** Quem criou o lote */
  author: string;
  createdAtIso: string;
  total: number;
  sent: number;
  pending: number;
  sentToday: number;
  batchCount: number;
  started: boolean;
  respectDay: boolean;
  typing: boolean;
  settings: LoteSettings;
}

export interface QueueSnapshot {
  timezone: string;
  /** Quando o número pode enviar de novo (ms) */
  nextAllowedAt: number;
  note: string | null;
  updatedAt: number | null;
  lotes: QueueLote[];
}

export function loteSettings(c: Campaign): LoteSettings {
  return {
    minIntervalS: c.min_interval_s,
    maxIntervalS: c.max_interval_s,
    batchSize: c.batch_size,
    batchPauseMinS: c.batch_pause_min_s,
    batchPauseMaxS: c.batch_pause_max_s,
    windowEnabled: c.window_enabled,
    windowStart: c.window_start.slice(0, 5),
    windowEnd: c.window_end.slice(0, 5),
    dailyLimit: c.daily_limit,
    onOverflow: c.on_overflow === "stop" ? "stop" : "continue",
  };
}

export const pendingOf = (c: Pick<Campaign, "total" | "sent" | "failed" | "skipped">) => Math.max(0, c.total - c.sent - c.failed - c.skipped);

/** Fila do número: lotes enviando e agendados, na ordem em que o despachante vai atender. */
export async function loadQueue(supabase: Supabase, systemId: string, timezone: string): Promise<QueueSnapshot> {
  const [{ data: rows }, { data: state }] = await Promise.all([
    supabase.from("campaigns").select("*").eq("system_id", systemId).in("status", ["running", "scheduled"]).limit(200),
    supabase.from("campaign_dispatch").select("next_at, note, updated_at").eq("system_id", systemId).maybeSingle(),
  ]);
  const people = await loadPeople(supabase, systemId, (rows ?? []).map((c) => c.created_by));
  const dayStart = startOfDayInZone(new Date(), timezone);
  const running = (rows ?? []).filter((c) => c.status === "running");
  const today = new Map<string, number>();
  await Promise.all(
    running.map(async (c) => {
      const { count } = await supabase.from("campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", c.id).gte("last_sent_at", dayStart);
      today.set(c.id, count ?? 0);
    }),
  );

  const lotes: QueueLote[] = (rows ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    status: c.status as "running" | "scheduled",
    running: c.status === "running",
    scheduledAt: c.scheduled_at ? Date.parse(c.scheduled_at) : null,
    createdAt: Date.parse(c.created_at),
    author: authorName(people, c.created_by),
    createdAtIso: c.created_at,
    total: c.total,
    sent: c.sent,
    pending: pendingOf(c),
    sentToday: today.get(c.id) ?? 0,
    batchCount: c.batch_count,
    started: Boolean(c.started_at),
    respectDay: c.kind === "leads" && c.respect_day,
    typing: c.typing,
    settings: loteSettings(c),
  }));
  lotes.sort(
    (a, b) =>
      Number(b.running) - Number(a.running) ||
      (a.scheduledAt ?? -Infinity) - (b.scheduledAt ?? -Infinity) ||
      a.createdAt - b.createdAt,
  );

  return {
    timezone,
    nextAllowedAt: state?.next_at ? Date.parse(state.next_at) : 0,
    note: state?.note ?? null,
    updatedAt: state?.updated_at ? Date.parse(state.updated_at) : null,
    lotes,
  };
}

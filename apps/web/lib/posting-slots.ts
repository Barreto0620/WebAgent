import "server-only";
import { freePostingTimes, nextFreePosting, normalizePostingTimes, postingTimesOn, zonedParts, type PostingSlots } from "@webagent/shared";
import { isoToLocalInput } from "@/app/(painel)/publicacoes/shared";
import type { createClient } from "./supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
const DAY_MS = 86_400_000;

/** Horários fixos de postagem por sistema (sem configuração = fora do mapa). */
export async function loadPostingSlots(supabase: Supabase, systemIds: string[]): Promise<Map<string, PostingSlots>> {
  const { data, error } = await supabase.from("posting_slots").select("system_id, times, weekdays").in("system_id", systemIds);
  // Sem os horários o calendário continua útil: só não marca o que falta
  if (error) console.error("[posting_slots]", error.message);
  return new Map((data ?? []).map((r) => [r.system_id, { times: normalizePostingTimes(r.times), weekdays: r.weekdays }]));
}

export interface SlotChoices {
  slots: PostingSlots;
  /** Datas já ocupadas por outras publicações (AAAA-MM-DDTHH:mm, no fuso do sistema) */
  taken: string[];
  /** Próximo horário vazio */
  next: string | null;
  today: string;
}

/** Tudo que o editor precisa para sugerir horário: grade do sistema, o que já está ocupado e o próximo vazio. */
export async function loadSlotChoices(
  supabase: Supabase,
  system: { id: string; timezone: string },
  opts: { day?: string | null; excludeId?: string } = {},
): Promise<SlotChoices | null> {
  const slots = (await loadPostingSlots(supabase, [system.id])).get(system.id);
  if (!slots?.times.length) return null;
  const now = new Date();
  const dayMs = opts.day ? Date.parse(`${opts.day}T12:00:00Z`) : now.getTime();
  const { data } = await supabase
    .from("posts")
    .select("id, scheduled_at")
    .eq("system_id", system.id)
    .neq("status", "canceled")
    .gte("scheduled_at", new Date(Math.min(now.getTime(), dayMs) - 2 * DAY_MS).toISOString())
    .lt("scheduled_at", new Date(Math.max(now.getTime(), dayMs) + 62 * DAY_MS).toISOString())
    .order("scheduled_at")
    .limit(1000);
  const taken = (data ?? []).filter((p) => p.id !== opts.excludeId).map((p) => isoToLocalInput(p.scheduled_at, system.timezone));
  return {
    slots,
    taken,
    next: nextFreePosting(slots, taken, isoToLocalInput(now.toISOString(), system.timezone)),
    today: zonedParts(now, system.timezone).isoDate,
  };
}

/** Data e hora já preenchidas numa publicação nova: o horário clicado, o primeiro vazio do dia ou o próximo vazio. */
export function suggestPlannedAt(choices: SlotChoices | null, day: string | null, time: string | null): string {
  if (!day) return choices?.next ?? "";
  if (time) return `${day}T${time}`;
  if (choices) {
    // Hoje: prefere um horário que ainda não passou
    if (choices.next?.startsWith(day)) return choices.next;
    const busy = choices.taken.filter((t) => t.startsWith(day)).map((t) => t.slice(11, 16));
    const free = freePostingTimes(postingTimesOn(choices.slots, day), busy)[0];
    if (free) return `${day}T${free}`;
  }
  return `${day}T09:00`;
}

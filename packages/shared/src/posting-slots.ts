/**
 * Horários fixos de postagem de um sistema e o que ainda está sem conteúdo.
 * Datas e horas aqui são "de parede", no fuso do sistema: AAAA-MM-DD e HH:mm.
 */
export interface PostingSlots {
  /** "HH:mm", em ordem */
  times: string[];
  /** Dias em que se posta: 0 = domingo ... 6 = sábado */
  weekdays: number[];
}

export const MAX_POSTING_TIMES = 12;
/** Publicação até esta distância (min) de um horário fixo conta como o conteúdo dele: 19:15 ocupa 19:00. */
const TOLERANCE_MIN = 60;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export const isPostingTime = (t: string) => TIME.test(t);

/** Só horários válidos, sem repetição e em ordem. */
export function normalizePostingTimes(times: string[]): string[] {
  return [...new Set(times.filter(isPostingTime))].sort();
}

/** Horários previstos para o dia (vazio quando não se posta nele). */
export function postingTimesOn(slots: PostingSlots, day: string): string[] {
  return slots.weekdays.includes(new Date(`${day}T12:00:00Z`).getUTCDay()) ? normalizePostingTimes(slots.times) : [];
}

/**
 * Horários ainda sem conteúdo. Cada publicação ocupa um só: primeiro os horários exatos,
 * depois cada publicação restante ocupa o horário livre mais próximo dentro da tolerância.
 */
export function freePostingTimes(times: string[], taken: string[]): string[] {
  const free = new Set(normalizePostingTimes(times));
  const rest = taken.filter((t) => isPostingTime(t) && !free.delete(t)).sort();
  for (const t of rest) {
    const near = [...free].map((s) => ({ s, d: Math.abs(minutesOf(s) - minutesOf(t)) })).filter((x) => x.d <= TOLERANCE_MIN);
    near.sort((a, b) => a.d - b.d);
    if (near[0]) free.delete(near[0].s);
  }
  return [...free];
}

/** Primeiro horário vazio depois de `now` (AAAA-MM-DDTHH:mm), olhando até `days` dias à frente. */
export function nextFreePosting(slots: PostingSlots, taken: string[], now: string, days = 60): string | null {
  const cursor = new Date(`${now.slice(0, 10)}T12:00:00Z`);
  for (let i = 0; i <= days; i++) {
    const day = cursor.toISOString().slice(0, 10);
    const busy = taken.filter((t) => t.startsWith(day)).map((t) => t.slice(11, 16));
    const free = freePostingTimes(postingTimesOn(slots, day), busy).find((t) => `${day}T${t}` > now);
    if (free) return `${day}T${free}`;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return null;
}

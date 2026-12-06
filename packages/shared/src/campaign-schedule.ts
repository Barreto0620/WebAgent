import { startOfDayInZone, zonedParts } from "./business-hours";

/* =====================================================================
 * Agenda das campanhas (lotes): horário de envio, conversão de fuso e
 * previsão de término. Usado pela API (despachante) e pelo painel.
 * ===================================================================== */

const DAY = 86_400_000;

export const toMinutesOfDay = (t: string) => {
  const [h, m] = t.slice(0, 5).split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Está dentro do horário? Aceita horário que atravessa a meia-noite (ex.: 22:00 até 02:00). */
export function inWindow(minutes: number, start: string, end: string): boolean {
  const s = toMinutesOfDay(start);
  const e = toMinutesOfDay(end);
  return s < e ? minutes >= s && minutes < e : minutes >= s || minutes < e;
}

/** Quantos ms faltam para o horário de envio abrir (0 se já está aberto). */
export function msUntilWindow(now: Date, tz: string, start: string, end: string): number {
  const { minutes } = zonedParts(now, tz);
  if (inWindow(minutes, start, end)) return 0;
  return ((toMinutesOfDay(start) - minutes + 24 * 60) % (24 * 60)) * 60_000;
}

/** "2026-12-05T14:30" no fuso do sistema → ISO (UTC). Não depende do fuso do navegador. */
export function zonedLocalToIso(local: string, tz: string): string {
  const m = local.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) throw new Error("Data/hora inválida.");
  const want = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  let guess = want;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(new Date(guess), tz);
    const [y, mo, d] = p.isoDate.split("-").map(Number);
    const seen = Date.UTC(y!, mo! - 1, d!, Math.floor(p.minutes / 60), p.minutes % 60);
    if (seen === want) break;
    guess += want - seen;
  }
  return new Date(guess).toISOString();
}

/** ISO → "2026-12-05T14:30" no fuso do sistema (para campos datetime-local). */
export function isoToZonedLocal(iso: string | Date, tz: string): string {
  const p = zonedParts(new Date(iso), tz);
  const hh = String(Math.floor(p.minutes / 60)).padStart(2, "0");
  const mm = String(p.minutes % 60).padStart(2, "0");
  return `${p.isoDate}T${hh}:${mm}`;
}

/**
 * Velocidades prontas (segundos entre um lead e outro). "Segura" (8 a 10 min) é o padrão:
 * intervalos curtos foram o que levou o número a ser bloqueado pelo WhatsApp.
 */
export const SPEED_PRESETS = [
  { id: "safe", label: "Segura", min: 480, max: 600 },
  { id: "normal", label: "Moderada", min: 240, max: 360 },
  { id: "fast", label: "Acelerada", min: 60, max: 180 },
] as const;

/** Intervalo mínimo recomendado entre leads (abaixo disso o painel alerta risco de bloqueio). */
export const SAFE_MIN_INTERVAL_S = 480;

/** "8 a 10 min", "45 s a 2 min"… */
export function describeInterval(minS: number, maxS: number): string {
  const one = (s: number) => (s >= 60 ? `${Number.isInteger(s / 60) ? s / 60 : (s / 60).toFixed(1).replace(".", ",")} min` : `${s} s`);
  if (minS >= 60 && maxS >= 60) return `${one(minS).replace(" min", "")} a ${one(maxS)}`;
  return `${one(minS)} a ${one(maxS)}`;
}

export interface LoteSettings {
  minIntervalS: number;
  maxIntervalS: number;
  batchSize: number | null;
  batchPauseMinS: number;
  batchPauseMaxS: number;
  windowEnabled: boolean;
  windowStart: string;
  windowEnd: string;
  dailyLimit: number | null;
  onOverflow: "continue" | "stop";
}

export interface LoteForecast {
  /** Primeiro envio previsto (null se não envia nada) */
  startAt: number | null;
  /** Último envio previsto */
  endAt: number | null;
  /** Quantos devem sair */
  sent: number;
  /** Quantos ficam de fora (lote encerra no horário/limite) */
  leftover: number;
  /** Em quantos dias de calendário o lote se espalha */
  days: number;
}

/** Espera média depois de um envio (intervalo; a cada bloco, a pausa). */
export function avgGapMs(s: Pick<LoteSettings, "minIntervalS" | "maxIntervalS">) {
  return ((s.minIntervalS + s.maxIntervalS) / 2) * 1000;
}

/**
 * Simula o lote envio a envio com os tempos médios, respeitando horário,
 * limite diário e pausa em blocos — a mesma regra do despachante.
 */
export function forecastLote(
  fromMs: number,
  count: number,
  s: LoteSettings,
  tz: string,
  opts: { sentToday?: number; batchCount?: number; started?: boolean } = {},
): LoteForecast {
  const gap = avgGapMs(s);
  const pause = ((s.batchPauseMinS + s.batchPauseMaxS) / 2) * 1000;
  let t = fromMs;
  let sent = 0;
  let inDay = opts.sentToday ?? 0;
  let day = zonedParts(new Date(t), tz).isoDate;
  let batch = opts.batchCount ?? 0;
  let started = opts.started ?? false;
  let first: number | null = null;
  let last: number | null = null;
  const days = new Set<string>();
  const horizon = fromMs + 400 * DAY;

  for (let guard = 0; sent < count && guard < 200_000 && t < horizon; guard++) {
    const p = zonedParts(new Date(t), tz);
    if (p.isoDate !== day) {
      day = p.isoDate;
      inDay = 0;
    }
    if (s.windowEnabled && !inWindow(p.minutes, s.windowStart, s.windowEnd)) {
      if (s.onOverflow === "stop" && started) break;
      t += ((toMinutesOfDay(s.windowStart) - p.minutes + 24 * 60) % (24 * 60)) * 60_000 || 60_000;
      continue;
    }
    if (s.dailyLimit && inDay >= s.dailyLimit) {
      if (s.onOverflow === "stop") break;
      t = Date.parse(startOfDayInZone(new Date(t), tz)) + DAY + 60_000;
      continue;
    }
    first ??= t;
    last = t;
    sent++;
    inDay++;
    started = true;
    days.add(p.isoDate);
    batch++;
    if (s.batchSize && batch >= s.batchSize) {
      batch = 0;
      t += pause;
    } else t += gap;
  }
  return { startAt: first, endAt: last, sent, leftover: count - sent, days: days.size };
}

export interface QueueItem {
  id: string;
  running: boolean;
  /** Início marcado (ms) — null = assim que possível */
  scheduledAt: number | null;
  pending: number;
  settings: LoteSettings;
  sentToday?: number;
  batchCount?: number;
  started?: boolean;
}

export interface QueueForecast extends LoteForecast {
  id: string;
  /** Vai começar depois do marcado porque o lote anterior ainda estará enviando */
  delayedByPrevious: boolean;
}

/** Ordem da fila: o que está enviando primeiro; depois por data/hora de início. */
export function sortQueue<T extends { running: boolean; scheduledAt: number | null; createdAt?: number }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) =>
      Number(b.running) - Number(a.running) ||
      (a.scheduledAt ?? -Infinity) - (b.scheduledAt ?? -Infinity) ||
      (a.createdAt ?? 0) - (b.createdAt ?? 0),
  );
}

/**
 * Encadeia os lotes: cada um começa no horário marcado ou, se o anterior ainda
 * estiver enviando, logo depois dele (o número nunca envia em dobro).
 * `nextAllowedAt` = quando o número pode enviar de novo (intervalo do último envio).
 */
export function forecastQueue(items: QueueItem[], nowMs: number, tz: string, nextAllowedAt = 0): QueueForecast[] {
  const out: QueueForecast[] = [];
  let free = Math.max(nowMs, nextAllowedAt);
  for (const it of items) {
    const marked = it.scheduledAt ?? nowMs;
    const from = Math.max(free, marked);
    const f = forecastLote(from, it.pending, it.settings, tz, { sentToday: it.sentToday, batchCount: it.batchCount, started: it.started });
    out.push({ ...f, id: it.id, delayedByPrevious: !it.running && free > marked + 60_000 });
    if (f.endAt !== null) free = Math.max(free, f.endAt + avgGapMs(it.settings));
  }
  return out;
}

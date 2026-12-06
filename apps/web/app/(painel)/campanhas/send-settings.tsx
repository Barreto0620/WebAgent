"use client";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, Clock, Gauge, Hourglass, Keyboard, ShieldCheck, TimerReset } from "lucide-react";
import {
  SAFE_MIN_INTERVAL_S,
  SPEED_PRESETS,
  describeInterval,
  forecastQueue,
  isoToZonedLocal,
  sortQueue,
  zonedLocalToIso,
  type LoteSettings,
  type QueueItem,
  type Tables,
} from "@webagent/shared";
import { Field, Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { QueueSnapshot } from "./queue-data";

/* ---------------------------------------------------------------------
 * Valor do formulário (o que a pessoa edita) e conversões
 * --------------------------------------------------------------------- */

export type SpeedId = (typeof SPEED_PRESETS)[number]["id"] | "custom";

export interface SendSettingsValue {
  startMode: "now" | "at";
  /** "2026-12-05T14:30" no fuso do sistema */
  startAt: string;
  windowEnabled: boolean;
  windowStart: string;
  windowEnd: string;
  /** O início do horário diário acompanha a hora de início até a pessoa mexer nele */
  windowStartAuto: boolean;
  onOverflow: "continue" | "stop";
  speed: SpeedId;
  minIntervalS: number;
  maxIntervalS: number;
  batchEnabled: boolean;
  batchSize: number;
  batchPauseMinMin: number;
  batchPauseMaxMin: number;
  typing: boolean;
  limitEnabled: boolean;
  dailyLimit: number;
}

export interface SendSettingsPayload {
  minIntervalS: number;
  maxIntervalS: number;
  dailyLimit: number | null;
  windowEnabled: boolean;
  windowStart: string;
  windowEnd: string;
  onOverflow: "continue" | "stop";
  batchSize: number | null;
  batchPauseMinS: number;
  batchPauseMaxS: number;
  typing: boolean;
  scheduledAt: string | null;
}

export function defaultSendSettings(): SendSettingsValue {
  return {
    startMode: "now",
    startAt: "",
    windowEnabled: true,
    windowStart: "09:00",
    windowEnd: "18:00",
    windowStartAuto: true,
    onOverflow: "continue",
    // Padrão anti-bloqueio: 8 a 10 min entre leads (cerca de 60 por dia das 9h às 18h)
    speed: "safe",
    minIntervalS: 480,
    maxIntervalS: 600,
    batchEnabled: false,
    batchSize: 20,
    batchPauseMinMin: 5,
    batchPauseMaxMin: 10,
    typing: true,
    limitEnabled: true,
    dailyLimit: 60,
  };
}

const speedOf = (min: number, max: number): SpeedId => SPEED_PRESETS.find((s) => s.min === min && s.max === max)?.id ?? "custom";

export function sendSettingsFromCampaign(c: Tables<"campaigns">, tz: string): SendSettingsValue {
  return {
    startMode: c.scheduled_at ? "at" : "now",
    startAt: c.scheduled_at ? isoToZonedLocal(c.scheduled_at, tz) : "",
    windowEnabled: c.window_enabled,
    // Sem horário o banco guarda 00:00–23:59; ao religar, sugere o horário comercial
    windowStart: c.window_enabled ? c.window_start.slice(0, 5) : "09:00",
    windowEnd: c.window_enabled ? c.window_end.slice(0, 5) : "18:00",
    windowStartAuto: false,
    onOverflow: c.on_overflow === "stop" ? "stop" : "continue",
    speed: speedOf(c.min_interval_s, c.max_interval_s),
    minIntervalS: c.min_interval_s,
    maxIntervalS: c.max_interval_s,
    batchEnabled: c.batch_size !== null,
    batchSize: c.batch_size ?? 20,
    batchPauseMinMin: Math.round(c.batch_pause_min_s / 60),
    batchPauseMaxMin: Math.round(c.batch_pause_max_s / 60),
    typing: c.typing,
    limitEnabled: c.daily_limit !== null,
    dailyLimit: c.daily_limit ?? 100,
  };
}

/** Forma comparável: ignora campos que não valem no estado atual (ex.: horário desligado). */
export function sameSendSettings(a: SendSettingsValue, b: SendSettingsValue, tz: string) {
  const norm = (v: SendSettingsValue) => {
    let start: string | null = null;
    try {
      start = toPayload(v, tz).scheduledAt;
    } catch {
      start = `inválido:${v.startAt}`;
    }
    return JSON.stringify({ ...toLoteSettings(v), typing: v.typing, start, w: v.windowEnabled ? [v.windowStart, v.windowEnd] : null });
  };
  return norm(a) === norm(b);
}

export function toLoteSettings(v: SendSettingsValue): LoteSettings {
  return {
    minIntervalS: v.minIntervalS,
    maxIntervalS: v.maxIntervalS,
    batchSize: v.batchEnabled ? v.batchSize : null,
    batchPauseMinS: v.batchPauseMinMin * 60,
    batchPauseMaxS: v.batchPauseMaxMin * 60,
    windowEnabled: v.windowEnabled,
    windowStart: v.windowStart,
    windowEnd: v.windowEnd,
    dailyLimit: v.limitEnabled ? v.dailyLimit : null,
    onOverflow: v.onOverflow,
  };
}

export function toPayload(v: SendSettingsValue, tz: string): SendSettingsPayload {
  const s = toLoteSettings(v);
  return {
    minIntervalS: s.minIntervalS,
    maxIntervalS: s.maxIntervalS,
    dailyLimit: s.dailyLimit,
    windowEnabled: s.windowEnabled,
    // Sem horário: guarda um horário válido qualquer (o banco exige início ≠ término)
    windowStart: v.windowEnabled ? v.windowStart : "00:00",
    windowEnd: v.windowEnabled ? v.windowEnd : "23:59",
    onOverflow: s.onOverflow,
    batchSize: s.batchSize,
    batchPauseMinS: s.batchPauseMinS,
    batchPauseMaxS: s.batchPauseMaxS,
    typing: v.typing,
    scheduledAt: v.startMode === "at" && v.startAt ? zonedLocalToIso(v.startAt, tz) : null,
  };
}

export type SendSettingsErrors = Partial<Record<"startAt" | "window" | "interval" | "batch" | "limit", string>>;

const int = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

export function validateSendSettings(v: SendSettingsValue, tz: string, opts: { checkStart: boolean; nowMs: number | null }): SendSettingsErrors {
  const e: SendSettingsErrors = {};
  if (opts.checkStart && v.startMode === "at") {
    if (!v.startAt) e.startAt = "Escolha a data e a hora de início.";
    else if (opts.nowMs !== null) {
      try {
        if (Date.parse(zonedLocalToIso(v.startAt, tz)) < opts.nowMs - 60_000) e.startAt = "Esse horário já passou.";
      } catch {
        e.startAt = "Data ou hora inválida.";
      }
    }
  }
  if (v.windowEnabled && (!v.windowStart || !v.windowEnd)) e.window = "Preencha início e término.";
  else if (v.windowEnabled && v.windowStart === v.windowEnd) e.window = "O término precisa ser diferente do início.";
  if (!int(v.minIntervalS, 5, 3600) || !int(v.maxIntervalS, 5, 3600)) e.interval = "Use de 5 a 3.600 segundos.";
  else if (v.maxIntervalS < v.minIntervalS) e.interval = "O máximo precisa ser maior ou igual ao mínimo.";
  if (v.batchEnabled) {
    if (!int(v.batchSize, 1, 1000)) e.batch = "Bloco de 1 a 1.000 envios.";
    else if (!int(v.batchPauseMinMin, 1, 120) || !int(v.batchPauseMaxMin, 1, 120)) e.batch = "Pausa de 1 a 120 minutos.";
    else if (v.batchPauseMaxMin < v.batchPauseMinMin) e.batch = "A pausa máxima precisa ser maior ou igual à mínima.";
  }
  if (v.limitEnabled && !int(v.dailyLimit, 1, 10000)) e.limit = "Use de 1 a 10.000 por dia.";
  return e;
}

/* ---------------------------------------------------------------------
 * Formatação
 * --------------------------------------------------------------------- */

const fmtCache = new Map<string, Intl.DateTimeFormat>();
export function formatWhen(ms: number, tz: string) {
  let f = fmtCache.get(tz);
  if (!f) fmtCache.set(tz, (f = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: tz })));
  return f.format(new Date(ms)).replace(/\.,/, ",");
}

export function formatSpan(ms: number) {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 48) return m ? `${h} h ${m} min` : `${h} h`;
  return `${Math.round(h / 24)} dias`;
}

/** Relógio do navegador (null no servidor, para não divergir na hidratação). */
export function useNow(everyMs = 30_000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

/* ---------------------------------------------------------------------
 * Componente
 * --------------------------------------------------------------------- */

function Row({ icon: Icon, title, hint, control, children }: { icon: typeof Clock; title: string; hint?: string; control?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-t border-line py-4 first:border-t-0 first:pt-0">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0">
            <p className="text-sm font-semibold">{title}</p>
            {hint && <p className="text-xs text-muted">{hint}</p>}
          </div>
        </div>
        {control}
      </div>
      {children && <div className="pl-0 sm:pl-6.5">{children}</div>}
    </div>
  );
}

function Num({ id, value, onChange, min, max, label, className }: { id: string; value: number; onChange: (n: number) => void; min: number; max: number; label: string; className?: string }) {
  return (
    <Input
      id={id}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={Number.isFinite(value) ? value : ""}
      onChange={(e) => onChange(e.target.value === "" ? Number.NaN : Number(e.target.value))}
      aria-label={label}
      className={cn("h-9 w-20 text-center tabular", className)}
    />
  );
}

export function SendSettings({
  value: v,
  onChange,
  timezone,
  pendingCount,
  queue,
  self,
  showStart = true,
  checkStart = true,
  respectDay = false,
  idPrefix = "ss",
}: {
  value: SendSettingsValue;
  onChange: (v: SendSettingsValue) => void;
  timezone: string;
  /** Quantos leads este lote ainda vai enviar */
  pendingCount: number;
  /** Fila atual do número (para a previsão considerar os outros lotes) */
  queue: QueueSnapshot;
  /** Editando um lote que já existe */
  self?: { id: string; running: boolean; sentToday: number; batchCount: number; started: boolean };
  showStart?: boolean;
  /** Valida a data de início (falso quando editando um lote sem mexer no início) */
  checkStart?: boolean;
  respectDay?: boolean;
  idPrefix?: string;
}) {
  const now = useNow();
  const set = (patch: Partial<SendSettingsValue>) => onChange({ ...v, ...patch });
  const errors = validateSendSettings(v, timezone, { checkStart: showStart && checkStart, nowMs: now });
  const valid = Object.keys(errors).length === 0;

  const forecast = useMemo(() => {
    if (now === null || !valid || pendingCount <= 0) return null;
    const settings = toLoteSettings(v);
    let scheduledAt: number | null = null;
    if (v.startMode === "at" && v.startAt) {
      try {
        scheduledAt = Date.parse(zonedLocalToIso(v.startAt, timezone));
      } catch {
        return null;
      }
    }
    const selfId = self?.id ?? "__novo__";
    const others: (QueueItem & { createdAt: number })[] = queue.lotes
      .filter((l) => l.id !== selfId)
      .map((l) => ({ ...l }));
    const mine: QueueItem & { createdAt: number } = {
      id: selfId,
      running: self?.running ?? false,
      scheduledAt: self?.running ? null : scheduledAt,
      pending: pendingCount,
      settings,
      sentToday: self?.sentToday,
      batchCount: self?.batchCount,
      started: self?.started,
      createdAt: self ? (queue.lotes.find((l) => l.id === self.id)?.createdAt ?? now) : now,
    };
    const ordered = sortQueue([...others, mine]);
    const all = forecastQueue(ordered, now, timezone, queue.nextAllowedAt);
    const idx = ordered.findIndex((x) => x.id === selfId);
    return { f: all[idx]!, position: idx + 1, ahead: ordered.slice(0, idx).map((x) => queue.lotes.find((l) => l.id === x.id)?.name ?? "") };
  }, [now, valid, pendingCount, v, timezone, queue, self]);

  const crossesMidnight = v.windowEnabled && v.windowStart && v.windowEnd && v.windowEnd < v.windowStart;
  const risky = v.minIntervalS < SAFE_MIN_INTERVAL_S || !v.limitEnabled;

  return (
    <div className="flex flex-col">
      {showStart && (
        <Row icon={CalendarClock} title="Quando começar" hint="Se outro lote ainda estiver enviando nessa hora, este espera ele terminar.">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name={`${idPrefix}-when`} checked={v.startMode === "now"} onChange={() => set({ startMode: "now" })} className="accent-[var(--primary)]" />
              Assim que possível
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name={`${idPrefix}-when`} checked={v.startMode === "at"} onChange={() => set({ startMode: "at" })} className="accent-[var(--primary)]" />
              Data e hora marcadas
            </label>
            {v.startMode === "at" && (
              <Input
                type="datetime-local"
                aria-label="Data e hora de início"
                value={v.startAt}
                onChange={(e) => {
                  const startAt = e.target.value;
                  const time = startAt.slice(11, 16);
                  set({ startAt, ...(v.windowStartAuto && time && time !== v.windowEnd ? { windowStart: time } : {}) });
                }}
                className={cn("h-9 w-auto", errors.startAt && "border-danger")}
                aria-invalid={Boolean(errors.startAt)}
              />
            )}
          </div>
          {errors.startAt && <p className="mt-1.5 text-xs text-danger">{errors.startAt}</p>}
        </Row>
      )}

      <Row
        icon={Clock}
        title="Horário de envio"
        hint={v.windowEnabled ? "Envia só dentro deste horário, todos os dias." : "Sem horário de término: envia direto até acabar, a qualquer hora."}
        control={<Switch id={`${idPrefix}-win`} label="Limitar horário de envio" checked={v.windowEnabled} onChange={(windowEnabled) => set({ windowEnabled })} />}
      >
        {v.windowEnabled && (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted">das</span>
              <Input type="time" aria-label="Início do horário" value={v.windowStart} onChange={(e) => set({ windowStart: e.target.value, windowStartAuto: false })} className="h-9 w-32" />
              <span className="text-muted">às</span>
              <Input type="time" aria-label="Término do horário" value={v.windowEnd} onChange={(e) => set({ windowEnd: e.target.value })} className={cn("h-9 w-32", errors.window && "border-danger")} />
              {crossesMidnight && <span className="text-xs text-muted">(atravessa a meia-noite)</span>}
            </div>
            {errors.window && <p className="text-xs text-danger">{errors.window}</p>}
          </div>
        )}
      </Row>

      <Row icon={Gauge} title="Velocidade" hint="Intervalo sorteado entre um lead e outro. Recomendado: 8 a 10 minutos.">
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Velocidade">
            {[...SPEED_PRESETS.map((s) => ({ id: s.id as SpeedId, label: s.label, desc: describeInterval(s.min, s.max), min: s.min, max: s.max })), { id: "custom" as SpeedId, label: "Personalizada", desc: "você define", min: 0, max: 0 }].map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={v.speed === s.id}
                onClick={() => set(s.id === "custom" ? { speed: "custom" } : { speed: s.id, minIntervalS: s.min, maxIntervalS: s.max })}
                className={cn("rounded-xl border px-3 py-2 text-left", v.speed === s.id ? "border-primary bg-primary/8" : "border-line hover:border-primary/40")}
              >
                <span className="block text-sm font-semibold">{s.label}</span>
                <span className={cn("block text-xs", s.id !== "custom" && s.min < SAFE_MIN_INTERVAL_S ? "text-gold" : "text-muted")}>
                  {s.desc}
                  {s.id === "safe" && " · recomendada"}
                </span>
              </button>
            ))}
          </div>
          {v.speed === "custom" && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted">entre</span>
              <Num id={`${idPrefix}-min`} label="Intervalo mínimo em segundos" value={v.minIntervalS} min={5} max={3600} onChange={(minIntervalS) => set({ minIntervalS })} className={cn(errors.interval && "border-danger")} />
              <span className="text-muted">e</span>
              <Num id={`${idPrefix}-max`} label="Intervalo máximo em segundos" value={v.maxIntervalS} min={5} max={3600} onChange={(maxIntervalS) => set({ maxIntervalS })} className={cn(errors.interval && "border-danger")} />
              <span className="text-muted">segundos</span>
              {Number.isFinite(v.minIntervalS) && Number.isFinite(v.maxIntervalS) && v.maxIntervalS >= v.minIntervalS && (
                <span className="text-xs text-muted">({describeInterval(v.minIntervalS, v.maxIntervalS)})</span>
              )}
            </div>
          )}
          {errors.interval && <p className="text-xs text-danger">{errors.interval}</p>}
        </div>
      </Row>

      <Row
        icon={Hourglass}
        title="Pausa em blocos"
        hint="Pausa extra de tempos em tempos. Opcional com o intervalo de 8 a 10 min."
        control={<Switch id={`${idPrefix}-batch`} label="Pausa em blocos" checked={v.batchEnabled} onChange={(batchEnabled) => set({ batchEnabled })} />}
      >
        {v.batchEnabled && (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted">a cada</span>
              <Num id={`${idPrefix}-bs`} label="Envios por bloco" value={v.batchSize} min={1} max={1000} onChange={(batchSize) => set({ batchSize })} />
              <span className="text-muted">envios, pausar de</span>
              <Num id={`${idPrefix}-bmin`} label="Pausa mínima em minutos" value={v.batchPauseMinMin} min={1} max={120} onChange={(batchPauseMinMin) => set({ batchPauseMinMin })} />
              <span className="text-muted">a</span>
              <Num id={`${idPrefix}-bmax`} label="Pausa máxima em minutos" value={v.batchPauseMaxMin} min={1} max={120} onChange={(batchPauseMaxMin) => set({ batchPauseMaxMin })} />
              <span className="text-muted">minutos</span>
            </div>
            {errors.batch && <p className="text-xs text-danger">{errors.batch}</p>}
          </div>
        )}
      </Row>

      <Row
        icon={Keyboard}
        title="Mostrar “digitando…”"
        hint="O contato vê “digitando…” por alguns segundos antes de cada mensagem, como uma pessoa."
        control={<Switch id={`${idPrefix}-typing`} label="Mostrar digitando" checked={v.typing} onChange={(typing) => set({ typing })} />}
      />

      <Row
        icon={ShieldCheck}
        title="Limite por dia"
        hint={v.limitEnabled ? "Máximo de mensagens deste lote por dia." : "Sem limite: envia tudo o que couber no horário."}
        control={<Switch id={`${idPrefix}-limit`} label="Limite por dia" checked={v.limitEnabled} onChange={(limitEnabled) => set({ limitEnabled })} />}
      >
        {v.limitEnabled && (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Num id={`${idPrefix}-dl`} label="Limite por dia" value={v.dailyLimit} min={1} max={10000} onChange={(dailyLimit) => set({ dailyLimit })} className="w-24" />
              <span className="text-muted">mensagens por dia</span>
            </div>
            {errors.limit ? <p className="text-xs text-danger">{errors.limit}</p> : <p className="text-xs text-muted">Número novo: comece com até 30 e aumente aos poucos.</p>}
          </div>
        )}
      </Row>

      {(v.windowEnabled || v.limitEnabled) && (
        <Row icon={TimerReset} title="Se não terminar no horário ou no limite do dia">
          <div className="flex flex-col gap-2 text-sm">
            <label className="flex items-start gap-2">
              <input type="radio" name={`${idPrefix}-ovf`} checked={v.onOverflow === "continue"} onChange={() => set({ onOverflow: "continue" })} className="mt-1 accent-[var(--primary)]" />
              <span>Continuar no dia seguinte, no mesmo horário <span className="text-muted">(os próximos lotes esperam)</span></span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name={`${idPrefix}-ovf`} checked={v.onOverflow === "stop"} onChange={() => set({ onOverflow: "stop" })} className="mt-1 accent-[var(--primary)]" />
              <span>Encerrar o lote <span className="text-muted">(o que sobrar fica de fora e o próximo lote começa)</span></span>
            </label>
          </div>
        </Row>
      )}

      {pendingCount > 0 && (
        <div className="mt-2 flex flex-col gap-2 rounded-xl border border-primary/30 bg-primary/5 p-4 text-[13px]" aria-live="polite">
          <p className="font-semibold">Previsão para {pendingCount.toLocaleString("pt-BR")} lead(s)</p>
          {!forecast ? (
            <p className="text-muted">{valid ? "Calculando…" : "Corrija os campos destacados para ver a previsão."}</p>
          ) : forecast.f.startAt === null ? (
            <p className="text-gold">Com estes ajustes nada seria enviado. Revise o horário e o limite.</p>
          ) : (
            <>
              <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]">
                <dt className="text-muted">Começa</dt>
                <dd className="font-medium tabular">{formatWhen(forecast.f.startAt, timezone)}</dd>
                <dt className="text-muted">Termina</dt>
                <dd className="font-medium tabular">
                  {formatWhen(forecast.f.endAt!, timezone)}{" "}
                  <span className="font-normal text-muted">
                    · {forecast.f.days > 1 ? `espalhado em ${forecast.f.days} dias` : formatSpan(forecast.f.endAt! - forecast.f.startAt)}
                  </span>
                </dd>
                <dt className="text-muted">Posição na fila</dt>
                <dd className="font-medium">{forecast.position}º{forecast.ahead.length ? <span className="font-normal text-muted"> · depois de {forecast.ahead.join(", ")}</span> : ""}</dd>
              </dl>
              {forecast.f.delayedByPrevious && (
                <p className="flex items-start gap-2 text-gold">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  No horário marcado o lote anterior ainda estará enviando: este começa logo depois dele.
                </p>
              )}
              {forecast.f.leftover > 0 && (
                <p className="flex items-start gap-2 text-gold">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  Cerca de {forecast.f.leftover.toLocaleString("pt-BR")} lead(s) ficam de fora ao encerrar. Amplie o horário, aumente o limite ou escolha continuar no dia seguinte.
                </p>
              )}
              {respectDay && <p className="text-xs text-muted">Aproximada: os leads também esperam o dia da coluna “Dia” da planilha.</p>}
            </>
          )}
          {risky && (
            <p className="flex items-start gap-2 text-gold">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              {v.minIntervalS < SAFE_MIN_INTERVAL_S ? "Intervalo abaixo de 8 minutos aumenta o risco de bloqueio do número. O recomendado é 8 a 10 min." : "Sem limite diário o risco de bloqueio é alto."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

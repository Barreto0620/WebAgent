"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CalendarClock, Hourglass, Keyboard, ListOrdered, Pause, Pencil, Play, Plus, Send, ShieldCheck, Timer, X } from "lucide-react";
import { forecastQueue, type LoteSettings } from "@webagent/shared";
import { getBrowserClient } from "@/lib/supabase/client";
import { campaignAction } from "@/app/actions/campaigns";
import { Badge, StatusDot } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { AuthorLine } from "@/components/activity-history";
import type { QueueSnapshot } from "./queue-data";
import { formatSpan, formatWhen, useNow } from "./send-settings";

/** Resumo dos ajustes de um lote em etiquetas curtas. */
export function LoteChips({ s, typing, className }: { s: LoteSettings; typing: boolean; className?: string }) {
  const chips = [
    { icon: CalendarClock, text: s.windowEnabled ? `${s.windowStart}–${s.windowEnd}` : "sem horário de término" },
    { icon: Timer, text: `${s.minIntervalS}–${s.maxIntervalS} s` },
    s.batchSize ? { icon: Hourglass, text: `pausa a cada ${s.batchSize} · ${Math.round(s.batchPauseMinS / 60)}–${Math.round(s.batchPauseMaxS / 60)} min` } : null,
    typing ? { icon: Keyboard, text: "digitando…" } : null,
    { icon: ShieldCheck, text: s.dailyLimit ? `até ${s.dailyLimit}/dia` : "sem limite diário" },
    (s.windowEnabled || s.dailyLimit) && s.onOverflow === "stop" ? { icon: X, text: "encerra no horário" } : null,
  ].filter(Boolean) as { icon: typeof Timer; text: string }[];
  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)}>
      {chips.map((c) => (
        <li key={c.text} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-[11px] text-muted">
          <c.icon className="size-3" aria-hidden /> {c.text}
        </li>
      ))}
    </ul>
  );
}

/** Pausar / retomar / cancelar / colocar na fila, com confirmação para cancelar. */
export function LoteActions({ id, status, compact = false }: { id: string; status: string; compact?: boolean }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const router = useRouter();
  const run = (action: "start" | "pause" | "resume" | "cancel", msg: string) =>
    start(async () => {
      const r = await campaignAction(id, action);
      if (!r.ok) return void toast.error(r.error);
      toast.success(msg);
      router.refresh();
    });

  if (confirm) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-danger">Cancelar o envio para quem falta?</span>
        <Button size="sm" variant="danger" loading={pending} onClick={() => { setConfirm(false); run("cancel", "Lote cancelado."); }}>Confirmar</Button>
        <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Voltar</Button>
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {status === "draft" && (
        <Button size="sm" loading={pending} onClick={() => run("start", "Lote colocado na fila.")}>
          <Play className="size-4" /> Colocar na fila
        </Button>
      )}
      {(status === "running" || status === "scheduled") && (
        <Button size="sm" variant="secondary" loading={pending} onClick={() => run("pause", "Lote pausado.")} aria-label="Pausar lote">
          <Pause className="size-4" /> {!compact && "Pausar"}
        </Button>
      )}
      {status === "paused" && (
        <Button size="sm" loading={pending} onClick={() => run("resume", "Lote de volta na fila.")}>
          <Play className="size-4" /> Retomar
        </Button>
      )}
      {["draft", "running", "scheduled", "paused"].includes(status) && (
        <Link href={`/campanhas/${id}#ajustes`} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] hover:bg-surface-2" aria-label="Editar ajustes do lote">
          <Pencil className="size-4" /> {!compact && "Ajustes"}
        </Link>
      )}
      {["running", "scheduled", "paused"].includes(status) && (
        <Button size="sm" variant="ghost" onClick={() => setConfirm(true)} aria-label="Cancelar lote">
          <X className="size-4" /> {!compact && "Cancelar"}
        </Button>
      )}
    </span>
  );
}

/** Recarrega a página quando lotes ou o despachante mudam (tempo real), com reserva a cada 30 s. */
export function useLiveRefresh(systemId: string, enabled: boolean) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const supabase = getBrowserClient();
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 800);
    };
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let alive = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!alive) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
        .channel(`fila-${systemId}-${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "campaigns", filter: `system_id=eq.${systemId}` }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "campaign_dispatch", filter: `system_id=eq.${systemId}` }, refresh)
        .subscribe();
    })();
    const fallback = enabled ? setInterval(() => router.refresh(), 30_000) : null;
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
      if (fallback) clearInterval(fallback);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [systemId, enabled, router]);
}

function Countdown({ to, now }: { to: number; now: number }) {
  const s = Math.max(0, Math.round((to - now) / 1000));
  const text = s >= 3600 ? formatSpan(s * 1000) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return <b className="tabular">{text}</b>;
}

export function QueueBoard({ queue, systemId }: { queue: QueueSnapshot; systemId: string }) {
  const tick = useNow(1_000);
  const slow = useNow(30_000);
  useLiveRefresh(systemId, queue.lotes.length > 0);
  const tz = queue.timezone;

  const forecast = useMemo(() => (slow === null ? null : forecastQueue(queue.lotes, slow, tz, queue.nextAllowedAt)), [slow, queue, tz]);
  const running = queue.lotes.find((l) => l.running);
  const note = queue.note ?? (running ? "Enviando" : queue.lotes.length ? "Próximo lote agendado" : "Fila vazia");
  const tone = /desconectado/i.test(note) ? "danger" : running && /Enviando/.test(note) ? "success" : queue.lotes.length ? "warning" : "neutral";

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line bg-surface-2/50 px-5 py-3.5">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <ListOrdered className="size-4 text-primary" aria-hidden /> Fila de envio
        </span>
        <span className="flex items-center gap-2 text-[13px]">
          <StatusDot tone={tone} pulse={tone === "success"} /> {note}
        </span>
        {tick !== null && queue.nextAllowedAt > tick && queue.lotes.length > 0 && (
          <span className="text-[13px] text-muted">
            Próximo envio em <Countdown to={queue.nextAllowedAt} now={tick} />
          </span>
        )}
        {running && <span className="text-[13px] text-muted">Hoje: <b className="text-fg tabular">{running.sentToday}</b>{running.settings.dailyLimit ? ` / ${running.settings.dailyLimit}` : ""} enviadas</span>}
        <Link href="/campanhas/nova" className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] font-semibold hover:bg-surface-2">
          <Plus className="size-4" /> Adicionar planilha
        </Link>
      </div>

      {queue.lotes.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-primary"><Send className="size-5" aria-hidden /></span>
          <p className="font-semibold">Nenhum lote na fila</p>
          <p className="max-w-sm text-sm text-muted">Adicione uma planilha, escolha data, hora e ajustes. Os lotes saem um de cada vez, na ordem de início.</p>
        </div>
      ) : (
        <ol className="divide-y divide-line">
          {queue.lotes.map((l, i) => {
            const f = forecast?.[i];
            const pct = l.total ? Math.round(((l.total - l.pending) / l.total) * 100) : 0;
            const badge = l.running ? { label: "Enviando", tone: "success" as const } : f?.delayedByPrevious ? { label: "Aguardando o anterior", tone: "warning" as const } : { label: "Na fila", tone: "info" as const };
            return (
              <li key={l.id} className="flex flex-col gap-2.5 px-5 py-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold tabular", l.running ? "bg-primary text-on-primary" : "bg-surface-2 text-muted")}>{i + 1}</span>
                  <Link href={`/campanhas/${l.id}`} className="min-w-0 flex-1 basis-44 truncate font-semibold hover:text-primary" title={l.name}>{l.name}</Link>
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                  <LoteActions id={l.id} status={l.status} compact />
                </div>
                <div className="flex items-center gap-3 sm:pl-10">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`Progresso de ${l.name}`}>
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="shrink-0 text-xs text-muted tabular">{(l.total - l.pending).toLocaleString("pt-BR")}/{l.total.toLocaleString("pt-BR")}</span>
                </div>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted sm:pl-10">
                  {!l.running && <span>Marcado: <b className="font-medium text-fg">{l.scheduledAt ? formatWhen(l.scheduledAt, tz) : "assim que possível"}</b></span>}
                  {f && f.startAt !== null && !l.running && <span>Começa: <b className="font-medium text-fg">{formatWhen(f.startAt, tz)}</b></span>}
                  {f && f.endAt !== null && (
                    <span>
                      Termina: <b className="font-medium text-fg">{formatWhen(f.endAt, tz)}</b>
                      {f.startAt !== null && ` · ${f.days > 1 ? `espalhado em ${f.days} dias` : formatSpan(f.endAt - Math.max(f.startAt, slow ?? f.startAt))}`}
                    </span>
                  )}
                  {f && l.pending > 0 && f.startAt === null && <span className="text-gold">Nada a enviar com os ajustes atuais</span>}
                  {l.respectDay && <span>respeita a coluna “Dia”</span>}
                </p>
                {f && f.leftover > 0 && (
                  <p className="flex items-center gap-1.5 text-xs text-gold sm:pl-10">
                    <AlertTriangle className="size-3.5" aria-hidden /> ~{f.leftover.toLocaleString("pt-BR")} lead(s) devem ficar de fora (lote encerra no horário).
                  </p>
                )}
                <LoteChips s={l.settings} typing={l.typing} className="sm:pl-10" />
                <AuthorLine name={l.author} at={l.createdAtIso} timeZone={tz} verb="Agendado por" className="sm:pl-10" />
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}

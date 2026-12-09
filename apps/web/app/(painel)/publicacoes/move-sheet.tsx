"use client";
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { CalendarDays, ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { POST_STATUS, type PostStatus } from "./shared";

const longDate = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Soma dias a uma data AAAA-MM-DD sem depender do fuso do aparelho. */
export function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export interface MoveTarget {
  id: string;
  caption: string;
  status: PostStatus;
  /** Dia atual da publicação (AAAA-MM-DD) */
  from: string;
}

/**
 * Folha "Mover para…": alternativa ao arrastar para toque (celular/tablet) e teclado.
 * Abaixo de sm aparece como bottom sheet; acima, como diálogo central.
 */
export function MoveSheet({
  target,
  today,
  time,
  pending,
  showOpenLink = true,
  onClose,
  onConfirm,
}: {
  target: MoveTarget;
  /** Hoje (AAAA-MM-DD) no fuso do sistema */
  today: string;
  /** Horário mantido (HH:mm), só para informar */
  time?: string;
  pending?: boolean;
  showOpenLink?: boolean;
  onClose: () => void;
  onConfirm: (day: string) => void;
}) {
  const titleId = useId();
  const [day, setDay] = useState(target.from);
  // Agendada só vai para hoje ou depois; o horário exato o servidor confere
  const min = target.status === "scheduled" ? today : undefined;
  const invalid = !/^\d{4}-\d{2}-\d{2}$/.test(day) || (min ? day < min : false);
  const st = POST_STATUS[target.status];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const quick: { label: string; value: string }[] = [
    { label: "Hoje", value: today },
    { label: "Amanhã", value: addDays(today, 1) },
    { label: "+1 dia", value: addDays(target.from, 1) },
    { label: "+7 dias", value: addDays(target.from, 7) },
  ].filter((q, i, all) => (!min || q.value >= min) && all.findIndex((x) => x.value === q.value) === i);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <Card className="w-full max-w-md rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-xl sm:pb-5">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line sm:hidden" aria-hidden />
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="flex items-center gap-2 font-bold">
              <CalendarDays className="size-4 text-primary" /> Mover para…
            </h2>
            <p className="mt-1 flex items-center gap-1.5 truncate text-[13px] text-muted">
              <span className={cn("size-1.5 shrink-0 rounded-full", st.dot)} />
              <span className="truncate">
                {st.label} · {target.caption || "Sem legenda"}
              </span>
            </p>
          </div>
          <button onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2" aria-label="Fechar">
            <X className="size-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => setDay(q.value)}
              className={cn(
                "h-9 rounded-lg border px-3 text-[13px] font-semibold transition-colors",
                day === q.value ? "border-primary bg-primary/12 text-primary" : "border-line hover:bg-surface-2",
              )}
            >
              {q.label}
            </button>
          ))}
        </div>

        <label className="mt-3 flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-muted">Outra data</span>
          <Input type="date" value={day} min={min} onChange={(e) => setDay(e.target.value)} aria-label="Nova data" className="h-11" />
        </label>
        <p className={cn("mt-2 text-xs", invalid ? "text-gold" : "text-muted")}>
          {invalid ? (
            "Agendadas só podem ir para hoje ou depois."
          ) : (
            <>
              {(() => {
                const t = longDate.format(new Date(`${day}T12:00:00Z`));
                return t.charAt(0).toUpperCase() + t.slice(1);
              })()}
              {time && ` · mantém ${time}`}
            </>
          )}
        </p>

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          {showOpenLink && (
            <Link href={`/publicacoes/${target.id}`} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-fg sm:mr-auto">
              <ExternalLink className="size-4" /> Abrir publicação
            </Link>
          )}
          <Button variant="ghost" onClick={onClose} className="justify-center max-sm:hidden">
            Cancelar
          </Button>
          <Button loading={pending} disabled={invalid || day === target.from} onClick={() => onConfirm(day)} className="h-11 justify-center sm:h-10">
            Mover
          </Button>
        </div>
      </Card>
    </div>
  );
}

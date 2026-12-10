"use client";
import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, PartyPopper, X } from "lucide-react";
import { setGuideHidden } from "@/app/actions/guide";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface GuideStep {
  key: string;
  title: string;
  /** Explicação curta: o que é e por que fazer */
  hint: string;
  /** Texto quando concluído (mostra o que já está valendo) */
  doneHint?: string;
  done: boolean;
  href: string;
  cta: string;
  /** A pessoa não tem permissão: mostra quem resolve em vez do botão */
  lockedReason?: string;
}

/** Lista de primeiros passos com progresso calculado a partir dos dados reais do sistema. */
export function Onboarding({ systemId, systemName, steps, forced }: { systemId: string; systemName: string; steps: GuideStep[]; forced: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const done = steps.filter((s) => s.done).length;
  const pct = Math.round((done / steps.length) * 100);
  const next = steps.find((s) => !s.done && !s.lockedReason);
  const complete = done === steps.length;

  function hide() {
    start(async () => {
      await setGuideHidden(systemId, true);
      router.replace("/dashboard");
    });
  }

  return (
    <Card className="overflow-hidden" aria-labelledby="guide-title">
      <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <h2 id="guide-title" className="flex items-center gap-2 text-[15px] font-bold">
            {complete ? <PartyPopper className="size-4 text-primary" aria-hidden /> : null}
            {complete ? `${systemName} está pronto para atender` : "Primeiros passos"}
            <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold text-muted tabular">
              {done} de {steps.length}
            </span>
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">
            {complete
              ? "Tudo configurado. Você pode ocultar este quadro; ele volta pelo menu em “Precisa de ajuda?”."
              : next
                ? `Próximo passo: ${next.title.charAt(0).toLowerCase()}${next.title.slice(1)}.`
                : "Os passos que faltam precisam de um administrador."}
          </p>
        </div>
        <button
          type="button"
          onClick={hide}
          disabled={pending}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[13px] font-semibold text-muted hover:bg-surface-2 hover:text-fg disabled:opacity-50"
          title={forced ? "Ocultar de novo" : "Ocultar este quadro"}
        >
          <X className="size-4" aria-hidden /> Ocultar
        </button>
      </div>
      <div className="px-5 pt-3" aria-hidden>
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
          <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <ol className="flex flex-col p-2">
        {steps.map((s, i) => {
          const isNext = next?.key === s.key;
          return (
            <li key={s.key}>
              <div className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5", isNext && "bg-primary/6")}>
                <span
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-full border-2 text-[11px] font-bold tabular",
                    s.done ? "border-primary bg-primary text-on-primary" : isNext ? "border-primary text-primary" : "border-line text-muted",
                  )}
                  aria-label={s.done ? "Concluído" : `Passo ${i + 1}`}
                >
                  {s.done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm font-semibold", s.done && "text-muted line-through decoration-muted/50")}>{s.title}</span>
                  <span className="block text-xs text-muted">{s.done ? (s.doneHint ?? "Concluído") : s.lockedReason ?? s.hint}</span>
                </span>
                {!s.done &&
                  (s.lockedReason ? (
                    <span className="hidden shrink-0 rounded-md bg-surface-2 px-2 py-1 text-[11px] font-semibold text-muted sm:inline">Com o administrador</span>
                  ) : (
                    <Link
                      href={s.href}
                      className={cn(
                        "inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-3 text-[13px] font-semibold transition-colors",
                        isNext ? "bg-primary text-on-primary hover:bg-primary-hover" : "border border-line bg-surface hover:bg-surface-2",
                      )}
                    >
                      {s.cta} <ChevronRight className="size-3.5" aria-hidden />
                    </Link>
                  ))}
                {s.done && (
                  <Link href={s.href} className="hidden shrink-0 text-xs font-medium text-muted hover:text-fg sm:inline">
                    Revisar
                  </Link>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

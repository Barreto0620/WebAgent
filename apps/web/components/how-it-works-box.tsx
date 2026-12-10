"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { ChevronUp, Lightbulb } from "lucide-react";
import { setHelpClosed } from "@/app/actions/guide";
import type { HelpEntry } from "./help-content";

export function HowItWorksBox({ area, entry, initialOpen }: { area: string; entry: HelpEntry; initialOpen: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  const [, start] = useTransition();

  function toggle(next: boolean) {
    setOpen(next);
    start(() => setHelpClosed(area, !next));
  }

  if (!open)
    return (
      <button
        type="button"
        onClick={() => toggle(true)}
        className="inline-flex w-fit items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-fg"
        aria-expanded={false}
      >
        <Lightbulb className="size-3.5 text-sky-500" aria-hidden /> Como funciona?
      </button>
    );

  return (
    <section aria-label="Como funciona" className="rounded-xl border border-sky-500/30 bg-sky-500/6 px-4 py-3.5">
      <div className="flex items-start gap-3">
        <Lightbulb className="mt-0.5 size-4 shrink-0 text-sky-500" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Como funciona</p>
          <p className="mt-0.5 text-[13px] text-muted">{entry.summary}</p>
          <ol className="mt-2 grid gap-x-6 gap-y-1.5 text-[13px] md:grid-cols-2">
            {entry.steps.map((s, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-px grid size-[18px] shrink-0 place-items-center rounded-full bg-sky-500/15 text-[10.5px] font-bold text-sky-500 tabular">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
          <Link href="/ajuda" className="mt-2 inline-block text-xs font-semibold text-sky-500 hover:underline">
            Ver o guia completo
          </Link>
        </div>
        <button
          type="button"
          onClick={() => toggle(false)}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-muted hover:bg-surface-2 hover:text-fg"
          aria-expanded
        >
          <ChevronUp className="size-3.5" aria-hidden /> Recolher
        </button>
      </div>
    </section>
  );
}

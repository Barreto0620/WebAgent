"use client";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Clock, Plus, X } from "lucide-react";
import { isPostingTime, MAX_POSTING_TIMES, normalizePostingTimes, type PostingSlots } from "@webagent/shared";
import { savePostingSlots } from "@/app/actions/posts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface SlotSystem {
  id: string;
  name: string;
  color: string;
  slots: PostingSlots | null;
}

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const DAYS = [
  { n: 1, short: "Seg", name: "Segunda" },
  { n: 2, short: "Ter", name: "Terça" },
  { n: 3, short: "Qua", name: "Quarta" },
  { n: 4, short: "Qui", name: "Quinta" },
  { n: 5, short: "Sex", name: "Sexta" },
  { n: 6, short: "Sáb", name: "Sábado" },
  { n: 0, short: "Dom", name: "Domingo" },
];

const initialOf = (s: SlotSystem): PostingSlots => s.slots ?? { times: [], weekdays: EVERY_DAY };
const same = (a: PostingSlots, b: PostingSlots) => a.times.join() === b.times.join() && [...a.weekdays].sort().join() === [...b.weekdays].sort().join();

/** Botão "Horários": define em que horas e dias cada sistema posta. */
export function SlotsButton({ systems }: { systems: SlotSystem[] }) {
  const [open, setOpen] = useState(false);
  const none = systems.every((s) => !s.slots?.times.length);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold hover:bg-surface-2", none && "text-primary")}
      >
        <Clock className="size-3.5" aria-hidden /> {none ? "Definir horários" : "Horários"}
      </button>
      {open && <SlotsDialog systems={systems} onClose={() => setOpen(false)} />}
    </>
  );
}

function SlotsDialog({ systems, onClose }: { systems: SlotSystem[]; onClose: () => void }) {
  const router = useRouter();
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(systems[0]!.id);
  const [drafts, setDrafts] = useState<Record<string, PostingSlots>>(() => Object.fromEntries(systems.map((s) => [s.id, initialOf(s)])));
  const [entry, setEntry] = useState("");
  const [pending, start] = useTransition();
  const draft = drafts[current]!;
  const full = draft.times.length >= MAX_POSTING_TIMES;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      opener?.focus();
    };
    // Só ao abrir e fechar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const withEntry = (all: Record<string, PostingSlots>) =>
    isPostingTime(entry) && all[current]!.times.length < MAX_POSTING_TIMES
      ? { ...all, [current]: { ...all[current]!, times: normalizePostingTimes([...all[current]!.times, entry]) } }
      : all;
  const patch = (p: Partial<PostingSlots>) => setDrafts((d) => ({ ...d, [current]: { ...d[current]!, ...p } }));
  const add = () => {
    setDrafts(withEntry);
    setEntry("");
  };

  // Horário digitado e não adicionado também conta: evita salvar sem ele por engano
  const final = withEntry(drafts);
  const changed = systems.filter((s) => !same(final[s.id]!, initialOf(s)));
  const invalid = systems.find((s) => final[s.id]!.weekdays.length === 0);

  function save() {
    start(async () => {
      for (const s of changed) {
        const r = await savePostingSlots(s.id, final[s.id]!).catch(() => ({ ok: false as const, error: "Sem conexão com o servidor. Tente de novo." }));
        if (!r.ok) {
          toast.error(systems.length > 1 ? `${s.name}: ${r.error}` : r.error);
          router.refresh();
          return;
        }
      }
      toast.success("Horários de postagem salvos.");
      onClose();
      router.refresh();
    });
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div ref={box} tabIndex={-1} className="w-full max-w-md outline-none">
        <Card className="max-h-[90dvh] overflow-y-auto rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-xl sm:pb-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 id={titleId} className="flex items-center gap-2 font-bold">
                <Clock className="size-4 text-primary" aria-hidden /> Horários de postagem
              </h2>
              <p className="mt-1 text-[13px] text-muted">De hoje em diante, o calendário marca com um X cada horário que ainda está sem conteúdo.</p>
            </div>
            <button type="button" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2" aria-label="Fechar">
              <X className="size-4" />
            </button>
          </div>

          {systems.length > 1 && (
            <div role="group" aria-label="Sistema" className="mb-4 flex flex-wrap gap-2">
              {systems.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={s.id === current}
                  onClick={() => {
                    add();
                    setCurrent(s.id);
                  }}
                  className={cn(
                    "inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-[13px] font-semibold",
                    s.id === current ? "border-primary bg-primary/12" : "border-line text-muted hover:bg-surface-2 hover:text-fg",
                  )}
                >
                  <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden /> {s.name}
                </button>
              ))}
            </div>
          )}

          <h3 className="mb-2 text-xs font-semibold text-muted">Horários</h3>
          <ul className="flex flex-wrap gap-2">
            {draft.times.length === 0 && <li className="text-sm text-muted">Nenhum: o calendário não marca o que falta.</li>}
            {draft.times.map((t) => (
              <li key={t} className="inline-flex h-9 items-center rounded-lg border border-line bg-surface-2 pl-3 text-sm font-semibold tabular">
                {t}
                <button
                  type="button"
                  onClick={() => patch({ times: draft.times.filter((x) => x !== t) })}
                  className="grid h-full w-8 place-items-center rounded-r-lg text-muted hover:text-danger"
                  aria-label={`Remover ${t}`}
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
          <form
            className="mt-3 flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <Input type="time" value={entry} disabled={full} onChange={(e) => setEntry(e.target.value)} aria-label="Novo horário" className="w-32" />
            <Button type="submit" variant="secondary" disabled={full || !isPostingTime(entry)}>
              <Plus className="size-4" aria-hidden /> Adicionar
            </Button>
            {full && <span className="text-xs text-gold">Máximo de {MAX_POSTING_TIMES}.</span>}
          </form>

          <h3 className="mt-5 mb-2 text-xs font-semibold text-muted">Dias em que você posta</h3>
          <div className="grid grid-cols-7 gap-1.5">
            {DAYS.map((d) => {
              const on = draft.weekdays.includes(d.n);
              return (
                <button
                  key={d.n}
                  type="button"
                  aria-pressed={on}
                  aria-label={d.name}
                  onClick={() => patch({ weekdays: on ? draft.weekdays.filter((x) => x !== d.n) : [...draft.weekdays, d.n].sort() })}
                  className={cn("h-9 rounded-lg border text-xs font-semibold", on ? "border-primary bg-primary/12 text-primary" : "border-line text-muted hover:bg-surface-2")}
                >
                  {d.short}
                </button>
              );
            })}
          </div>

          <div className="mt-5 flex items-center justify-end gap-2">
            {invalid && <span className="mr-auto text-xs text-gold">Marque pelo menos um dia{systems.length > 1 ? ` em ${invalid.name}` : ""}.</span>}
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button loading={pending} disabled={changed.length === 0 || Boolean(invalid)} onClick={save}>
              Salvar horários
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

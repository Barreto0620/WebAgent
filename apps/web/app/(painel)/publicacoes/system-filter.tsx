"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2, Plus, X } from "lucide-react";
import { setPostsSystems } from "@/app/actions/posts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface FilterSystem {
  id: string;
  name: string;
  color: string;
}

/** Escolhe os sistemas mostrados no calendário. Opcional: sem escolha, segue o sistema ativo. */
export function SystemFilter({ systems, selected, activeId }: { systems: FilterSystem[]; selected: string[]; activeId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(selected);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const shown = systems.filter((s) => selected.includes(s.id));
  const isDefault = selected.length === 1 && selected[0] === activeId;
  const all = draft.length === systems.length;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  function apply(ids: string[]) {
    start(async () => {
      const r = await setPostsSystems(ids).catch(() => ({ ok: false as const, error: "Sem conexão com o servidor. Tente de novo." }));
      if (!r.ok) return void toast.error(r.error);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <section aria-label="Sistemas no calendário" className="relative flex flex-wrap items-center gap-2" aria-busy={pending || undefined}>
      <span className="mr-1 text-xs font-semibold text-muted">Sistemas no calendário</span>
      {shown.map((s) => (
        <span key={s.id} className="inline-flex h-9 max-w-full items-center gap-2 rounded-lg border border-line bg-surface pl-3 text-[13px] font-semibold">
          <span className="size-2.5 shrink-0 rounded-sm" style={{ background: s.color }} aria-hidden />
          <span className={cn("truncate", shown.length === 1 && "pr-3")}>{s.name}</span>
          {shown.length > 1 && (
            <button
              type="button"
              disabled={pending}
              onClick={() => apply(selected.filter((x) => x !== s.id))}
              className="grid h-full w-8 shrink-0 place-items-center rounded-r-lg text-muted hover:bg-surface-2 hover:text-fg disabled:opacity-50"
              aria-label={`Tirar ${s.name} do calendário`}
            >
              <X className="size-3.5" />
            </button>
          )}
        </span>
      ))}

      <div ref={ref} className="lg:relative">
        <button
          ref={trigger}
          type="button"
          onClick={() => {
            setDraft(selected);
            setOpen((o) => !o);
          }}
          aria-haspopup="dialog"
          aria-expanded={open}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-dashed border-line px-3 text-[13px] font-semibold text-primary hover:border-primary/60 hover:bg-surface-2"
        >
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />}
          {shown.length === systems.length ? "Escolher sistemas" : "Adicionar sistema"}
        </button>
        {open && (
          <div
            role="dialog"
            aria-label="Escolher sistemas do calendário"
            className="absolute inset-x-0 top-full z-40 mt-2 rounded-xl border border-line bg-surface shadow-xl sm:right-auto sm:w-80"
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <span className="text-sm font-bold">Quais sistemas mostrar?</span>
              <button type="button" onClick={() => setDraft(all ? [] : systems.map((s) => s.id))} className="rounded-md px-2 py-1 text-xs font-semibold text-primary hover:bg-surface-2">
                {all ? "Limpar" : "Marcar todos"}
              </button>
            </div>
            <ul className="max-h-72 overflow-y-auto p-1.5">
              {systems.map((s) => {
                const on = draft.includes(s.id);
                return (
                  <li key={s.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 text-sm hover:bg-surface-2 has-focus-visible:outline-2 has-focus-visible:outline-primary">
                      <input type="checkbox" checked={on} onChange={() => setDraft((d) => (on ? d.filter((x) => x !== s.id) : [...d, s.id]))} className="size-4 accent-[var(--primary)]" />
                      <span className="size-3 shrink-0 rounded" style={{ background: s.color }} aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{s.name}</span>
                      {s.id === activeId && <span className="text-[11px] text-muted">ativo</span>}
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-end gap-2 border-t border-line p-3">
              {draft.length === 0 && <span className="mr-auto text-xs text-gold">Marque pelo menos um.</span>}
              <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button size="sm" loading={pending} disabled={draft.length === 0} onClick={() => apply(draft)}>
                {!pending && <Check className="size-4" aria-hidden />} Confirmar filtro
              </Button>
            </div>
          </div>
        )}
      </div>

      {!isDefault && (
        <button type="button" disabled={pending} onClick={() => apply([])} className="h-9 rounded-lg px-2 text-xs font-semibold text-muted hover:bg-surface-2 hover:text-fg disabled:opacity-50">
          Só o sistema ativo
        </button>
      )}
    </section>
  );
}

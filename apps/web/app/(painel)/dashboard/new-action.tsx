"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarPlus, ChevronDown, Megaphone, MessagesSquare, Plus, UserPlus, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/atendimento", label: "Abrir conversas", hint: "Responder quem está na fila", icon: MessagesSquare, min: 1 },
  { href: "/publicacoes/nova", label: "Nova publicação", hint: "Foto, vídeo e legenda no calendário", icon: CalendarPlus, min: 2 },
  { href: "/campanhas/nova", label: "Nova campanha", hint: "Mensagem para vários contatos", icon: Megaphone, min: 2 },
  { href: "/respostas-rapidas", label: "Nova resposta rápida", hint: "Texto pronto para o chat", icon: Zap, min: 2 },
  { href: "/equipe", label: "Convidar pessoa", hint: "Login para a equipe", icon: UserPlus, min: 3 },
] as const;

const RANK: Record<string, number> = { agent: 1, supervisor: 2, admin: 3 };

/** Atalho para as ações mais comuns, filtrado pelo papel de quem está logado. */
export function NewAction({ role }: { role: string | null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const rank = RANK[role ?? ""] ?? 0;
  const items = ITEMS.filter((i) => rank >= i.min);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (items.length <= 1) return null;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover"
      >
        <Plus className="size-4" aria-hidden /> Nova ação <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-72 overflow-hidden rounded-xl border border-line bg-surface p-1.5 shadow-2xl">
          {items.map((it) => {
            const Icon = it.icon;
            return (
              <Link key={it.href} href={it.href} role="menuitem" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-surface-2">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{it.label}</span>
                  <span className="block truncate text-xs text-muted">{it.hint}</span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

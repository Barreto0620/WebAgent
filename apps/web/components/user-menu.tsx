"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { BellRing, Download, LogOut, Moon, Settings, Sun } from "lucide-react";
import { initials } from "@/lib/utils";
import { setTheme } from "@/app/actions/profile";
import { unsubscribeThisDevice, usePwa } from "./pwa/pwa-provider";

export function UserMenu({ name, email, avatar, theme }: { name: string; email: string; avatar: string | null; theme: string }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(theme === "light" ? "light" : "dark");
  const [, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const { canInstall, install, push } = usePwa();
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  function toggleTheme() {
    const next = current === "dark" ? "light" : "dark";
    setCurrent(next);
    document.documentElement.dataset.theme = next;
    start(() => setTheme(next));
  }

  return (
    <div ref={ref} className="relative flex items-center gap-1">
      <button onClick={toggleTheme} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg" aria-label={current === "dark" ? "Usar tema claro" : "Usar tema escuro"}>
        {current === "dark" ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
      </button>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" className="flex items-center gap-2 rounded-full p-0.5 hover:bg-surface-2" aria-label="Menu da conta">
        {avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatar} alt="" className="size-8 rounded-full object-cover" />
        ) : (
          <span className="grid size-8 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">{initials(name)}</span>
        )}
      </button>
      {open && (
        <div role="menu" className="absolute top-full right-0 z-40 mt-2 w-[min(18rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
          <div className="border-b border-line px-4 py-3">
            <p className="truncate text-sm font-semibold">{name}</p>
            <p className="truncate text-xs text-muted">{email}</p>
          </div>
          <Link role="menuitem" href="/configuracoes" onClick={() => setOpen(false)} className="flex items-center gap-2 px-4 py-3 text-sm hover:bg-surface-2 sm:py-2.5">
            <Settings className="size-4 text-muted" /> Configurações
          </Link>
          {push === "off" || push === "needs-install" ? (
            <Link role="menuitem" href="/configuracoes#notificacoes" onClick={() => setOpen(false)} className="flex items-center gap-2 px-4 py-3 text-sm hover:bg-surface-2 sm:py-2.5">
              <BellRing className="size-4 text-primary" /> Ativar notificações no celular
            </Link>
          ) : null}
          {canInstall && (
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                void install();
              }}
              className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm hover:bg-surface-2 sm:py-2.5"
            >
              <Download className="size-4 text-primary" /> Instalar o app WebAgent
            </button>
          )}
          <form
            action="/auth/sair"
            method="post"
            onSubmit={async (e) => {
              // Este aparelho para de receber os avisos de quem saiu (celular compartilhado)
              e.preventDefault();
              if (leaving) return;
              const form = e.currentTarget;
              setLeaving(true);
              await unsubscribeThisDevice();
              form.submit();
            }}
          >
            <button role="menuitem" type="submit" disabled={leaving} className="flex w-full items-center gap-2 border-t border-line px-4 py-3 text-left text-sm text-danger hover:bg-surface-2 disabled:opacity-60 sm:py-2.5">
              <LogOut className="size-4" /> {leaving ? "Saindo…" : "Sair"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

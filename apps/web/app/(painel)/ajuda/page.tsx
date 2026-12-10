import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getSession } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { hasRole, NAV } from "@/components/nav";
import { HELP } from "@/components/help-content";

export const metadata: Metadata = { title: "Guia rápido" };

/** Guia rápido: o que cada área faz e como começar, na ordem do menu. */
export default async function AjudaPage() {
  const { active, role } = await getSession();
  const sections = NAV.map((s) => ({ ...s, items: s.items.filter((it) => hasRole(role, it.min) && HELP[it.href]) })).filter((s) => s.items.length);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={active?.name ?? "WebAgent"}
        title="Guia rápido"
        description="O que cada área faz e como começar. Cada tela também tem um quadro “Como funciona” no topo."
        action={
          <Link href="/dashboard?guia=1" className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-semibold hover:bg-surface-2">
            Ver primeiros passos
          </Link>
        }
      />

      <nav aria-label="Áreas" className="flex flex-wrap gap-2">
        {sections.map((s) => (
          <a key={s.group ?? "inicio"} href={`#${slug(s.group ?? "Início")}`} className="rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-semibold hover:bg-surface-2">
            {s.group ?? "Início"}
          </a>
        ))}
      </nav>

      {sections.map((s) => (
        <section key={s.group ?? "inicio"} id={slug(s.group ?? "Início")} className="flex scroll-mt-20 flex-col gap-3">
          <h2 className="text-xs font-bold tracking-[0.12em] text-primary uppercase">{s.group ?? "Início"}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {s.items.map((it) => {
              const h = HELP[it.href]!;
              const Icon = it.icon;
              return (
                <Card key={it.href} className="flex flex-col gap-3 p-5">
                  <div className="flex items-start gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-bold">{it.label}</h3>
                      <p className="text-sm text-muted">{h.summary}</p>
                    </div>
                  </div>
                  <ol className="ml-1 flex flex-col gap-1.5 text-sm">
                    {h.steps.map((step, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-surface-2 text-[11px] font-bold text-muted tabular">{i + 1}</span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                  <Link href={it.href} className="mt-auto inline-flex w-fit items-center gap-1 text-sm font-semibold text-primary hover:underline">
                    Abrir {it.label} <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </Card>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function slug(t: string) {
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
}

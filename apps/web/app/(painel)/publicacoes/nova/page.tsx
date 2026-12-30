import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { ArrowLeft } from "lucide-react";
import { isPostingTime } from "@webagent/shared";
import { canManage, getSession } from "@/lib/session";
import { loadSlotChoices, suggestPlannedAt } from "@/lib/posting-slots";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Composer } from "../composer";

export const metadata: Metadata = { title: "Nova publicação" };

const longDate = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" });

/** Aceita só datas reais no formato AAAA-MM-DD (vindas do clique no calendário). */
function parseDay(raw: string | undefined): string | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const d = new Date(`${raw}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw ? null : raw;
}

export default async function NovaPublicacaoPage({ searchParams }: { searchParams: Promise<{ data?: string; hora?: string; sistema?: string }> }) {
  const { supabase, active, systems, roleIn } = await getSession();
  if (!active) redirect("/sistemas");
  const { data, hora, sistema } = await searchParams;
  const options = systems.filter((s) => canManage(roleIn(s.id), "supervisor"));
  const system = options.find((s) => s.id === sistema) ?? options.find((s) => s.id === active.id);
  if (!system) redirect("/publicacoes");
  const day = parseDay(data);
  const [{ data: accounts }, choices] = await Promise.all([
    supabase.from("social_accounts").select("id, provider, name, avatar_url, status").eq("system_id", system.id).order("provider"),
    loadSlotChoices(supabase, system, { day }),
  ]);
  const plannedAt = suggestPlannedAt(choices, day, hora && isPostingTime(hora) ? hora : null);
  return (
    <div className="flex flex-col gap-6">
      <Link href={day ? `/publicacoes?m=${day.slice(0, 7)}` : "/publicacoes"} className="inline-flex w-fit items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Publicações
      </Link>
      <PageHeader
        eyebrow={system.name}
        title="Nova publicação"
        description={day ? `Para ${longDate.format(new Date(`${day}T12:00:00Z`))}` : "Monte o conteúdo, escolha a data e salve no calendário. Publicar nas redes é opcional."}
      />
      {options.length > 1 && (
        <nav aria-label="Sistema da publicação" className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold text-muted">Criar em</span>
          {options.map((s) => (
            <Link
              key={s.id}
              href={`/publicacoes/nova?${new URLSearchParams({ ...(day ? { data: day } : {}), sistema: s.id })}`}
              replace
              scroll={false}
              aria-current={s.id === system.id ? "true" : undefined}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-[13px] font-semibold",
                s.id === system.id ? "border-primary bg-primary/12" : "border-line text-muted hover:bg-surface-2 hover:text-fg",
              )}
            >
              <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden /> {s.name}
            </Link>
          ))}
          <span className="text-xs text-muted">Escolha antes de preencher: trocar de sistema limpa o formulário.</span>
        </nav>
      )}
      <Composer
        key={system.id}
        systemId={system.id}
        postId={randomUUID()}
        timezone={system.timezone}
        initial={{ caption: "", hashtags: [], media: [], accountIds: [], plannedAt }}
        slotChoices={choices}
        accounts={accounts ?? []}
      />
    </div>
  );
}

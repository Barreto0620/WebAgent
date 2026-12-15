import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { zonedParts } from "@webagent/shared";
import { canManage, getSession } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { HowItWorks } from "@/components/how-it-works";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { POST_STATUS, type PostStatus } from "./shared";
import { CalendarGrid, type CalendarPost } from "./calendar-grid";
import { authorName, loadPeople } from "@/lib/people";

export const metadata: Metadata = { title: "Publicações" };

const monthFmt = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const timeFmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const dayFmt = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" });
const shortFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" });
const LEGEND: PostStatus[] = ["draft", "scheduled", "published", "failed"];

export default async function PublicacoesPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { supabase, active, role } = await getSession();
  if (!active) redirect("/sistemas");
  const manage = canManage(role, "supervisor");

  const today = zonedParts(new Date(), active.timezone).isoDate;
  const m = (await searchParams).m;
  const [y, mo] = (m && /^\d{4}-\d{2}$/.test(m) ? m : today.slice(0, 7)).split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, mo - 1, 1));
  const from = new Date(Date.UTC(y, mo - 1, 1) - 86_400_000).toISOString();
  const to = new Date(Date.UTC(y, mo, 1) + 86_400_000).toISOString();
  const prev = `${mo === 1 ? y - 1 : y}-${String(mo === 1 ? 12 : mo - 1).padStart(2, "0")}`;
  const next = `${mo === 12 ? y + 1 : y}-${String(mo === 12 ? 1 : mo + 1).padStart(2, "0")}`;

  const [{ data: monthPosts }, { data: drafts }, { data: accounts }] = await Promise.all([
    supabase.from("posts").select("id, caption, status, scheduled_at, published_at, created_by, post_targets(social_accounts(provider))").eq("system_id", active.id).or(`and(scheduled_at.gte.${from},scheduled_at.lt.${to}),and(published_at.gte.${from},published_at.lt.${to})`).limit(500),
    supabase.from("posts").select("id, caption, status, scheduled_at, updated_at, created_by").eq("system_id", active.id).in("status", ["draft", "failed", "partial"]).order("updated_at", { ascending: false }).limit(20),
    supabase.from("social_accounts").select("id").eq("system_id", active.id),
  ]);

  const people = await loadPeople(supabase, active.id, [...(monthPosts ?? []), ...(drafts ?? [])].map((p) => p.created_by));
  const byDay = new Map<string, CalendarPost[]>();
  for (const p of monthPosts ?? []) {
    const when = p.scheduled_at ?? p.published_at;
    if (!when) continue;
    const key = zonedParts(new Date(when), active.timezone).isoDate;
    byDay.set(key, [...(byDay.get(key) ?? []), { id: p.id, caption: p.caption, status: p.status as PostStatus, scheduled_at: p.scheduled_at, author: authorName(people, p.created_by) }]);
  }
  const upcoming = (monthPosts ?? [])
    .filter((p) => p.status === "scheduled" && p.scheduled_at && new Date(p.scheduled_at) > new Date())
    .sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!))
    .slice(0, 8);


  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={active.name}
        title="Publicações"
        description={manage ? "Planeje no calendário, guarde fotos, vídeos e legendas, e publique no Instagram, Facebook e TikTok quando quiser. Clique em um dia para criar." : "Calendário de conteúdo do Instagram, Facebook e TikTok."}
        action={
          manage ? (
            <Link href="/publicacoes/nova" className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover">
              <Plus className="size-4" /> Nova publicação
            </Link>
          ) : undefined
        }
      />
      <HowItWorks area="/publicacoes" />

      {(accounts ?? []).length === 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-line bg-surface-2/60 px-4 py-3 text-sm text-muted">
          <CalendarDays className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>
            Nenhuma rede conectada: você já pode criar, salvar e baixar seus conteúdos pelo calendário. Para a postagem sair sozinha, conecte em{" "}
            <Link href="/canais" className="font-semibold text-fg underline">
              Canais
            </Link>
            .
          </span>
        </p>
      )}

      <div className="grid items-start gap-4 *:min-w-0 xl:grid-cols-[1fr_320px]">
        <Card className="min-w-0 overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 className="font-display text-base font-bold first-letter:uppercase">{monthFmt.format(first)}</h2>
            <div className="flex gap-1">
              <Link href={`/publicacoes?m=${prev}`} className="grid size-8 place-items-center rounded-lg hover:bg-surface-2" aria-label="Mês anterior"><ChevronLeft className="size-4" /></Link>
              <Link href="/publicacoes" className="rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-surface-2">Hoje</Link>
              <Link href={`/publicacoes?m=${next}`} className="grid size-8 place-items-center rounded-lg hover:bg-surface-2" aria-label="Próximo mês"><ChevronRight className="size-4" /></Link>
            </div>
          </div>
          <CalendarGrid year={y} month={mo} today={today} timezone={active.timezone} manage={manage} byDay={Object.fromEntries(byDay)} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-2.5 text-[11px] text-muted">
            {LEGEND.map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className={cn("size-1.5 rounded-full", POST_STATUS[k].dot)} /> {POST_STATUS[k].label}
              </span>
            ))}
            {manage && <span className="ml-auto hidden sm:inline">Clique no dia para criar · arraste para mover · ícone de cópia para duplicar</span>}
          </div>
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader title="Próximas" />
            <ul className="divide-y divide-line">
              {upcoming.length === 0 && <li className="px-5 py-6 text-center text-sm text-muted">Nada agendado neste mês.</li>}
              {upcoming.map((p) => (
                <li key={p.id}>
                  <Link href={`/publicacoes/${p.id}`} className="flex flex-col gap-0.5 px-5 py-2.5 hover:bg-surface-2">
                    <span className="text-xs font-semibold text-primary first-letter:uppercase">{dayFmt.format(new Date(p.scheduled_at!))} · {timeFmt.format(new Date(p.scheduled_at!))}</span>
                    <span className="truncate text-sm">{p.caption || "Sem legenda"}</span>
                    <span className="text-[11px] text-muted">por {authorName(people, p.created_by)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Rascunhos e pendências" />
            <ul className="divide-y divide-line">
              {(drafts ?? []).length === 0 && <li className="px-5 py-6 text-center text-sm text-muted">Nenhum.</li>}
              {(drafts ?? []).map((p) => (
                <li key={p.id}>
                  <Link href={`/publicacoes/${p.id}`} className="flex items-center gap-2 px-5 py-2.5 hover:bg-surface-2">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm">{p.caption || "Sem legenda"}</span>
                      <span className="text-[11px] text-muted">{p.scheduled_at ? `Para ${shortFmt.format(new Date(p.scheduled_at))} · ${timeFmt.format(new Date(p.scheduled_at))}` : "Sem data"} · por {authorName(people, p.created_by)}</span>
                    </span>
                    <Badge tone={POST_STATUS[p.status as PostStatus].tone}>{POST_STATUS[p.status as PostStatus].label}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}

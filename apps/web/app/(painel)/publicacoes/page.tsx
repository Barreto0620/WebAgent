import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, Check, CheckCheck, ChevronLeft, ChevronRight, Circle, Plus, X } from "lucide-react";
import { cookies } from "next/headers";
import { POSTS_SYSTEMS_COOKIE, zonedParts } from "@webagent/shared";
import { canManage, getSession } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { HowItWorks } from "@/components/how-it-works";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { POST_STAGE, POST_STATUS, postView, type PostStatus } from "./shared";
import { CalendarGrid, type CalendarPost } from "./calendar-grid";
import { StageButton } from "./stage-control";
import { SystemFilter } from "./system-filter";
import { SlotsButton } from "./slots-dialog";
import { loadPostingSlots } from "@/lib/posting-slots";
import { formatStamp } from "@/components/activity-history";
import { authorName, loadPeople } from "@/lib/people";

export const metadata: Metadata = { title: "Publicações" };

const monthFmt = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
/** Datas no fuso do sistema de cada publicação */
const timeIn = (iso: string, timeZone: string) => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(iso));
const dayIn = (iso: string, timeZone: string) => new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "short", timeZone }).format(new Date(iso));
const shortIn = (iso: string, timeZone: string) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone }).format(new Date(iso));
/** Mesmos ícones e cores dos itens do calendário */
const LEGEND = [
  { label: POST_STAGE.todo.label, icon: Circle, color: "text-muted" },
  { label: POST_STAGE.programmed.label, icon: Check, color: "text-sky-500" },
  { label: POST_STAGE.done.label, icon: CheckCheck, color: "text-primary" },
  { label: POST_STATUS.failed.label, icon: Circle, color: "text-danger" },
];
const FIELDS = "id, system_id, caption, status, scheduled_at, published_at, created_by, programmed_at, programmed_by, completed_at, completed_by";

export default async function PublicacoesPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { supabase, active, systems, roleIn } = await getSession();
  if (!active) redirect("/sistemas");

  // Sistemas mostrados: a escolha salva neste navegador ou, sem escolha, só o ativo
  const saved = (await cookies()).get(POSTS_SYSTEMS_COOKIE)?.value;
  const picked = saved === "all" ? systems : systems.filter((s) => saved?.split(".").includes(s.id));
  const shown = picked.length ? picked : [active];
  const ids = shown.map((s) => s.id);
  const multi = shown.length > 1;
  const systemOf = new Map(shown.map((s) => [s.id, s]));
  const canEdit = new Set(ids.filter((id) => canManage(roleIn(id), "supervisor")));
  const manage = canEdit.size > 0;
  // "Criar" vai para o sistema ativo quando ele está na tela; senão, para o primeiro mostrado
  const createIn = canEdit.has(active.id) ? active.id : ids.find((id) => canEdit.has(id));
  const newQuery = createIn && createIn !== active.id ? `sistema=${createIn}` : "";

  const today = zonedParts(new Date(), active.timezone).isoDate;
  const m = (await searchParams).m;
  const [y, mo] = (m && /^\d{4}-\d{2}$/.test(m) ? m : today.slice(0, 7)).split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, mo - 1, 1));
  const from = new Date(Date.UTC(y, mo - 1, 1) - 86_400_000).toISOString();
  const to = new Date(Date.UTC(y, mo, 1) + 86_400_000).toISOString();
  const prev = `${mo === 1 ? y - 1 : y}-${String(mo === 1 ? 12 : mo - 1).padStart(2, "0")}`;
  const next = `${mo === 12 ? y + 1 : y}-${String(mo === 12 ? 1 : mo + 1).padStart(2, "0")}`;

  const [{ data: monthPosts, error: monthError }, { data: open, error: openError }, { data: accounts }, slotsOf] = await Promise.all([
    supabase.from("posts").select(FIELDS).in("system_id", ids).or(`and(scheduled_at.gte.${from},scheduled_at.lt.${to}),and(published_at.gte.${from},published_at.lt.${to})`).order("scheduled_at").limit(1000),
    // Pendentes de qualquer mês: tudo que ainda depende de alguém
    supabase.from("posts").select(FIELDS).in("system_id", ids).in("status", ["draft", "failed", "partial"]).is("completed_at", null).order("scheduled_at", { nullsFirst: false }).limit(200),
    supabase.from("social_accounts").select("id").in("system_id", ids).limit(1),
    loadPostingSlots(supabase, ids),
  ]);
  if (monthError || openError) throw new Error("Não foi possível carregar as publicações.");

  const everyone = await Promise.all(
    ids.map((id) =>
      loadPeople(
        supabase,
        id,
        [...(monthPosts ?? []), ...(open ?? [])].filter((p) => p.system_id === id).flatMap((p) => [p.created_by, p.programmed_by, p.completed_by]),
      ),
    ),
  );
  const slotSystems = shown.map((s) => ({ id: s.id, name: s.name, color: s.color, slots: slotsOf.get(s.id) ?? null, manage: canEdit.has(s.id) }));
  const usesSlots = slotSystems.some((s) => s.slots?.times.length);
  const people = new Map(everyone.flatMap((m) => [...m]));
  const now = Date.now();
  const enrich = (p: NonNullable<typeof monthPosts>[number]) => {
    const system = systemOf.get(p.system_id)!;
    const view = postView(p);
    const at = view.stage === "done" ? p.completed_at : p.programmed_at;
    const by = view.stage === "done" ? p.completed_by : p.programmed_by;
    return {
      ...p,
      system,
      view,
      author: authorName(people, p.created_by),
      confirmed: view.manual && view.stage !== "todo" && at ? `${view.label} por ${authorName(people, by)} · ${formatStamp(at, system.timezone)}` : null,
    };
  };

  const month = (monthPosts ?? []).map(enrich);
  const byDay: Record<string, CalendarPost[]> = {};
  for (const p of month) {
    const when = p.scheduled_at ?? p.published_at;
    if (!when) continue;
    (byDay[zonedParts(new Date(when), p.system.timezone).isoDate] ??= []).push({
      id: p.id,
      caption: p.caption,
      status: p.status as PostStatus,
      time: p.scheduled_at ? timeIn(p.scheduled_at, p.system.timezone) : null,
      system: { id: p.system.id, name: p.system.name, color: p.system.color },
      manage: canEdit.has(p.system_id),
      view: p.view,
      confirmed: p.confirmed,
      author: p.author,
    });
  }
  const isUpcoming = (p: { scheduled_at: string | null }) => Boolean(p.scheduled_at && Date.parse(p.scheduled_at) > now);
  const upcoming = month.filter((p) => p.view.stage === "programmed" && isUpcoming(p)).slice(0, 8);
  // A fazer + programadas por fora cuja data já passou (falta confirmar se saíram)
  const pending = (open ?? []).map(enrich).filter((p) => p.view.stage === "todo" || !isUpcoming(p));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={multi ? `${shown.length} sistemas` : shown[0]!.name}
        title="Publicações"
        description={manage ? "Planeje no calendário, guarde fotos, vídeos e legendas, e publique no Instagram, Facebook e TikTok quando quiser. Clique em um dia para criar." : "Calendário de conteúdo do Instagram, Facebook e TikTok."}
        action={
          manage ? (
            <Link href={`/publicacoes/nova${newQuery && `?${newQuery}`}`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover">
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

      {systems.length > 1 && (
        <SystemFilter systems={systems.map((s) => ({ id: s.id, name: s.name, color: s.color }))} selected={ids} activeId={active.id} />
      )}

      <div className="grid items-start gap-4 *:min-w-0 xl:grid-cols-[1fr_320px]">
        <Card className="min-w-0 overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 className="font-display text-base font-bold first-letter:uppercase">{monthFmt.format(first)}</h2>
            <div className="flex items-center gap-1">
              {manage && <SlotsButton systems={slotSystems.filter((s) => s.manage)} />}
              <Link href={`/publicacoes?m=${prev}`} className="grid size-8 place-items-center rounded-lg hover:bg-surface-2" aria-label="Mês anterior"><ChevronLeft className="size-4" /></Link>
              <Link href="/publicacoes" className="rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-surface-2">Hoje</Link>
              <Link href={`/publicacoes?m=${next}`} className="grid size-8 place-items-center rounded-lg hover:bg-surface-2" aria-label="Próximo mês"><ChevronRight className="size-4" /></Link>
            </div>
          </div>
          <CalendarGrid year={y} month={mo} today={today} manage={manage} multi={multi} newQuery={newQuery && `&${newQuery}`} slotSystems={slotSystems} byDay={byDay} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-2.5 text-[11px] text-muted">
            {LEGEND.map((k) => (
              <span key={k.label} className="inline-flex items-center gap-1.5">
                <k.icon className={cn("size-3", k.color)} aria-hidden /> {k.label}
              </span>
            ))}
            {usesSlots && (
              <span className="inline-flex items-center gap-1.5">
                <X className="size-3 text-gold" aria-hidden /> Falta conteúdo
              </span>
            )}
            {manage && <span className="ml-auto hidden sm:inline">Clique no círculo para confirmar · no dia para criar · arraste para mover</span>}
          </div>
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader title="Próximas" description={upcoming.length ? "Já programadas neste mês" : undefined} />
            <ul className="divide-y divide-line">
              {upcoming.length === 0 && <li className="px-5 py-6 text-center text-sm text-muted">Nada programado neste mês.</li>}
              {upcoming.map((p) => (
                <li key={p.id}>
                  <Link href={`/publicacoes/${p.id}`} className="flex flex-col gap-0.5 px-5 py-2.5 hover:bg-surface-2">
                    <span className="text-xs font-semibold text-primary first-letter:uppercase">{dayIn(p.scheduled_at!, p.system.timezone)} · {timeIn(p.scheduled_at!, p.system.timezone)}</span>
                    <span className="truncate text-sm">{p.caption || "Sem legenda"}</span>
                    {multi && <SystemTag name={p.system.name} color={p.system.color} />}
                    <span className="text-[11px] text-muted">{p.confirmed ?? `por ${p.author}`}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader
              title={pending.length ? `Rascunhos e pendências (${pending.length})` : "Rascunhos e pendências"}
              description={pending.length ? "Confirme conforme for programando e concluindo" : undefined}
            />
            <ul className="max-h-[32rem] divide-y divide-line overflow-y-auto">
              {pending.length === 0 && <li className="px-5 py-6 text-center text-sm text-muted">Nenhum.</li>}
              {pending.map((p) => (
                <li key={p.id} className="flex flex-col gap-2 px-5 py-2.5">
                  <Link href={`/publicacoes/${p.id}`} className="-mx-2 flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-surface-2">
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-sm">{p.caption || "Sem legenda"}</span>
                      {multi && <SystemTag name={p.system.name} color={p.system.color} />}
                      <span className="text-[11px] text-muted">
                        {p.scheduled_at ? `Para ${shortIn(p.scheduled_at, p.system.timezone)} · ${timeIn(p.scheduled_at, p.system.timezone)}` : "Sem data"} · {p.confirmed ?? `por ${p.author}`}
                      </span>
                    </span>
                    <Badge tone={p.view.tone}>{p.view.label}</Badge>
                  </Link>
                  {canEdit.has(p.system_id) && <StageButton id={p.id} stage={p.view.stage} className="self-start" />}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}

function SystemTag({ name, color }: { name: string; color: string }) {
  return (
    <span className="flex items-center gap-1.5 text-[11px] font-semibold">
      <span className="size-2 shrink-0 rounded-sm" style={{ background: color }} aria-hidden /> <span className="truncate">{name}</span>
    </span>
  );
}

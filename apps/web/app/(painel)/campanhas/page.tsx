import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FilePen, History, PauseCircle, Plus } from "lucide-react";
import { canManage, getSession } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { HowItWorks } from "@/components/how-it-works";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { timeAgo } from "@/lib/utils";
import { CAMPAIGN_STATUS } from "./status";
import { loadQueue, loteSettings, pendingOf } from "./queue-data";
import { LoteActions, LoteChips, QueueBoard } from "./queue-board";
import { authorName, loadPeople } from "@/lib/people";
import { AuthorLine } from "@/components/activity-history";

export const metadata: Metadata = { title: "Campanhas" };

function Section({ icon: Icon, title, count, children }: { icon: typeof History; title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <h2 className="flex items-center gap-2 text-sm font-semibold text-muted">
        <Icon className="size-4" aria-hidden /> {title} <span className="rounded-full bg-surface-2 px-2 text-xs tabular">{count}</span>
      </h2>
      {children}
    </section>
  );
}

export default async function CampanhasPage() {
  const { supabase, active, role } = await getSession();
  if (!active) redirect("/sistemas");
  if (!canManage(role, "supervisor")) redirect("/dashboard");

  const [queue, { data: others }] = await Promise.all([
    loadQueue(supabase, active.id, active.timezone),
    supabase
      .from("campaigns")
      .select("*")
      .eq("system_id", active.id)
      .in("status", ["paused", "draft", "completed", "canceled"])
      .order("created_at", { ascending: false })
      .limit(60),
  ]);
  const people = await loadPeople(supabase, active.id, (others ?? []).map((c) => c.created_by));
  const by = (c: { created_by: string | null }) => authorName(people, c.created_by);
  const paused = (others ?? []).filter((c) => c.status === "paused");
  const drafts = (others ?? []).filter((c) => c.status === "draft");
  const history = (others ?? []).filter((c) => c.status === "completed" || c.status === "canceled");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={active.name}
        title="Campanhas"
        description="Cada planilha vira um lote com data, hora e ajustes próprios. Os lotes saem um de cada vez pelo número, na ordem de início, para proteger contra bloqueio."
        action={
          <Link href="/campanhas/nova" className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover">
            <Plus className="size-4" /> Nova campanha
          </Link>
        }
      />
      <HowItWorks area="/campanhas" />

      <QueueBoard queue={queue} systemId={active.id} />

      {paused.length > 0 && (
        <Section icon={PauseCircle} title="Pausadas (fora da fila)" count={paused.length}>
          <Card className="divide-y divide-line">
            {paused.map((c) => (
              <div key={c.id} className="flex flex-col gap-2 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <Link href={`/campanhas/${c.id}`} className="min-w-0 flex-1 truncate font-semibold hover:text-primary">{c.name}</Link>
                  <span className="text-xs text-muted tabular">{c.total - pendingOf(c)}/{c.total}</span>
                  <LoteActions id={c.id} status={c.status} />
                </div>
                <LoteChips s={loteSettings(c)} typing={c.typing} />
                <AuthorLine name={by(c)} at={c.created_at} timeZone={active.timezone} />
              </div>
            ))}
          </Card>
        </Section>
      )}

      {drafts.length > 0 && (
        <Section icon={FilePen} title="Rascunhos" count={drafts.length}>
          <Card className="divide-y divide-line">
            {drafts.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3.5">
                <Link href={`/campanhas/${c.id}`} className="min-w-0 flex-1 truncate font-semibold hover:text-primary">{c.name}</Link>
                <span className="text-xs text-muted">{c.kind === "leads" ? `${c.total} leads` : "quem aceitou receber"} · por <b className="font-medium text-fg">{by(c)}</b> · {timeAgo(c.created_at)}</span>
                <LoteActions id={c.id} status={c.status} />
              </div>
            ))}
          </Card>
        </Section>
      )}

      <Section icon={History} title="Histórico" count={history.length}>
        {history.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-5 py-6 text-center text-sm text-muted">Os lotes concluídos e cancelados aparecem aqui.</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {history.map((c) => {
              const st = CAMPAIGN_STATUS[c.status];
              const done = c.sent + c.failed + c.skipped;
              const pct = c.total ? Math.round((done / c.total) * 100) : 0;
              return (
                <li key={c.id}>
                  <Link href={`/campanhas/${c.id}`} className="block">
                    <Card className="flex flex-col gap-3 p-4 transition-colors hover:border-primary/50">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate font-bold">{c.name}</p>
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="flex flex-wrap gap-x-3 text-xs text-muted tabular">
                        <span>{c.sent} de {c.total} enviadas</span>
                        {c.failed > 0 && <span className="text-danger">{c.failed} falhas</span>}
                        {c.kind === "leads" ? <span>{c.replied} responderam · {c.source_name ?? "planilha"}</span> : <span>{c.audience_tags.length ? c.audience_tags.map((t) => `#${t}`).join(" ") : "todos que aceitaram receber"}</span>}
                        <span className="ml-auto">por {by(c)} · {timeAgo(c.finished_at ?? c.created_at)}</span>
                      </p>
                    </Card>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </div>
  );
}

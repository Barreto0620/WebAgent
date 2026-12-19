import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { maskPhone } from "@webagent/shared";
import { canManage, getSession } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { timeAgo } from "@/lib/utils";
import { CAMPAIGN_STATUS } from "../status";
import { CampaignControls, AutoRefresh, SyncButton } from "./controls";
import { EditSettings } from "./edit-settings";
import { loadQueue, loteSettings, pendingOf } from "../queue-data";
import { LoteChips } from "../queue-board";
import { authorName, loadHistory, loadPeople } from "@/lib/people";
import { ActivityHistory, AuthorLine } from "@/components/activity-history";

export const metadata: Metadata = { title: "Campanha" };

const dt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const dayFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

export default async function CampanhaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, active, role } = await getSession();
  if (!active) redirect("/sistemas");
  if (!canManage(role, "supervisor")) redirect("/dashboard");

  const { data: c } = await supabase.from("campaigns").select("*").eq("id", id).eq("system_id", active.id).maybeSingle();
  if (!c) notFound();

  const { data: recipients } = await supabase
    .from("campaign_recipients")
    .select("id, status, error, sent_at, step, replied_at, send_after, next_at, lead_name, stage, funnel, contacts!inner(name, push_name, phone, consent_status), messages(status)")
    .eq("campaign_id", c.id)
    .order("sent_at", { ascending: false, nullsFirst: false })
    .limit(300);

  const delivery = { delivered: 0, read: 0, failed: 0 };
  for (const r of recipients ?? []) {
    const ms = (r.messages as unknown as { status: string } | null)?.status;
    if (ms === "delivered") delivery.delivered++;
    if (ms === "read") {
      delivery.read++;
      delivery.delivered++;
    }
    if (ms === "failed") delivery.failed++;
  }
  // Funil do menu de opções (todas as escolhas dos leads desta campanha)
  const { data: funnelRows } = await supabase.from("campaign_recipients").select("stage, funnel").eq("campaign_id", c.id).not("stage", "is", null).limit(5000);
  const stageCount = { interessado: 0, quente: 0, sem_interesse: 0, robo: 0 };
  const choiceCount = new Map<string, number>();
  for (const r of funnelRows ?? []) {
    if (r.stage && r.stage in stageCount) stageCount[r.stage as keyof typeof stageCount]++;
    for (const f of r.funnel ?? []) choiceCount.set(f, (choiceCount.get(f) ?? 0) + 1);
  }
  const topChoices = [...choiceCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  // Quebra-robô: leads cujo WhatsApp respondeu sozinho e receberam o pedido para falar com o responsável
  const { count: botBreaks } = await supabase.from("campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", c.id).not("bot_break_at", "is", null);

  const [people, history] = await Promise.all([loadPeople(supabase, active.id, [c.created_by]), loadHistory(supabase, active.id, "campaign", c.id)]);

  const editable = ["draft", "scheduled", "running", "paused"].includes(c.status);
  const queue = editable ? await loadQueue(supabase, active.id, active.timezone) : null;
  const position = queue ? queue.lotes.findIndex((l) => l.id === c.id) : -1;
  const sentToday = queue?.lotes.find((l) => l.id === c.id)?.sentToday ?? 0;

  const st = CAMPAIGN_STATUS[c.status];
  const done = c.sent + c.failed + c.skipped;
  const pct = c.total ? Math.round((done / c.total) * 100) : 0;
  const live = c.status === "running" || c.status === "scheduled";

  const isLeads = c.kind === "leads";
  const stats = [
    { label: isLeads ? "Leads" : "Destinatários", value: c.total },
    { label: "Enviadas", value: c.sent },
    { label: "Entregues", value: delivery.delivered },
    { label: "Lidas", value: delivery.read },
    { label: "Falhas", value: c.failed + delivery.failed, warn: c.failed + delivery.failed > 0 },
    { label: "Puladas", value: c.skipped },
    ...(isLeads ? [{ label: "Responderam", value: c.replied }, { label: "Sem interesse", value: c.opted_out }] : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      {live && <AutoRefresh />}
      <Link href="/campanhas" className="inline-flex w-fit items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Campanhas
      </Link>
      <PageHeader
        eyebrow={active.name}
        title={c.name}
        description={
          c.status === "scheduled"
            ? `Na fila (${position + 1}º)${c.scheduled_at ? ` · marcado para ${dt.format(new Date(c.scheduled_at))}` : " · assim que possível"}`
            : c.status === "running"
              ? `Enviando${c.started_at ? ` · começou ${timeAgo(c.started_at)}` : ""}`
              : c.started_at
                ? `Iniciada ${timeAgo(c.started_at)}`
                : "Ainda não está na fila"
        }
        action={<CampaignControls id={c.id} status={c.status} />}
      />
      <AuthorLine name={authorName(people, c.created_by)} at={c.created_at} timeZone={active.timezone} className="-mt-3" />

      {c.status === "paused" && (
        <p className="rounded-lg border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-gold">
          Lote pausado e fora da fila. Ao retomar, ele volta para a fila e, se outro lote estiver enviando, espera ele terminar.
        </p>
      )}

      <Card className="p-5">
        <div className="mb-2 flex items-center justify-between text-sm">
          <Badge tone={st.tone}>{st.label}</Badge>
          <span className="font-semibold tabular">{pct}%</span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
        </div>
        <dl className="mt-5 grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-8">
          {stats.map((s) => (
            <div key={s.label}>
              <dt className="text-xs text-muted">{s.label}</dt>
              <dd className={`font-display text-xl font-extrabold tabular ${s.warn ? "text-danger" : ""}`}>{s.value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {isLeads && c.with_menu && (
        <Card>
          <CardHeader title="Funil do menu" description="O que os leads escolheram nas opções enviadas pelo robô." />
          <div className="grid gap-4 p-5 md:grid-cols-[1fr_1.2fr]">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-2">
              {[
                { label: "Responderam", value: c.replied, tone: "" },
                { label: "Interessados", value: stageCount.interessado, tone: "text-sky-500" },
                { label: "Quentes (atendente)", value: stageCount.quente, tone: "text-primary" },
                { label: "Sem interesse", value: stageCount.sem_interesse, tone: "text-danger" },
                { label: "Caíram no robô", value: botBreaks ?? 0, tone: "text-gold" },
                { label: "Ainda no robô", value: stageCount.robo, tone: "text-muted" },
              ].map((k) => (
                <div key={k.label} className="rounded-xl bg-surface-2 p-3">
                  <dt className="text-xs text-muted">{k.label}</dt>
                  <dd className={`font-display text-2xl font-extrabold tabular ${k.tone}`}>{k.value}</dd>
                </div>
              ))}
            </dl>
            <div>
              <p className="mb-2 text-xs font-semibold text-muted">Opções mais escolhidas</p>
              {topChoices.length === 0 ? (
                <p className="text-sm text-muted">Ainda ninguém escolheu uma opção.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {topChoices.map(([label, n]) => {
                    const pct = Math.round((n / Math.max(1, topChoices[0]![1])) * 100);
                    return (
                      <li key={label} className="text-[13px]">
                        <div className="mb-1 flex justify-between gap-2"><span className="truncate">{label}</span><b className="tabular">{n}</b></div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </Card>
      )}

      {editable && queue && (
        <Card id="ajustes" className="scroll-mt-20">
          <CardHeader
            title="Ajustes de envio"
            description={c.status === "running" ? "Mudanças valem a partir do próximo envio." : "Data, horário, velocidade e proteções deste lote."}
          />
          <EditSettings campaign={c} timezone={active.timezone} queue={queue} pending={pendingOf(c)} sentToday={sentToday} />
        </Card>
      )}

      <div className="grid items-start gap-4 *:min-w-0 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader
            title={isLeads ? "Planilha" : "Mensagem"}
            action={isLeads && c.source_url && !["canceled"].includes(c.status) ? <SyncButton id={c.id} /> : undefined}
          />
          <div className="space-y-3 p-5 text-sm">
            {isLeads ? (
              <div className="space-y-1 rounded-xl bg-surface-2 p-3">
                <p className="font-semibold">{c.source_name ?? "Planilha"}</p>
                {c.source_url && <p className="truncate text-xs text-muted" title={c.source_url}>{c.source_url}</p>}
                <p className="text-xs text-muted">Mensagem de cada linha{c.followups_enabled ? " · acompanhamento automático ativo" : ""}{c.respect_day ? " · respeita a coluna de dia" : ""}</p>
              </div>
            ) : (
              <p className="rounded-xl bg-surface-2 p-3 whitespace-pre-wrap">{c.message}</p>
            )}
            {!isLeads && <p className="text-xs text-muted">Público: {c.audience_tags.length ? c.audience_tags.map((t) => `#${t}`).join(", ") : "todos que aceitaram receber"}</p>}
            <LoteChips s={loteSettings(c)} typing={c.typing} />
          </div>
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Destinatários" description={recipients && recipients.length >= 300 ? "Mostrando 300" : undefined} />
          <ul className="max-h-[480px] divide-y divide-line overflow-y-auto text-sm">
            {(recipients ?? []).length === 0 && <li className="px-5 py-8 text-center text-muted">A lista é montada quando a campanha é iniciada.</li>}
            {(recipients ?? []).map((r) => {
              const ct = r.contacts as unknown as { name: string | null; push_name: string | null; phone: string; consent_status: string };
              const ms = (r.messages as unknown as { status: string } | null)?.status;
              let label = r.status === "pending" ? "Na fila" : r.status === "skipped" ? "Pulado" : r.status === "failed" ? "Falhou" : ms === "read" ? "Lida" : ms === "delivered" ? "Entregue" : ms === "failed" ? "Falhou" : "Enviada";
              if (r.replied_at) label = ct.consent_status === "opt_out" ? "Sem interesse" : "Respondeu";
              if (r.stage === "quente") label = "Lead quente";
              else if (r.stage === "interessado" && ct.consent_status !== "opt_out") label = "Interessado";
              else if (r.stage === "robo" && !r.replied_at) label = "Robô do lead";
              const tone = label === "Falhou" || label === "Sem interesse" ? "danger" : label === "Lead quente" || label === "Interessado" || label === "Respondeu" || label === "Lida" || label === "Entregue" ? "success" : label === "Na fila" ? "neutral" : label === "Pulado" ? "warning" : "info";
              const stepLabel = isLeads && r.step > 1 ? `+${r.step - 1} acomp.` : null;
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-3 px-5 py-2.5">
                  <span className="min-w-0 flex-1 truncate font-medium">{r.lead_name ?? ct.name ?? ct.push_name ?? "Sem nome"}</span>
                  <span className="text-xs text-muted tabular">{maskPhone(ct.phone)}</span>
                  {r.status === "pending" && r.send_after && <span className="text-xs text-muted">dia {dayFmt.format(new Date(r.send_after))}</span>}
                  {stepLabel && <span className="text-xs text-muted">{stepLabel}</span>}
                  {r.next_at && !r.replied_at && <span className="text-xs text-muted">próximo {dayFmt.format(new Date(r.next_at))}</span>}
                  <Badge tone={tone}>{label}</Badge>
                  {r.error && r.status !== "sent" && <span className="w-full truncate text-xs text-danger">{r.error}</span>}
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <ActivityHistory entries={history} timeZone={active.timezone} emptyText="Nenhuma ação registrada neste lote ainda." />
    </div>
  );
}

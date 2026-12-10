import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Clock, MessageCircle, MessagesSquare, Timer, CheckCheck, Coffee } from "lucide-react";
import { hourInZone, maskPhone, startOfDayInZone } from "@webagent/shared";
import { canManage, getSession } from "@/lib/session";
import { readHiddenGuides } from "@/lib/guide";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader } from "@/components/ui/page-header";
import { formatDuration, initials, timeAgo } from "@/lib/utils";
import { HourlyChart } from "./hourly-chart";
import { Onboarding, type GuideStep } from "./onboarding";
import { NewAction } from "./new-action";

export const metadata: Metadata = { title: "Início" };

/** Texto padrão da migration (system_settings.welcome_message): igual a ele = ainda não personalizada. */
const DEFAULT_WELCOME = "Olá, {{primeiro_nome}}! Aqui é o suporte {{sistema}}. Seu protocolo é {{protocolo}}. Em instantes um atendente vai falar com você.";
const postFmt = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const POST_LABEL: Record<string, { label: string; tone: "neutral" | "info" }> = { draft: { label: "Rascunho", tone: "neutral" }, scheduled: { label: "Agendada", tone: "info" } };

function median(values: number[]) {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ guia?: string }> }) {
  const { supabase, active, profile, role } = await getSession();
  if (!active) {
    return (
      <EmptyState title="Nenhum sistema liberado para você" icon={<MessagesSquare className="size-6" />}>
        Peça a um administrador para incluir você em um sistema (Bookweb, Promoforia…).
      </EmptyState>
    );
  }

  const now = new Date();
  const since = startOfDayInZone(now, active.timezone);
  const yesterday = new Date(new Date(since).getTime() - 86_400_000).toISOString();

  const [convsToday, convsYesterday, queue, resolvedToday, msgsToday, channels] = await Promise.all([
    supabase.from("conversations").select("id, created_at, first_response_at, opened_outside_hours").eq("system_id", active.id).neq("origin", "campaign").is("discarded_at", null).gte("created_at", since),
    supabase.from("conversations").select("id", { count: "exact", head: true }).eq("system_id", active.id).neq("origin", "campaign").is("discarded_at", null).gte("created_at", yesterday).lt("created_at", since),
    supabase
      .from("conversations")
      .select("id, protocol, last_message_at, last_message_preview, created_at, contacts!inner(name, push_name, phone)")
      .eq("system_id", active.id)
      .eq("status", "queued")
      .order("created_at", { ascending: true })
      .limit(6),
    supabase.from("conversations").select("id", { count: "exact", head: true }).eq("system_id", active.id).eq("status", "resolved").is("discarded_at", null).gte("resolved_at", since),
    supabase.from("messages").select("direction, created_at").eq("system_id", active.id).eq("is_internal", false).gte("created_at", since).limit(5000),
    supabase.from("channels").select("id, status").eq("system_id", active.id),
  ]);

  const manage = canManage(role, "supervisor");
  const isAdmin = canManage(role, "admin");
  const [settings, replies, members, postsCount, convCount, upcoming, hiddenGuides, forced] = await Promise.all([
    manage ? supabase.from("system_settings").select("welcome_message").eq("system_id", active.id).maybeSingle() : null,
    manage ? supabase.from("quick_replies").select("id", { count: "exact", head: true }).eq("system_id", active.id) : null,
    manage ? supabase.from("system_members").select("user_id", { count: "exact", head: true }).eq("system_id", active.id) : null,
    manage ? supabase.from("posts").select("id", { count: "exact", head: true }).eq("system_id", active.id) : null,
    manage ? supabase.from("conversations").select("id", { count: "exact", head: true }).eq("system_id", active.id) : null,
    supabase.from("posts").select("id, caption, status, scheduled_at").eq("system_id", active.id).in("status", ["draft", "scheduled"]).gte("scheduled_at", now.toISOString()).order("scheduled_at").limit(5),
    readHiddenGuides(),
    searchParams.then((sp) => sp.guia === "1"),
  ]);

  const today = convsToday.data ?? [];
  const firstResp = today
    .filter((c) => c.first_response_at)
    .map((c) => (new Date(c.first_response_at!).getTime() - new Date(c.created_at).getTime()) / 1000);
  const med = median(firstResp);
  const outside = today.filter((c) => c.opened_outside_hours).length;
  const y = convsYesterday.count ?? 0;
  const delta = y > 0 ? Math.round(((today.length - y) / y) * 100) : null;

  const buckets = Array.from({ length: 24 }, (_, h) => ({ hour: h, in: 0, out: 0 }));
  for (const m of msgsToday.data ?? []) {
    const h = hourInZone(new Date(m.created_at), active.timezone);
    buckets[h]![m.direction === "in" ? "in" : "out"]++;
  }

  const queueRows = queue.data ?? [];
  const connected = (channels.data ?? []).some((c) => c.status === "connected");

  const steps: GuideStep[] = manage
    ? [
        {
          key: "whatsapp",
          title: "Conectar o WhatsApp",
          hint: "Leva 1 minuto: escaneie o QR Code com o celular do número de atendimento.",
          doneHint: "Número conectado e recebendo mensagens.",
          done: connected,
          href: "/canais",
          cta: "Conectar",
          lockedReason: isAdmin ? undefined : "Só um administrador conecta números. Peça em Canais.",
        },
        {
          key: "welcome",
          title: "Personalizar a mensagem de boas-vindas",
          hint: "O cliente recebe na hora, com o protocolo, mesmo fora do horário.",
          doneHint: "Boas-vindas personalizada.",
          done: Boolean(settings?.data && settings.data.welcome_message !== DEFAULT_WELCOME),
          href: "/automacoes",
          cta: "Personalizar",
        },
        {
          key: "replies",
          title: "Criar respostas rápidas",
          hint: "Textos prontos que a equipe insere no chat digitando “/”.",
          doneHint: `${replies?.count ?? 0} resposta(s) pronta(s).`,
          done: (replies?.count ?? 0) > 0,
          href: "/respostas-rapidas",
          cta: "Criar",
        },
        {
          key: "team",
          title: "Convidar a equipe",
          hint: "Cada atendente com o próprio login e permissão.",
          doneHint: `${members?.count ?? 0} pessoas com acesso.`,
          done: (members?.count ?? 0) > 1,
          href: "/equipe",
          cta: "Convidar",
          lockedReason: isAdmin ? undefined : "Só um administrador convida pessoas.",
        },
        {
          key: "post",
          title: "Planejar a primeira publicação",
          hint: "Monte foto, vídeo e legenda no calendário, mesmo sem rede conectada.",
          doneHint: "Calendário de conteúdo em uso.",
          done: (postsCount?.count ?? 0) > 0,
          href: "/publicacoes/nova",
          cta: "Planejar",
        },
        {
          key: "first",
          title: "Atender a primeira conversa",
          hint: "Peça para alguém mandar uma mensagem ao número e responda pela fila.",
          doneHint: "O atendimento já está rodando.",
          done: (convCount?.count ?? 0) > 0,
          href: "/atendimento",
          cta: "Abrir conversas",
        },
      ]
    : [];
  const guideComplete = steps.length > 0 && steps.every((s) => s.done);
  const showGuide = steps.length > 0 && (forced || (!hiddenGuides.includes(active.id) && !guideComplete));
  const upcomingPosts = upcoming.data ?? [];
  const firstName = (profile?.full_name ?? "").split(" ")[0];

  const kpis = [
    { label: "Conversas hoje", value: String(today.length), hint: delta === null ? "sem dados de ontem" : `${delta >= 0 ? "+" : ""}${delta}% vs ontem`, icon: MessageCircle },
    { label: "Na fila agora", value: String(queueRows.length), hint: queueRows.length ? "aguardando atendente" : "fila vazia", icon: Clock, warn: queueRows.length > 0 },
    { label: "1ª resposta (mediana)", value: formatDuration(med), hint: `${firstResp.length} conversa(s) respondida(s)`, icon: Timer },
    { label: "Resolvidas hoje", value: String(resolvedToday.count ?? 0), hint: `${outside} chegaram fora do horário`, icon: CheckCheck },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={active.name}
        title={firstName ? `${greeting(now, active.timezone)}, ${firstName}` : greeting(now, active.timezone)}
        description="Veja o que precisa da sua atenção hoje."
        action={<NewAction role={role} />}
      />

      {showGuide && <Onboarding systemId={active.id} systemName={active.name} steps={steps} forced={forced} />}

      {!manage && (channels.data ?? []).length > 0 && !connected && (
        <p className="rounded-lg border border-gold/40 bg-gold/10 px-4 py-3 text-sm text-gold">
          O WhatsApp deste sistema está desconectado: novas mensagens não chegam. Avise um administrador.
        </p>
      )}

      <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <Card key={k.label} className="flex flex-col gap-1 p-4">
              <div className="flex items-center justify-between text-muted">
                <span className="text-[12.5px]">{k.label}</span>
                <Icon className="size-4" aria-hidden />
              </div>
              <span className="font-display text-[26px] font-extrabold tabular">{k.value}</span>
              <span className={k.warn ? "text-xs text-gold" : "text-xs text-muted"}>{k.hint}</span>
            </Card>
          );
        })}
      </section>

      <section className="grid gap-4 *:min-w-0 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader
            title="Aguardando atendente"
            description={queueRows.length ? "Os mais antigos primeiro" : undefined}
            action={
              <Link href="/atendimento" className="inline-flex h-8 items-center rounded-lg border border-line px-3 text-[13px] font-semibold hover:bg-surface-2">
                Abrir conversas
              </Link>
            }
          />
          {queueRows.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <span className="grid size-11 place-items-center rounded-full bg-surface-2 text-primary">
                <Coffee className="size-5" aria-hidden />
              </span>
              <p className="font-semibold">Ninguém esperando</p>
              <p className="max-w-xs text-sm text-muted">Quando um cliente mandar mensagem e ninguém tiver assumido, ele aparece aqui.</p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {queueRows.map((c) => {
                const contact = c.contacts as unknown as { name: string | null; push_name: string | null; phone: string };
                const name = contact.name || contact.push_name || maskPhone(contact.phone);
                const waitMin = (Date.now() - new Date(c.created_at).getTime()) / 60000;
                return (
                  <li key={c.id}>
                    <Link href={`/atendimento?c=${c.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 text-xs font-bold text-primary">{initials(name)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{name}</span>
                        <span className="block truncate text-xs text-muted">{c.last_message_preview ?? c.protocol}</span>
                      </span>
                      <Badge tone={waitMin > 10 ? "danger" : waitMin > 3 ? "warning" : "success"}>{timeAgo(c.created_at)}</Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="min-w-0">
          <CardHeader
            title="Próximas publicações"
            description={upcomingPosts.length ? "Rascunhos e agendadas a partir de agora" : undefined}
            action={
              <Link href="/publicacoes" className="inline-flex h-8 items-center rounded-lg border border-line px-3 text-[13px] font-semibold hover:bg-surface-2">
                Abrir calendário
              </Link>
            }
          />
          {upcomingPosts.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <span className="grid size-11 place-items-center rounded-full bg-surface-2 text-primary">
                <CalendarDays className="size-5" aria-hidden />
              </span>
              <p className="font-semibold">Nada planejado</p>
              <p className="max-w-xs text-sm text-muted">Monte fotos, vídeos e legendas no calendário e baixe ou publique quando quiser.</p>
              {manage && (
                <Link href="/publicacoes/nova" className="mt-1 text-sm font-semibold text-primary hover:underline">
                  Planejar publicação
                </Link>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {upcomingPosts.map((p) => (
                <li key={p.id}>
                  <Link href={`/publicacoes/${p.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-primary">
                      <CalendarDays className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{p.caption || "Sem legenda"}</span>
                      <span className="block text-xs text-muted first-letter:uppercase">{postFmt.format(new Date(p.scheduled_at!))}</span>
                    </span>
                    <Badge tone={POST_LABEL[p.status]?.tone ?? "neutral"}>{POST_LABEL[p.status]?.label ?? p.status}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      <Card className="min-w-0">
        <CardHeader title="Mensagens por hora" description="Recebidas e enviadas hoje" />
        <div className="p-4">
          <HourlyChart data={buckets} currentHour={hourInZone(now, active.timezone)} />
        </div>
      </Card>
    </div>
  );
}

/** Saudação pelo horário do sistema. */
function greeting(now: Date, timeZone: string) {
  const h = hourInZone(now, timeZone);
  return h < 5 ? "Boa noite" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

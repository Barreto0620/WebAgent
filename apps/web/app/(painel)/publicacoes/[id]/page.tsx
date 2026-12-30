import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { z } from "zod";
import { buildCaption, zonedParts, type PostMedia } from "@webagent/shared";
import { canManage, getSession } from "@/lib/session";
import { loadSlotChoices } from "@/lib/posting-slots";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Composer } from "../composer";
import { ContentDownloads } from "../content-downloads";
import { downloadBaseName, isoToLocalInput, postView } from "../shared";
import { StageCard } from "../stage-control";
import { PostActions, PostAutoRefresh, PostMediaGrid } from "./post-actions";
import { authorName, loadHistory, loadPeople } from "@/lib/people";
import { ActivityHistory, AuthorLine, formatStamp } from "@/components/activity-history";

export const metadata: Metadata = { title: "Publicação" };

const LABEL = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok" } as const;

export default async function PublicacaoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase, active, systems, roleIn } = await getSession();
  if (!active) redirect("/sistemas");
  const { data: post } = await supabase.from("posts").select("*").eq("id", id).maybeSingle();
  // O calendário mostra vários sistemas: tudo aqui segue o sistema da publicação, não o ativo
  const system = post && systems.find((s) => s.id === post.system_id);
  if (!post || !system) notFound();
  const manage = canManage(roleIn(system.id), "supervisor");

  const [{ data: targets }, { data: accounts }, people, history] = await Promise.all([
    supabase.from("post_targets").select("id, status, error, permalink, published_at, account_id, social_accounts!inner(name, provider)").eq("post_id", post.id),
    supabase.from("social_accounts").select("id, provider, name, avatar_url, status").eq("system_id", system.id).order("provider"),
    loadPeople(supabase, system.id, [post.created_by, post.programmed_by, post.completed_by]),
    loadHistory(supabase, system.id, "post", post.id),
  ]);
  const author = <AuthorLine name={authorName(people, post.created_by)} at={post.created_at} timeZone={system.timezone} className="-mt-3" />;
  const historyCard = <ActivityHistory entries={history} timeZone={system.timezone} emptyText="Nenhuma ação registrada ainda. As próximas edições, agendamentos e mudanças de dia aparecem aqui." />;

  const st = postView(post);
  const stamp = (by: string | null, at: string | null) => (at ? { name: authorName(people, by), at: formatStamp(at, system.timezone) } : null);
  const stageCard = (
    <StageCard
      id={post.id}
      stage={st.stage}
      manual={st.manual}
      manage={manage}
      programmed={stamp(post.programmed_by, post.programmed_at)}
      completed={stamp(post.completed_by, post.completed_at)}
    />
  );
  const dt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: system.timezone });
  const media = (post.media as unknown as PostMedia[]) ?? [];
  const plannedAt = isoToLocalInput(post.scheduled_at ?? post.published_at, system.timezone);
  const back = plannedAt ? `/publicacoes?m=${plannedAt.slice(0, 7)}` : "/publicacoes";
  const today = zonedParts(new Date(), system.timezone).isoDate;
  const moveInfo = manage ? { caption: post.caption, day: plannedAt.slice(0, 10) || today, today, time: plannedAt.slice(11, 16) || "09:00" } : undefined;

  if (post.status === "draft" && manage) {
    return (
      <div className="flex flex-col gap-6">
        <Link href={back} className="inline-flex w-fit items-center gap-1.5 text-sm text-muted hover:text-fg">
          <ArrowLeft className="size-4" /> Publicações
        </Link>
        <PageHeader
          eyebrow={system.name}
          title="Editar rascunho"
          description={post.scheduled_at ? `No calendário em ${dt.format(new Date(post.scheduled_at))}` : "Sem data: aparece só em “Rascunhos e pendências”."}
          action={<PostActions id={post.id} status={post.status} move={moveInfo} />}
        />
        {author}
        {stageCard}
        <Composer
          slotChoices={await loadSlotChoices(supabase, system, { day: plannedAt.slice(0, 10) || null, excludeId: post.id })}
          systemId={system.id}
          postId={post.id}
          timezone={system.timezone}
          initial={{ caption: post.caption, hashtags: post.hashtags, media, accountIds: (targets ?? []).map((t) => t.account_id), plannedAt }}
          accounts={accounts ?? []}
        />
        {historyCard}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {post.status === "publishing" && <PostAutoRefresh />}
      <Link href={back} className="inline-flex w-fit items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Publicações
      </Link>
      <PageHeader
        eyebrow={system.name}
        title="Publicação"
        description={post.scheduled_at ? `${post.status === "scheduled" ? "Agendada para" : "Programada para"} ${dt.format(new Date(post.scheduled_at))}` : undefined}
        action={
          manage ? (
            <PostActions
              id={post.id}
              status={post.status}
              move={moveInfo}
            />
          ) : undefined
        }
      />
      {author}
      {stageCard}
      <div className="grid items-start gap-4 *:min-w-0 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader
            title="Conteúdo"
            action={
              <span className="flex flex-wrap items-center gap-2">
                <ContentDownloads media={media} caption={buildCaption(post.caption, post.hashtags)} base={downloadBaseName(plannedAt, post.caption)} compact />
                <Badge tone={st.tone}>{st.label}</Badge>
              </span>
            }
          />
          <div className="flex flex-col gap-4 p-5">
            <PostMediaGrid media={media} />
            <p className="text-sm whitespace-pre-wrap">{buildCaption(post.caption, post.hashtags) || <span className="text-muted">Sem legenda</span>}</p>
          </div>
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Por rede" />
          <ul className="divide-y divide-line">
            {(targets ?? []).length === 0 && <li className="px-5 py-6 text-center text-sm text-muted">Nenhuma rede vinculada.</li>}
            {(targets ?? []).map((t) => {
              const acc = t.social_accounts as unknown as { name: string; provider: keyof typeof LABEL };
              const tone = t.status === "published" ? "success" : t.status === "failed" ? "danger" : t.status === "publishing" ? "warning" : "neutral";
              const label = { published: "Publicado", failed: "Falhou", publishing: "Publicando", pending: "Aguardando" }[t.status];
              return (
                <li key={t.id} className="flex flex-col gap-1 px-5 py-3">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                      {acc.name} <span className="font-normal text-muted">· {LABEL[acc.provider]}</span>
                    </span>
                    <Badge tone={tone}>{label}</Badge>
                  </div>
                  {t.permalink && (
                    <a href={t.permalink} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary hover:underline">
                      Ver publicação <ExternalLink className="size-3" />
                    </a>
                  )}
                  {t.error && <p className="text-xs text-danger">{t.error}</p>}
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
      {historyCard}
    </div>
  );
}

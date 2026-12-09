import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { ArrowLeft } from "lucide-react";
import { canManage, getSession } from "@/lib/session";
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

export default async function NovaPublicacaoPage({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  const { supabase, active, role } = await getSession();
  if (!active) redirect("/sistemas");
  if (!canManage(role, "supervisor")) redirect("/publicacoes");
  const day = parseDay((await searchParams).data);
  const { data: accounts } = await supabase.from("social_accounts").select("id, provider, name, avatar_url, status").eq("system_id", active.id).order("provider");
  return (
    <div className="flex flex-col gap-6">
      <Link href={day ? `/publicacoes?m=${day.slice(0, 7)}` : "/publicacoes"} className="inline-flex w-fit items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Publicações
      </Link>
      <PageHeader
        eyebrow={active.name}
        title="Nova publicação"
        description={day ? `Para ${longDate.format(new Date(`${day}T12:00:00Z`))}` : "Monte o conteúdo, escolha a data e salve no calendário. Publicar nas redes é opcional."}
      />
      <Composer
        systemId={active.id}
        postId={randomUUID()}
        timezone={active.timezone}
        initial={{ caption: "", hashtags: [], media: [], accountIds: [], plannedAt: day ? `${day}T09:00` : "" }}
        accounts={accounts ?? []}
      />
    </div>
  );
}

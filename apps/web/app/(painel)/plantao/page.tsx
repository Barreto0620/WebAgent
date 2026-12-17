import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { canManage, getSession } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { HowItWorks } from "@/components/how-it-works";
import { OnCallManager, type Analyst } from "./oncall-manager";

export const metadata: Metadata = { title: "Plantão" };

/** Mesma regra do banco (oncall_next): o primeiro ativo depois do último avisado; senão, o primeiro ativo. */
function nextInTurn(list: Analyst[], lastId: string | null): string | null {
  const actives = list.filter((a) => a.active);
  if (!actives.length) return null;
  const last = list.find((a) => a.id === lastId);
  if (!last) return actives[0]!.id;
  const after = actives.find((a) => a.position > last.position || (a.position === last.position && a.createdAt > last.createdAt));
  return (after ?? actives[0]!).id;
}

export default async function PlantaoPage() {
  const { supabase, active, role } = await getSession();
  if (!active) redirect("/sistemas");
  if (!canManage(role, "supervisor")) redirect("/dashboard");

  const [{ data: analysts }, { data: settings }, { data: members }, { data: profiles }, { data: alerts }, { data: channels }] = await Promise.all([
    supabase.from("oncall_analysts").select("id, name, phone, user_id, active, position, created_at").eq("system_id", active.id).order("position").order("created_at"),
    supabase.from("system_settings").select("oncall_enabled, oncall_last_id").eq("system_id", active.id).single(),
    supabase.from("system_members").select("user_id").eq("system_id", active.id),
    supabase.from("profiles").select("id, full_name"),
    supabase
      .from("oncall_alerts")
      .select("id, analyst_name, reason, status, error, created_at, conversation_id")
      .eq("system_id", active.id)
      .order("created_at", { ascending: false })
      .limit(15),
    supabase.from("channels").select("status").eq("system_id", active.id),
  ]);

  const list: Analyst[] = (analysts ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    phone: a.phone,
    userId: a.user_id,
    active: a.active,
    position: a.position,
    createdAt: a.created_at,
  }));
  const team = (members ?? []).map((m) => ({ id: m.user_id, name: profiles?.find((p) => p.id === m.user_id)?.full_name || "Usuário" }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={active.name}
        title="Plantão"
        description="Quando o robô não entende o lead ou ele pede um especialista, o analista da vez recebe um aviso no WhatsApp com o nome do estabelecimento, o telefone e o link da conversa. Os avisos seguem em rodízio: um analista por vez, na ordem da lista. Analista com conta no painel também recebe a notificação no celular (ative em Configurações → Notificações no celular)."
      />
      <HowItWorks area="/plantao" />
      <OnCallManager
        analysts={list}
        enabled={settings?.oncall_enabled ?? true}
        nextId={nextInTurn(list, settings?.oncall_last_id ?? null)}
        team={team}
        alerts={alerts ?? []}
        whatsappConnected={(channels ?? []).some((c) => c.status === "connected")}
        timezone={active.timezone}
        systemName={active.name}
      />
    </div>
  );
}

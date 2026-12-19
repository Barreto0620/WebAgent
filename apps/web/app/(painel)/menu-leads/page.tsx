import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { botBreakerConfig, type LeadMenuConfig } from "@webagent/shared";
import { canManage, getSession } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { HowItWorks } from "@/components/how-it-works";
import { MenuEditor } from "./menu-editor";
import { BotBreakerCard } from "./bot-breaker-card";

export const metadata: Metadata = { title: "Menu de leads" };

export default async function MenuLeadsPage() {
  const { supabase, active, role } = await getSession();
  if (!active) redirect("/sistemas");
  if (!canManage(role, "supervisor")) redirect("/dashboard");
  const { data } = await supabase.from("system_settings").select("lead_menu, bot_breaker").eq("system_id", active.id).single();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={active.name}
        title="Menu de leads"
        description="O robô que conversa com os leads das campanhas. O lead responde com o número da opção e a conversa avança sozinha até passar para um atendente."
      />
      <HowItWorks area="/menu-leads" />
      <MenuEditor initial={data!.lead_menu as unknown as LeadMenuConfig} systemName={active.name} />
      <BotBreakerCard initial={botBreakerConfig(data!.bot_breaker)} systemName={active.name} />
    </div>
  );
}

import type { Metadata } from "next";
import { getSession } from "@/lib/session";
import { PageHeader } from "@/components/ui/page-header";
import { HowItWorks } from "@/components/how-it-works";
import { PushSettings } from "@/components/pwa/push-settings";
import { ProfileForm, PasswordForm } from "./forms";

export const metadata: Metadata = { title: "Configurações" };

export default async function ConfiguracoesPage() {
  const { user, profile } = await getSession();
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <PageHeader title="Configurações" description="Seus dados de acesso, notificações e o app no celular." />
      <HowItWorks area="/configuracoes" />
      <section id="notificacoes" className="scroll-mt-20">
        <PushSettings />
      </section>
      <ProfileForm name={profile?.full_name ?? ""} email={user.email ?? ""} />
      <PasswordForm />
    </div>
  );
}

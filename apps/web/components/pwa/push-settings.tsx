"use client";
import { useCallback, useEffect, useState, useTransition } from "react";
import { BellOff, BellRing, CheckCircle2, Download, Laptop, Send, Smartphone, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { getBrowserClient } from "@/lib/supabase/client";
import { cn, timeAgo } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { removePushDevice, sendTestPush, setPushScope, type PushScope } from "@/app/actions/push";
import { InstallSteps } from "./install-steps";
import { usePwa } from "./pwa-provider";

interface Device {
  id: string;
  endpoint: string;
  device: string;
  scope: string;
  created_at: string;
  last_success_at: string | null;
}

const SCOPES: { id: PushScope; title: string; text: string }[] = [
  { id: "all", title: "Minhas conversas + Fila", text: "Também avisa quando chega cliente sem atendente." },
  { id: "mine", title: "Só as minhas", text: "Conversas comigo, transferências e plantão." },
];

/** Configurações → Notificações no celular: ativar, escolher o que avisa, testar e ver aparelhos. */
export function PushSettings() {
  const { push, platform, standalone, canInstall, install, enablePush, disablePush, endpoint, busy } = usePwa();
  const supabase = getBrowserClient();
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [testing, startTest] = useTransition();
  const [saving, startSave] = useTransition();

  const load = useCallback(async () => {
    const { data } = await supabase.from("push_subscriptions").select("id, endpoint, device, scope, created_at, last_success_at").order("created_at", { ascending: false });
    setDevices((data ?? []) as Device[]);
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load, push]);

  const current = devices?.find((d) => d.endpoint === endpoint) ?? null;
  const scope = (current?.scope as PushScope | undefined) ?? "all";
  const on = push === "on";

  return (
    <Card>
      <CardHeader
        title="Notificações no celular"
        description="Avisos como no WhatsApp quando um cliente escrever, mesmo com o WebAgent fechado."
        action={
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
              on ? "bg-primary/15 text-primary" : "bg-surface-2 text-muted",
            )}
          >
            {on ? <CheckCircle2 className="size-3.5" aria-hidden /> : <BellOff className="size-3.5" aria-hidden />}
            {on ? "Ativas neste aparelho" : "Desligadas neste aparelho"}
          </span>
        }
      />

      <div className="flex flex-col gap-5 px-5 py-4">
        {/* Estado deste aparelho */}
        {push === "needs-install" && (
          <Notice tone="info" title="No iPhone, instale o app primeiro">
            <p className="mb-3">A Apple só libera notificações para sites adicionados à Tela de Início (iOS 16.4 ou mais novo).</p>
            <InstallSteps platform="ios" />
          </Notice>
        )}
        {push === "unsupported" && (
          <Notice tone="warn" title="Este navegador não recebe notificações">
            Use o Chrome, Edge, Firefox ou Samsung Internet atualizados. No iPhone, use o Safari e instale o app na Tela de Início.
          </Notice>
        )}
        {push === "server-off" && (
          <Notice tone="warn" title="Ainda não configurado no servidor">
            Um administrador precisa definir as chaves VAPID (VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY) no servidor. Veja o guia de deploy.
          </Notice>
        )}
        {push === "denied" && (
          <Notice tone="warn" title="Notificações bloqueadas neste navegador">
            {platform === "ios"
              ? "Abra Ajustes → Notificações → WebAgent e ative “Permitir Notificações”. Depois volte aqui."
              : "Toque no cadeado ao lado do endereço do site → Permissões → Notificações → Permitir. Depois recarregue a página."}
          </Notice>
        )}

        {(push === "on" || push === "off") && (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-surface-2/50 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className={cn("grid size-10 shrink-0 place-items-center rounded-full", on ? "bg-primary/15 text-primary" : "bg-surface-3 text-muted")}>
                {on ? <BellRing className="size-5" aria-hidden /> : <BellOff className="size-5" aria-hidden />}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold">Receber avisos neste aparelho</p>
                <p className="text-xs text-muted">{on ? "Você será avisado aqui, mesmo com a tela bloqueada." : "Toque para permitir as notificações."}</p>
              </div>
            </div>
            <Switch
              id="push-this-device"
              label="Receber avisos neste aparelho"
              checked={on}
              disabled={busy}
              onChange={async (v) => {
                if (v) {
                  if (await enablePush(scope)) toast.success("Notificações ativadas neste aparelho.");
                } else {
                  await disablePush();
                  toast.success("Notificações desligadas neste aparelho.");
                }
              }}
            />
          </div>
        )}

        {on && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold">O que avisar</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {SCOPES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={scope === s.id}
                  disabled={saving || !endpoint}
                  onClick={() =>
                    endpoint &&
                    startSave(async () => {
                      const r = await setPushScope(endpoint, s.id);
                      if (!r.ok) toast.error(r.error);
                      else await load();
                    })
                  }
                  className={cn(
                    "flex flex-col items-start gap-0.5 rounded-xl border p-3 text-left transition-colors",
                    scope === s.id ? "border-primary bg-primary/8 shadow-[inset_0_0_0_1px_var(--primary)]" : "border-line hover:bg-surface-2",
                  )}
                >
                  <span className="text-sm font-semibold">{s.title}</span>
                  <span className="text-xs text-muted">{s.text}</span>
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">Analistas ativos no Plantão sempre recebem os leads da Fila, independentemente desta escolha.</p>
          </fieldset>
        )}

        {on && (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              loading={testing}
              onClick={() =>
                startTest(async () => {
                  const r = await sendTestPush();
                  if (!r.ok) toast.error(r.error);
                  else toast.success(r.sent > 1 ? `Teste enviado para ${r.sent} aparelhos.` : "Teste enviado. Confira a notificação.");
                })
              }
            >
              {!testing && <Send className="size-4" />} Enviar notificação de teste
            </Button>
            <span className="text-xs text-muted">Bloqueie a tela do celular para ver como chega.</span>
          </div>
        )}

        {/* Instalar como app */}
        {!standalone && push !== "needs-install" && (
          <div className="flex flex-col gap-3 rounded-xl border border-dashed border-line p-4">
            <div className="flex items-start gap-3">
              <Download className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">Instale o WebAgent como aplicativo</p>
                <p className="text-xs text-muted">Abre em tela cheia pelo ícone, sem barra do navegador, e mostra o número de mensagens no ícone.</p>
              </div>
              {canInstall && (
                <Button size="sm" onClick={() => void install()}>
                  Instalar
                </Button>
              )}
            </div>
            {!canInstall && <InstallSteps platform={platform} />}
          </div>
        )}

        {/* Aparelhos da pessoa */}
        <div>
          <p className="mb-2 text-sm font-semibold">Seus aparelhos com avisos</p>
          {devices === null ? (
            <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
          ) : devices.length === 0 ? (
            <p className="rounded-xl bg-surface-2/60 px-4 py-3 text-[13px] text-muted">Nenhum aparelho ainda. Ative acima em cada celular ou computador que você usa.</p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
              {devices.map((d) => {
                const mobile = /iPhone|iPad|Android|Celular/i.test(d.device);
                const Icon = mobile ? Smartphone : Laptop;
                const isThis = d.endpoint === endpoint;
                return (
                  <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                    <Icon className="size-5 shrink-0 text-muted" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {d.device}
                        {isThis && <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-[10.5px] font-semibold text-primary">este aparelho</span>}
                      </p>
                      <p className="text-xs text-muted">
                        {d.scope === "mine" ? "Só as minhas" : "Minhas + Fila"} · {d.last_success_at ? `último aviso ${timeAgo(d.last_success_at)}` : `ativado ${timeAgo(d.created_at)}`}
                      </p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-muted hover:text-danger"
                      aria-label={`Remover ${d.device}`}
                      onClick={async () => {
                        if (isThis) await disablePush();
                        else {
                          const r = await removePushDevice(d.id);
                          if (!r.ok) return toast.error(r.error);
                        }
                        toast.success("Aparelho removido.");
                        void load();
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}

function Notice({ tone, title, children }: { tone: "info" | "warn"; title: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex gap-3 rounded-xl border p-4 text-[13px]", tone === "warn" ? "border-gold/40 bg-gold/8" : "border-primary/30 bg-primary/6")}>
      <TriangleAlert className={cn("mt-0.5 size-4 shrink-0", tone === "warn" ? "text-gold" : "text-primary")} aria-hidden />
      <div className="min-w-0">
        <p className="mb-1 font-semibold">{title}</p>
        <div className="text-muted">{children}</div>
      </div>
    </div>
  );
}

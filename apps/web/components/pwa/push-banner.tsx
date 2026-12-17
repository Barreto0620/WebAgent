"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { BellRing, Download, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { InstallSteps } from "./install-steps";
import { usePwa } from "./pwa-provider";

const KEY = "wa-push-banner-dismissed";
const SNOOZE_MS = 3 * 24 * 3_600_000;

/**
 * Convite discreto, logo abaixo do topo: ativar avisos no celular
 * (ou, no iPhone, instalar o app primeiro). Some por 3 dias ao tocar em "Agora não".
 */
export function PushBanner() {
  const { push, platform, canInstall, install, enablePush, busy } = usePwa();
  const path = usePathname();
  const [hidden, setHidden] = useState(true);
  const [steps, setSteps] = useState(false);

  useEffect(() => {
    try {
      const at = Number(localStorage.getItem(KEY) ?? 0);
      setHidden(Date.now() - at < SNOOZE_MS);
    } catch {
      setHidden(false);
    }
  }, []);

  if (hidden || path.startsWith("/configuracoes")) return null;
  if (push !== "off" && push !== "needs-install") return null;

  function snooze() {
    setHidden(true);
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* armazenamento indisponível */
    }
  }

  const needsInstall = push === "needs-install";

  return (
    <div className="px-4 pt-3 sm:px-6" role="region" aria-label="Notificações no celular">
      <div className="relative mx-auto grid max-w-[1280px] grid-cols-[auto_1fr] items-start gap-x-3 gap-y-3 overflow-hidden rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/12 via-surface to-surface p-4 sm:flex sm:items-center">
        <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-primary/15 text-primary sm:size-11" aria-hidden>
          <span className="absolute inset-0 animate-ping rounded-full bg-primary/20 [animation-duration:2.4s]" />
          <BellRing className="relative size-5" />
        </span>
        <div className="min-w-0 flex-1 pr-6 sm:pr-0">
          <p className="font-display text-[15px] leading-snug font-bold">{needsInstall ? "Instale o WebAgent para receber avisos" : "Seja avisado quando um cliente escrever"}</p>
          <p className="mt-0.5 text-[13px] text-muted">
            {needsInstall
              ? "No iPhone, as notificações funcionam no app instalado na Tela de Início. Leva 10 segundos."
              : "Notificação no celular, como no WhatsApp, mesmo com o app fechado: novos leads, mensagens das suas conversas e transferências."}
          </p>
          {steps && (
            <div className="mt-3 rounded-xl border border-line bg-bg/60 p-3">
              <InstallSteps platform={platform} />
            </div>
          )}
        </div>
        <div className="col-span-2 flex shrink-0 flex-wrap items-center gap-2">
          {needsInstall ? (
            <Button size="sm" onClick={() => setSteps((s) => !s)} aria-expanded={steps}>
              <Download className="size-4" /> {steps ? "Ocultar passos" : "Como instalar"}
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                loading={busy}
                onClick={async () => {
                  if (await enablePush()) toast.success("Pronto! Você vai receber os avisos neste aparelho.");
                }}
              >
                {!busy && <BellRing className="size-4" />} Ativar notificações
              </Button>
              {canInstall && (
                <Button size="sm" variant="secondary" onClick={() => void install()}>
                  <Download className="size-4" /> Instalar app
                </Button>
              )}
            </>
          )}
          <Button size="sm" variant="ghost" className="text-muted" onClick={snooze}>
            Agora não
          </Button>
        </div>
        <button onClick={snooze} className="absolute top-2.5 right-2.5 grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg sm:hidden" aria-label="Fechar aviso">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

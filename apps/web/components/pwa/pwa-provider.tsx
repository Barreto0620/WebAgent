"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { PushPayload } from "@webagent/shared";
import { removePushSubscription, savePushSubscription, type PushScope } from "@/app/actions/push";
import { playChime } from "@/lib/sound";

/** Evento do Chrome/Edge/Samsung que permite mostrar o botão "Instalar app". */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type Platform = "ios" | "android" | "desktop";
export type PushState = "unsupported" | "needs-install" | "denied" | "off" | "on" | "server-off";

interface PwaContext {
  platform: Platform;
  /** Aberto como app instalado (tela cheia, sem barra do navegador) */
  standalone: boolean;
  canInstall: boolean;
  install: () => Promise<boolean>;
  push: PushState;
  endpoint: string | null;
  busy: boolean;
  enablePush: (scope?: PushScope) => Promise<boolean>;
  disablePush: () => Promise<void>;
}

const Ctx = createContext<PwaContext | null>(null);

export function usePwa() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePwa fora do PwaProvider");
  return ctx;
}

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  // iPadOS se apresenta como Mac: diferencia pelo toque
  if (/iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

/** Nome amigável do aparelho para a lista em Configurações (sem dados pessoais). */
export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1)
      ? "iPad"
      : /Android/i.test(ua)
        ? "Celular Android"
        : /Windows/.test(ua)
          ? "Computador Windows"
          : /Mac/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Computador Linux"
              : "Aparelho";
  const browser = /SamsungBrowser/.test(ua)
    ? "Samsung Internet"
    : /Edg\//.test(ua)
      ? "Edge"
      : /OPR\//.test(ua)
        ? "Opera"
        : /Firefox|FxiOS/.test(ua)
          ? "Firefox"
          : /CriOS|Chrome/.test(ua)
            ? "Chrome"
            : /Safari/.test(ua)
              ? "Safari"
              : "Navegador";
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return `${os} · ${standalone ? "App WebAgent" : browser}`;
}

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Fecha as notificações de uma conversa ao abri-la no painel (igual ao WhatsApp). */
export function clearConversationNotifications(conversationId: string) {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.controller?.postMessage({ type: "wa:clear", tag: `conv-${conversationId}` });
}

export function PwaProvider({ vapidKey, children }: { vapidKey: string | null; children: React.ReactNode }) {
  const router = useRouter();
  const [platform, setPlatform] = useState<Platform>("desktop");
  const [standalone, setStandalone] = useState(false);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [push, setPush] = useState<PushState>("unsupported");
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const regRef = useRef<ServiceWorkerRegistration | null>(null);

  const refreshPushState = useCallback(
    async (reg: ServiceWorkerRegistration | null, plat: Platform, isStandalone: boolean) => {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supported || !reg) {
        // iPhone/iPad: notificações só no app instalado na Tela de Início (iOS 16.4+)
        setPush(plat === "ios" && !isStandalone ? "needs-install" : "unsupported");
        return;
      }
      if (!vapidKey) return setPush("server-off");
      if (Notification.permission === "denied") return setPush("denied");
      const sub = await reg.pushManager.getSubscription();
      setEndpoint(sub?.endpoint ?? null);
      if (sub && Notification.permission === "granted") {
        setPush("on");
        // Mantém o servidor em dia (ex.: aparelho que trocou de conta ou foi removido da lista)
        void savePushSubscription(sub.toJSON(), deviceLabel());
      } else setPush("off");
    },
    [vapidKey],
  );

  // Registro do service worker + detecção de instalação
  useEffect(() => {
    const plat = detectPlatform();
    const mq = window.matchMedia("(display-mode: standalone)");
    const isStandalone = mq.matches || (navigator as { standalone?: boolean }).standalone === true;
    setPlatform(plat);
    setStandalone(isStandalone);
    document.documentElement.dataset.standalone = isStandalone ? "true" : "false";

    const onInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      toast.success("WebAgent instalado! Abra pelo ícone na tela inicial.");
    };
    window.addEventListener("beforeinstallprompt", onInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);

    let cancelled = false;
    let stopUpdates: (() => void) | null = null;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then(async (reg) => {
          if (cancelled) return;
          regRef.current = reg;
          await refreshPushState(reg, plat, isStandalone);
          // Procura versão nova do app ao voltar para a aba
          const check = () => {
            if (document.visibilityState === "visible") reg.update().catch(() => undefined);
          };
          document.addEventListener("visibilitychange", check);
          stopUpdates = () => document.removeEventListener("visibilitychange", check);
        })
        .catch(() => void refreshPushState(null, plat, isStandalone));
    } else {
      void refreshPushState(null, plat, isStandalone);
    }
    return () => {
      cancelled = true;
      stopUpdates?.();
      window.removeEventListener("beforeinstallprompt", onInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [refreshPushState]);

  // Mensagens do service worker: abrir conversa (toque na notificação) e aviso com o app aberto
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string; payload?: PushPayload } | null;
      if (data?.type === "wa:open" && typeof data.url === "string" && data.url.startsWith("/")) {
        router.push(data.url);
        return;
      }
      if (data?.type === "wa:push" && data.payload && document.visibilityState === "visible") {
        const p = data.payload;
        // Conversa que a pessoa já está vendo: o chat em tempo real basta
        const open = location.pathname.startsWith("/atendimento") ? new URLSearchParams(location.search).get("c") : null;
        if (p.conversationId && p.conversationId === open) return;
        playChime(p.kind === "handoff" ? "urgent" : "soft");
        if ("vibrate" in navigator) navigator.vibrate?.(p.kind === "handoff" ? [160, 80, 160] : 90);
        toast(p.title, {
          id: p.tag,
          description: p.body,
          duration: p.kind === "handoff" ? 15_000 : 6_000,
          action: p.conversationId ? { label: "Abrir", onClick: () => router.push(p.url) } : undefined,
        });
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);

  // Badge do ícone do app: some ao abrir o painel
  useEffect(() => {
    const clear = () => {
      if (document.visibilityState === "visible" && "clearAppBadge" in navigator) void navigator.clearAppBadge().catch(() => undefined);
    };
    clear();
    document.addEventListener("visibilitychange", clear);
    return () => document.removeEventListener("visibilitychange", clear);
  }, []);

  const install = useCallback(async () => {
    if (!installEvent) return false;
    await installEvent.prompt();
    const { outcome } = await installEvent.userChoice;
    setInstallEvent(null);
    return outcome === "accepted";
  }, [installEvent]);

  const enablePush = useCallback(
    async (scope: PushScope = "all") => {
      const reg = regRef.current ?? (await navigator.serviceWorker?.ready.catch(() => null)) ?? null;
      if (!reg || !vapidKey) {
        toast.error(vapidKey ? "Este navegador não permite notificações." : "As notificações ainda não foram configuradas no servidor.");
        return false;
      }
      setBusy(true);
      try {
        // Precisa ser disparado por um toque/clique (exigência do iPhone e do Chrome)
        const perm = await Notification.requestPermission();
        if (perm !== "granted") {
          setPush(perm === "denied" ? "denied" : "off");
          if (perm === "denied") toast.error("Notificações bloqueadas. Libere nas configurações do navegador para este site.");
          return false;
        }
        const key = urlBase64ToUint8Array(vapidKey);
        let sub = await reg.pushManager.getSubscription();
        // Inscrição criada com outra chave (servidor trocou as chaves VAPID): refaz
        const current = sub?.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
        if (sub && current && (current.length !== key.length || current.some((b, i) => b !== key[i]))) {
          await sub.unsubscribe().catch(() => undefined);
          sub = null;
        }
        sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        const r = await savePushSubscription(sub.toJSON(), deviceLabel(), scope);
        if (!r.ok) {
          toast.error(r.error);
          return false;
        }
        setEndpoint(sub.endpoint);
        setPush("on");
        return true;
      } catch (err) {
        console.error("[push] ativar:", err);
        toast.error("Não foi possível ativar as notificações neste aparelho. Tente de novo.");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [vapidKey],
  );

  const disablePush = useCallback(async () => {
    const reg = regRef.current;
    setBusy(true);
    try {
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await removePushSubscription(sub.endpoint);
        await sub.unsubscribe().catch(() => undefined);
      }
      setEndpoint(null);
      setPush("off");
    } finally {
      setBusy(false);
    }
  }, []);

  const value = useMemo<PwaContext>(
    () => ({ platform, standalone, canInstall: installEvent !== null, install, push, endpoint, busy, enablePush, disablePush }),
    [platform, standalone, installEvent, install, push, endpoint, busy, enablePush, disablePush],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Ao sair da conta: este aparelho para de receber avisos da pessoa que saiu. */
export async function unsubscribeThisDevice() {
  try {
    if (!("serviceWorker" in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    await Promise.race([removePushSubscription(sub.endpoint), new Promise((r) => setTimeout(r, 2500))]);
    await sub.unsubscribe().catch(() => undefined);
  } catch {
    /* sair da conta nunca pode travar */
  }
}

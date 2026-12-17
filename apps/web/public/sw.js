/* WebAgent · Service worker (PWA + notificações no celular)
 *
 * - Instalação como app (Android, iPhone, computador) e tela "sem internet".
 * - Notificações push agrupadas por conversa, como no WhatsApp:
 *   várias mensagens do mesmo contato viram uma notificação só, com as últimas linhas.
 * - Tocar na notificação abre direto a conversa; "Marcar como lida" zera sem abrir.
 * Nada de dados de clientes fica em cache: só o shell estático e a página offline.
 */
const VERSION = "wa-2026-12-17";
const STATIC_CACHE = `${VERSION}-static`;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icon-192.png", "/badge-96.png", "/logo-webcash.png"];
const IS_IOS = /iPad|iPhone|iPod/.test(self.navigator.userAgent) || (self.navigator.userAgent.includes("Mac") && "ontouchend" in self);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => {});
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Páginas: sempre da rede (dados em tempo real); sem internet, a tela offline
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const preload = await event.preloadResponse;
          if (preload) return preload;
          return await fetch(req);
        } catch {
          const cached = await caches.match(OFFLINE_URL);
          return cached || new Response("Sem conexão", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
        }
      })(),
    );
    return;
  }

  // Arquivos com hash no nome (nunca mudam): cache primeiro, abre mais rápido no celular
  if (url.pathname.startsWith("/_next/static/") || PRECACHE.includes(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok && res.type === "basic") cache.put(req, res.clone()).catch(() => {});
        return res;
      })(),
    );
  }
});

/* ---------------------------------------------------------------- push --- */

async function windowClients() {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true });
}

/** Soma das mensagens nas notificações abertas → bolinha no ícone do app. */
async function refreshBadge() {
  if (!self.navigator.setAppBadge) return;
  try {
    const list = await self.registration.getNotifications();
    const total = list.reduce((n, x) => n + ((x.data && x.data.count) || 1), 0);
    if (total > 0) await self.navigator.setAppBadge(total);
    else await self.navigator.clearAppBadge();
  } catch {
    /* sem suporte */
  }
}

function parsePayload(event) {
  try {
    const data = event.data ? event.data.json() : null;
    if (data && data.v === 1) return data;
  } catch {
    /* payload inesperado */
  }
  return {
    v: 1,
    kind: "message",
    title: "WebAgent",
    body: "Você tem uma nova mensagem.",
    conversationId: null,
    systemName: "",
    url: "/atendimento",
    tag: "webagent",
    ts: Date.now(),
  };
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      const p = parsePayload(event);

      // App aberto e em uso: aviso dentro do painel (sem duplicar na barra do celular).
      // No iPhone a Apple exige mostrar toda notificação, então lá sempre mostramos.
      const clients = await windowClients();
      const visible = clients.find((c) => c.visibilityState === "visible" && c.focused);
      clients.forEach((c) => c.postMessage({ type: "wa:push", payload: p }));
      if (visible && !IS_IOS) return;

      // Agrupa por conversa, como no WhatsApp
      const previous = (await self.registration.getNotifications({ tag: p.tag }))[0];
      const prev = previous && previous.data ? previous.data : null;
      const count = p.kind === "test" ? 1 : ((prev && prev.count) || 0) + 1;
      const lines = [...((prev && prev.lines) || []), p.body].slice(-4);
      const title = count > 1 && p.kind === "message" ? `${p.title} · ${count} mensagens` : p.title;
      const body = count > 1 ? lines.join("\n") : p.body;

      const actions =
        p.conversationId && typeof Notification !== "undefined" && (Notification.maxActions || 0) >= 2
          ? [
              { action: "open", title: "Responder" },
              { action: "read", title: "Marcar como lida" },
            ]
          : [];

      await self.registration.showNotification(title, {
        body,
        tag: p.tag,
        renotify: true,
        icon: "/icon-192.png",
        badge: "/badge-96.png",
        timestamp: p.ts || Date.now(),
        vibrate: p.kind === "handoff" ? [200, 100, 200, 100, 200] : [120, 60, 120],
        // Lead novo passado pelo robô fica na tela até alguém tocar
        requireInteraction: p.kind === "handoff",
        actions,
        data: { ...p, count, lines },
      });
      await refreshBadge();
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  const n = event.notification;
  const data = n.data || {};
  n.close();

  if (event.action === "read" && data.conversationId) {
    event.waitUntil(
      fetch("/api/push/lida", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: data.conversationId }),
      })
        .catch(() => {})
        .then(refreshBadge),
    );
    return;
  }

  const target = new URL(data.url || "/atendimento", self.location.origin);
  event.waitUntil(
    (async () => {
      const clients = await windowClients();
      const same = clients.find((c) => new URL(c.url).origin === self.location.origin);
      if (same) {
        await same.focus().catch(() => {});
        // Navegação dentro do app (sem recarregar a página)
        same.postMessage({ type: "wa:open", url: target.pathname + target.search });
      } else {
        await self.clients.openWindow(target.href);
      }
      await refreshBadge();
    })(),
  );
});

self.addEventListener("notificationclose", (event) => {
  event.waitUntil(refreshBadge());
});

/* Mensagens do painel: ao abrir uma conversa, some a notificação dela (igual ao WhatsApp). */
self.addEventListener("message", (event) => {
  const msg = event.data || {};
  if (msg.type === "wa:clear" && typeof msg.tag === "string") {
    event.waitUntil(
      self.registration
        .getNotifications({ tag: msg.tag })
        .then((list) => list.forEach((n) => n.close()))
        .then(refreshBadge),
    );
  }
  if (msg.type === "wa:skip-waiting") self.skipWaiting();
});

/* O navegador trocou as chaves do aparelho: renova a inscrição sem a pessoa perceber. */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const old = event.oldSubscription;
      const key = old && old.options ? old.options.applicationServerKey : null;
      const sub = event.newSubscription || (key ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : null);
      if (!sub) return;
      await fetch("/api/push/renovar", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ old: old ? old.endpoint : null, subscription: sub.toJSON() }),
      }).catch(() => {});
    })(),
  );
});

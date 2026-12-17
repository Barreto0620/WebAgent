import "server-only";
import type { NextRequest } from "next/server";

/**
 * Proteção contra CSRF nas rotas chamadas pelo service worker:
 * só aceita JSON vindo do próprio painel.
 */
export function isSameOriginJson(req: NextRequest): boolean {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return false;
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

import "server-only";
import { API_URL } from "./env";
import { createClient } from "./supabase/server";

/** Chama a API interna repassando o token do usuário logado. */
export async function apiFetch<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sessão expirada. Entre novamente.");
  // IDs chegam do navegador e vão para a URL: bloqueia "../", "//" e caracteres estranhos
  if (!/^\/[A-Za-z0-9_\-/]*(\?[A-Za-z0-9_\-=&.%]*)?$/.test(path) || path.includes("//")) throw new Error("Requisição inválida.");

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? "GET",
      // Content-Type só quando há corpo: a API recusa JSON vazio
      headers: init.body === undefined ? { Authorization: `Bearer ${token}` } : { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    // "fetch failed" não diz nada para quem usa: explica que a API não respondeu
    const timeout = err instanceof Error && err.name === "TimeoutError";
    console.error(`[api] ${init.method ?? "GET"} ${API_URL}${path}:`, err);
    throw new Error(
      timeout
        ? "O servidor demorou demais para responder. Tente de novo em instantes."
        : process.env.NODE_ENV === "production"
          ? "Não foi possível falar com o servidor do WebAgent. Verifique sua internet e tente de novo em instantes."
          : `A API não está respondendo em ${API_URL}. Ela precisa estar rodando para esta ação (veja o terminal do pnpm dev).`,
    );
  }
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `O servidor recusou a ação (código ${res.status}). Tente de novo; se continuar, avise um administrador.`);
  return json;
}

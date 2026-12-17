"use server";
import { z } from "zod";
import { isAllowedPushEndpoint } from "@webagent/shared";
import { apiFetch } from "@/lib/api";
import { getSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

const subscriptionSchema = z.object({
  endpoint: z.url().max(1024),
  keys: z.object({ p256dh: z.string().min(40).max(200), auth: z.string().min(10).max(100) }),
});

export type PushScope = "all" | "mine";

/** Liga os avisos neste aparelho (ou transfere o aparelho para quem está logado agora). */
export async function savePushSubscription(input: unknown, device: string, scope: PushScope = "all"): Promise<Result> {
  const parsed = subscriptionSchema.safeParse(input);
  if (!parsed.success || !isAllowedPushEndpoint(parsed.data.endpoint)) {
    return { ok: false, error: "Este navegador não é compatível com notificações. Use o Chrome, Edge, Firefox ou Safari atualizado." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("claim_push_subscription", {
    p_endpoint: parsed.data.endpoint,
    p_p256dh: parsed.data.keys.p256dh,
    p_auth: parsed.data.keys.auth,
    p_device: device.slice(0, 80),
    p_scope: scope === "mine" ? "mine" : "all",
  });
  if (error) return { ok: false, error: "Não foi possível ativar as notificações. Tente de novo." };
  return { ok: true };
}

/** Desliga os avisos deste aparelho (ao desativar ou ao sair da conta). */
export async function removePushSubscription(endpoint: string): Promise<Result> {
  if (typeof endpoint !== "string" || endpoint.length > 1024) return { ok: false, error: "Aparelho inválido." };
  const supabase = await createClient();
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) return { ok: false, error: "Não foi possível desativar." };
  return { ok: true };
}

/** Remove um aparelho da lista (ex.: celular antigo). */
export async function removePushDevice(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Aparelho inválido." };
  const supabase = await createClient();
  const { error } = await supabase.from("push_subscriptions").delete().eq("id", id);
  if (error) return { ok: false, error: "Não foi possível remover o aparelho." };
  return { ok: true };
}

/** "Minhas conversas + Fila" ou "Só minhas conversas e plantão". */
export async function setPushScope(endpoint: string, scope: PushScope): Promise<Result> {
  if (typeof endpoint !== "string" || endpoint.length > 1024 || (scope !== "all" && scope !== "mine")) return { ok: false, error: "Opção inválida." };
  const supabase = await createClient();
  const { error } = await supabase.from("push_subscriptions").update({ scope }).eq("endpoint", endpoint);
  if (error) return { ok: false, error: "Não foi possível salvar a preferência." };
  return { ok: true };
}

/** Manda uma notificação de teste para todos os aparelhos de quem pediu. */
export async function sendTestPush(): Promise<{ ok: true; sent: number } | { ok: false; error: string }> {
  const { active } = await getSession();
  if (!active) return { ok: false, error: "Escolha um sistema antes de testar." };
  try {
    const r = await apiFetch<{ sent: number }>("/push/test", { method: "POST", body: { systemId: active.id } });
    return { ok: true, sent: r.sent };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Não foi possível enviar o teste." };
  }
}

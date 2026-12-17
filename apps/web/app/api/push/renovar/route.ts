import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isAllowedPushEndpoint } from "@webagent/shared";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginJson } from "@/lib/same-origin";

const schema = z.object({
  old: z.string().max(1024).nullable(),
  subscription: z.object({
    endpoint: z.url().max(1024),
    keys: z.object({ p256dh: z.string().min(40).max(200), auth: z.string().min(10).max(100) }),
  }),
});

/** O navegador renovou as chaves do aparelho: troca a inscrição antiga pela nova. */
export async function POST(req: NextRequest) {
  if (!isSameOriginJson(req)) return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !isAllowedPushEndpoint(parsed.data.subscription.endpoint)) {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });

  const { old, subscription } = parsed.data;
  let device = "Aparelho";
  let scope = "all";
  if (old && old !== subscription.endpoint) {
    const { data: prev } = await supabase.from("push_subscriptions").select("device, scope").eq("endpoint", old).maybeSingle();
    if (prev) ({ device, scope } = prev);
    await supabase.from("push_subscriptions").delete().eq("endpoint", old);
  }
  const { error } = await supabase.rpc("claim_push_subscription", {
    p_endpoint: subscription.endpoint,
    p_p256dh: subscription.keys.p256dh,
    p_auth: subscription.keys.auth,
    p_device: device,
    p_scope: scope,
  });
  if (error) return NextResponse.json({ error: "Não foi possível renovar." }, { status: 500 });
  return NextResponse.json({ ok: true });
}

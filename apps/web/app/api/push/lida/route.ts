import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginJson } from "@/lib/same-origin";

const schema = z.object({ conversationId: z.uuid() });

/** Botão "Marcar como lida" da notificação (chamado pelo service worker). */
export async function POST(req: NextRequest) {
  if (!isSameOriginJson(req)) return NextResponse.json({ error: "Origem inválida." }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  // RLS: só conversas de sistemas dos quais a pessoa faz parte
  await supabase.from("conversations").update({ unread_count: 0 }).eq("id", parsed.data.conversationId).gt("unread_count", 0);
  return NextResponse.json({ ok: true });
}

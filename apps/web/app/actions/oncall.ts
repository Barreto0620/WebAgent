"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { normalizePhone } from "@webagent/shared";
import { createClient } from "@/lib/supabase/server";
import { canManage, getSession } from "@/lib/session";
import { apiFetch } from "@/lib/api";

type Result = { ok: true } | { ok: false; error: string };

const analystSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do analista.").max(80, "Nome muito longo (máx. 80)."),
  phone: z.string().trim().min(8, "Informe o WhatsApp do analista."),
  userId: z.uuid().nullable(),
});

async function guard() {
  const { active, role } = await getSession();
  if (!active || !canManage(role, "supervisor")) return null;
  return active;
}

export async function saveAnalyst(id: string | null, input: unknown): Promise<Result> {
  const parsed = analystSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return { ok: false, error: "WhatsApp inválido. Use DDD + número, ex.: (11) 98888-7777." };
  const active = await guard();
  if (!active) return { ok: false, error: "Sem permissão." };
  const supabase = await createClient();

  const row = { name: parsed.data.name, phone, user_id: parsed.data.userId };
  let error;
  if (id) {
    ({ error } = await supabase.from("oncall_analysts").update(row).eq("id", id).eq("system_id", active.id));
  } else {
    const { data: last } = await supabase
      .from("oncall_analysts")
      .select("position")
      .eq("system_id", active.id)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    ({ error } = await supabase.from("oncall_analysts").insert({ ...row, system_id: active.id, position: (last?.position ?? -1) + 1 }));
  }
  if (error) return { ok: false, error: error.code === "23505" ? "Esse WhatsApp já está cadastrado." : "Não foi possível salvar." };
  revalidatePath("/plantao");
  return { ok: true };
}

export async function setAnalystActive(id: string, active_: boolean): Promise<Result> {
  const active = await guard();
  if (!active) return { ok: false, error: "Sem permissão." };
  const supabase = await createClient();
  const { error } = await supabase.from("oncall_analysts").update({ active: active_ }).eq("id", id).eq("system_id", active.id);
  if (error) return { ok: false, error: "Não foi possível alterar." };
  revalidatePath("/plantao");
  return { ok: true };
}

export async function deleteAnalyst(id: string): Promise<Result> {
  const active = await guard();
  if (!active) return { ok: false, error: "Sem permissão." };
  const supabase = await createClient();
  const { error } = await supabase.from("oncall_analysts").delete().eq("id", id).eq("system_id", active.id);
  if (error) return { ok: false, error: "Não foi possível remover." };
  revalidatePath("/plantao");
  return { ok: true };
}

/** Nova ordem do rodízio (lista completa de ids, na ordem desejada). */
export async function reorderAnalysts(ids: string[]): Promise<Result> {
  if (!z.array(z.uuid()).max(100).safeParse(ids).success) return { ok: false, error: "Ordem inválida." };
  const active = await guard();
  if (!active) return { ok: false, error: "Sem permissão." };
  const supabase = await createClient();
  const results = await Promise.all(ids.map((id, position) => supabase.from("oncall_analysts").update({ position }).eq("id", id).eq("system_id", active.id)));
  if (results.some((r) => r.error)) return { ok: false, error: "Não foi possível reordenar." };
  revalidatePath("/plantao");
  return { ok: true };
}

/** Liga/desliga o plantão ou define quem é o próximo da vez. */
export async function saveOnCallSettings(input: { enabled?: boolean; nextId?: string | null }): Promise<Result> {
  const active = await guard();
  if (!active) return { ok: false, error: "Sem permissão." };
  const supabase = await createClient();
  const patch: { oncall_enabled?: boolean; oncall_last_id?: string | null } = {};
  if (typeof input.enabled === "boolean") patch.oncall_enabled = input.enabled;
  if (input.nextId !== undefined) {
    // "Próximo da vez" = o analista ativo anterior a ele passa a ser o último avisado
    const { data: list } = await supabase
      .from("oncall_analysts")
      .select("id, active")
      .eq("system_id", active.id)
      .order("position")
      .order("created_at");
    const actives = (list ?? []).filter((a) => a.active);
    const idx = actives.findIndex((a) => a.id === input.nextId);
    if (idx < 0) return { ok: false, error: "Escolha um analista ativo." };
    patch.oncall_last_id = idx === 0 ? null : actives[idx - 1]!.id;
  }
  const { error } = await supabase.from("system_settings").update(patch).eq("system_id", active.id);
  if (error) return { ok: false, error: "Não foi possível salvar." };
  revalidatePath("/plantao");
  return { ok: true };
}

export async function sendTestAlert(analystId: string): Promise<Result> {
  const active = await guard();
  if (!active) return { ok: false, error: "Sem permissão." };
  try {
    await apiFetch("/oncall/test", { method: "POST", body: { systemId: active.id, analystId } });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Não foi possível enviar o teste." };
  }
  revalidatePath("/plantao");
  return { ok: true };
}

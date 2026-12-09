"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { apiFetch } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { canManage, getSession } from "@/lib/session";
import { isoToLocalInput, localInputToIso } from "@/app/(painel)/publicacoes/shared";

type Result = { ok: true } | { ok: false; error: string };

const mediaSchema = z.object({
  path: z.string().min(10).max(300),
  mime: z.string().max(60),
  kind: z.enum(["image", "video"]),
  size: z.number().int().nonnegative(),
});

const schema = z.object({
  id: z.uuid(),
  caption: z.string().max(5000, "Legenda muito longa."),
  hashtags: z.array(z.string().max(100)).max(60),
  media: z.array(mediaSchema).max(10, "No máximo 10 arquivos."),
  accountIds: z.array(z.uuid()).max(20),
  /** Data planejada no calendário (rascunho). null limpa; ausente mantém. */
  plannedAt: z.iso.datetime({ offset: true }).nullable().optional(),
});

/** Cria ou atualiza o rascunho e as contas de destino. Não exige rede conectada: o conteúdo fica salvo no calendário. */
export async function saveDraft(input: unknown): Promise<Result> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const d = parsed.data;
  const { active, role, user } = await getSession();
  if (!active || !canManage(role, "supervisor")) return { ok: false, error: "Sem permissão." };
  if (d.media.some((m) => !m.path.startsWith(`${active.id}/${d.id}/`))) return { ok: false, error: "Arquivo inválido." };
  const supabase = await createClient();

  const { data: existing } = await supabase.from("posts").select("id, status").eq("id", d.id).maybeSingle();
  if (existing && existing.status !== "draft") return { ok: false, error: "Só rascunhos podem ser editados." };
  const row = { caption: d.caption, hashtags: d.hashtags, media: d.media, ...(d.plannedAt !== undefined ? { scheduled_at: d.plannedAt } : {}) };
  const { error } = existing
    ? await supabase.from("posts").update(row).eq("id", d.id)
    : await supabase.from("posts").insert({ ...row, id: d.id, system_id: active.id, created_by: user.id, status: "draft" });
  if (error) return { ok: false, error: "Não foi possível salvar o rascunho." };

  await supabase.from("post_targets").delete().eq("post_id", d.id);
  if (d.accountIds.length) {
    const { error: tErr } = await supabase.from("post_targets").insert(d.accountIds.map((account_id) => ({ post_id: d.id, system_id: active.id, account_id })));
    if (tErr) return { ok: false, error: "Não foi possível salvar as contas de destino." };
  }
  revalidatePath("/publicacoes");
  return { ok: true };
}

async function call(path: string, body?: unknown): Promise<Result> {
  try {
    await apiFetch(path, { method: "POST", body });
    revalidatePath("/publicacoes");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Erro inesperado." };
  }
}

export async function schedulePost(id: string, scheduledAt: string | null) {
  return call(`/posts/${id}/schedule`, { scheduledAt });
}
/**
 * Move a publicação para outro dia do calendário mantendo o horário.
 * Rascunho: só muda a data. Agendada: remarca na fila (API).
 */
export async function movePost(id: string, day: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, error: "Dados inválidos." };
  const { active, role } = await getSession();
  if (!active || !canManage(role, "supervisor")) return { ok: false, error: "Sem permissão." };
  const supabase = await createClient();
  const { data: post } = await supabase.from("posts").select("id, status, scheduled_at").eq("id", id).eq("system_id", active.id).maybeSingle();
  if (!post) return { ok: false, error: "Publicação não encontrada." };

  const time = isoToLocalInput(post.scheduled_at, active.timezone).slice(11, 16) || "09:00";
  const at = localInputToIso(`${day}T${time}`, active.timezone);
  if (!at) return { ok: false, error: "Data inválida." };

  if (post.status === "draft") {
    const { error } = await supabase.from("posts").update({ scheduled_at: at }).eq("id", id);
    if (error) return { ok: false, error: "Não foi possível mover o rascunho." };
    revalidatePath("/publicacoes");
    return { ok: true };
  }
  if (post.status === "scheduled") {
    if (Date.parse(at) < Date.now() + 60_000) return { ok: false, error: `Às ${time} desse dia já passou. Agendadas só vão para o futuro.` };
    return call(`/posts/${id}/reschedule`, { scheduledAt: at });
  }
  return { ok: false, error: "Publicadas ou com falha não mudam de dia." };
}

export async function cancelPost(id: string) {
  return call(`/posts/${id}/cancel`);
}
export async function retryPost(id: string) {
  return call(`/posts/${id}/retry`);
}

export async function deletePost(id: string): Promise<Result> {
  const { active, role } = await getSession();
  if (!active || !canManage(role, "supervisor")) return { ok: false, error: "Sem permissão." };
  const supabase = await createClient();
  const { data: post } = await supabase.from("posts").select("media").eq("id", id).maybeSingle();
  const { error } = await supabase.from("posts").delete().eq("id", id);
  if (error) return { ok: false, error: "Cancele o agendamento antes de excluir." };
  const paths = ((post?.media as { path: string }[] | null) ?? []).map((m) => m.path);
  if (paths.length) await supabase.storage.from("social").remove(paths);
  revalidatePath("/publicacoes");
  return { ok: true };
}

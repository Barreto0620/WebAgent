"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { apiFetch } from "@/lib/api";
import { createClient } from "@/lib/supabase/server";
import { canManage, getSession } from "@/lib/session";
import { isoToLocalInput, localInputToIso } from "@/app/(painel)/publicacoes/shared";

type Result = { ok: true } | { ok: false; error: string };

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Registra a ação no histórico da publicação (falha no registro não desfaz a ação). */
async function logPost(supabase: Supabase, systemId: string, action: string, postId: string, metadata: Record<string, unknown> = {}) {
  await supabase.rpc("log_audit", { p_system: systemId, p_action: action, p_entity: "post", p_entity_id: postId, p_metadata: metadata as never });
}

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
  await logPost(supabase, active.id, existing ? "post.update" : "post.create", d.id);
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
    await logPost(supabase, active.id, "post.move", id, { from: post.scheduled_at, to: at });
    revalidatePath("/publicacoes");
    return { ok: true };
  }
  if (post.status === "scheduled") {
    if (Date.parse(at) < Date.now() + 60_000) return { ok: false, error: `Às ${time} desse dia já passou. Agendadas só vão para o futuro.` };
    return call(`/posts/${id}/reschedule`, { scheduledAt: at });
  }
  return { ok: false, error: "Publicadas ou com falha não mudam de dia." };
}

/**
 * Duplica a publicação para outro dia como rascunho novo (mesmo horário).
 * Copia os arquivos de mídia: cada publicação é dona dos seus arquivos,
 * então excluir uma nunca quebra a outra. Nunca agenda sozinho.
 */
export async function duplicatePost(id: string, day: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!z.uuid().safeParse(id).success || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, error: "Dados inválidos." };
  const { active, role, user } = await getSession();
  if (!active || !canManage(role, "supervisor")) return { ok: false, error: "Sem permissão." };
  const supabase = await createClient();
  const { data: post } = await supabase.from("posts").select("id, caption, hashtags, media, scheduled_at, published_at").eq("id", id).eq("system_id", active.id).maybeSingle();
  if (!post) return { ok: false, error: "Publicação não encontrada." };

  const time = isoToLocalInput(post.scheduled_at ?? post.published_at, active.timezone).slice(11, 16) || "09:00";
  const at = localInputToIso(`${day}T${time}`, active.timezone);
  if (!at) return { ok: false, error: "Data inválida." };

  const newId = randomUUID();
  const source = ((post.media as { path: string; mime: string; kind: "image" | "video"; size: number }[] | null) ?? []);
  const media: typeof source = [];
  for (const m of source) {
    const name = m.path.split("/").pop() ?? `${randomUUID()}.bin`;
    const path = `${active.id}/${newId}/${name}`;
    const { error } = await supabase.storage.from("social").copy(m.path, path);
    if (error) {
      if (media.length) await supabase.storage.from("social").remove(media.map((x) => x.path));
      return { ok: false, error: "Não foi possível copiar os arquivos de mídia." };
    }
    media.push({ ...m, path });
  }

  const { error } = await supabase
    .from("posts")
    .insert({ id: newId, system_id: active.id, created_by: user.id, status: "draft", caption: post.caption, hashtags: post.hashtags, media, scheduled_at: at });
  if (error) {
    if (media.length) await supabase.storage.from("social").remove(media.map((x) => x.path));
    return { ok: false, error: "Não foi possível duplicar a publicação." };
  }
  // Mesmas redes de destino (só as ainda conectadas); falha aqui não invalida a cópia
  const { data: targets } = await supabase.from("post_targets").select("account_id, social_accounts!inner(status)").eq("post_id", id);
  const accounts = (targets ?? []).filter((t) => (t.social_accounts as unknown as { status: string }).status === "active").map((t) => t.account_id);
  if (accounts.length) await supabase.from("post_targets").insert(accounts.map((account_id) => ({ post_id: newId, system_id: active.id, account_id })));
  await logPost(supabase, active.id, "post.duplicate", newId, { from: id });

  revalidatePath("/publicacoes");
  return { ok: true, id: newId };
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
  const { data: removed, error } = await supabase.from("posts").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: "Cancele o agendamento antes de excluir." };
  if (removed?.length) await logPost(supabase, active.id, "post.delete", id);
  const paths = ((post?.media as { path: string }[] | null) ?? []).map((m) => m.path);
  if (paths.length) await supabase.storage.from("social").remove(paths);
  revalidatePath("/publicacoes");
  return { ok: true };
}

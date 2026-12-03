"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { canManage, getSession } from "@/lib/session";

const option = z.object({
  label: z.string().trim().min(1, "Toda opção precisa de um texto.").max(60, "Texto da opção muito longo (máx. 60)."),
  action: z.enum(["reply", "handoff", "optout", "goto"]),
  text: z.string().max(1500).optional(),
  next: z.string().max(40).nullable().optional(),
  key: z.string().regex(/^\d$/).optional(),
});

const schema = z.object({
  enabled: z.boolean(),
  start: z.string().min(1),
  max_fallbacks: z.number().int().min(0).max(5),
  fallback: z.string().trim().min(3).max(500),
  fallback_handoff: z.string().trim().min(3).max(500),
  menus: z.record(
    z.string().regex(/^[a-z0-9_-]{2,40}$/),
    z.object({ prompt: z.string().trim().min(3).max(300), options: z.array(option).min(1, "Cada menu precisa de pelo menos uma opção.").max(9) }),
  ),
});

export async function saveLeadMenu(input: unknown): Promise<{ ok: boolean; error?: string }> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const cfg = parsed.data;
  if (!cfg.menus[cfg.start]) return { ok: false, error: "O menu inicial não existe." };
  for (const [id, m] of Object.entries(cfg.menus)) {
    for (const o of m.options) {
      if ((o.action === "goto" || (o.action === "reply" && o.next)) && o.next && !cfg.menus[o.next]) {
        return { ok: false, error: `No menu "${id}", a opção "${o.label}" aponta para um menu que não existe.` };
      }
      if (o.action !== "goto" && !o.text?.trim()) return { ok: false, error: `Escreva a resposta da opção "${o.label}".` };
    }
  }
  const { active, role } = await getSession();
  if (!active || !canManage(role, "supervisor")) return { ok: false, error: "Sem permissão." };
  const supabase = await createClient();
  const { error } = await supabase.from("system_settings").update({ lead_menu: cfg as never }).eq("system_id", active.id);
  if (error) return { ok: false, error: "Não foi possível salvar." };
  await supabase.rpc("log_audit", { p_system: active.id, p_action: "lead_menu.update", p_entity: "system_settings", p_entity_id: active.id });
  revalidatePath("/menu-leads");
  return { ok: true };
}

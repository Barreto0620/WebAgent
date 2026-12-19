import type { FastifyBaseLogger } from "fastify";
import { firstName, matchOption, renderMenu, renderTemplate, type LeadMenuConfig, type MenuOption } from "@webagent/shared";
import { db } from "../lib/supabase";
import type { InboundMessage } from "../evolution/parse";
import { queueText } from "./outbound";
import type { SystemContext } from "./automations";
import { onLeadNoInterest } from "./campaigns";
import { notifyOnCall } from "./oncall";
import { queuePush } from "./push";
import { pushPreview } from "@webagent/shared";
import type { OnCallReason } from "@webagent/shared";

export interface BotState {
  menu: string;
  fallbacks: number;
  /** O robô do lead respondeu e o quebra-robô pediu o responsável: a próxima resposta livre é de uma pessoa. */
  after_break?: boolean;
}

const STAGE: Record<MenuOption["action"], string | null> = {
  reply: "interessado",
  goto: null,
  handoff: "quente",
  optout: "sem_interesse",
};

export function botVars(systemName: string, contactName: string | null | undefined) {
  return { sistema: systemName, nome: contactName ?? "", primeiro_nome: firstName(contactName) || "" };
}

/** Mensagem + menu numa única mensagem do WhatsApp (menos notificações para o lead). */
export function withMenu(text: string, cfg: LeadMenuConfig, menuId: string, vars: Record<string, string>) {
  const menu = cfg.menus[menuId];
  return menu ? `${text.trim()}\n\n${renderMenu(menu, vars)}` : text.trim();
}

async function recordFunnel(systemId: string, contactId: string, label: string, stage: string | null) {
  const { data } = await db
    .from("campaign_recipients")
    .select("id, funnel, stage")
    .eq("system_id", systemId)
    .eq("contact_id", contactId)
    .gte("step", 1)
    .order("sent_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return;
  // "quente" e "sem_interesse" não regridem para "interessado"
  const keep = data.stage === "quente" || data.stage === "sem_interesse";
  await db
    .from("campaign_recipients")
    .update({ funnel: [...(data.funnel ?? []), label].slice(-20), ...(stage && !(keep && stage === "interessado") ? { stage } : {}) })
    .eq("id", data.id);
}

interface HandoffInfo {
  reason: OnCallReason;
  option?: string | null;
  lastMessage?: string | null;
}

/** Passa o lead para humano: responde, tira do robô, marca como quente e avisa o analista de plantão. */
async function handoff(ctx: SystemContext, conversationId: string, contactId: string, text: string | null, info: HandoffInfo, log: FastifyBaseLogger) {
  if (text) await queueText({ systemId: ctx.id, conversationId, body: text, senderType: "bot" });
  await db.from("conversations").update({ status: "queued", bot_state: null }).eq("id", conversationId);
  const { data: c } = await db.from("contacts").select("tags").eq("id", contactId).single();
  if (c && !c.tags.includes("lead-quente")) await db.from("contacts").update({ tags: [...c.tags, "lead-quente"] }).eq("id", contactId);
  await notifyOnCall({ systemId: ctx.id, systemName: ctx.name, conversationId, ...info }, log);
  // Celular: o analista que recebeu o lead (ou a Fila, se ninguém foi designado)
  await queuePush({ kind: "handoff", conversationId, preview: info.lastMessage ? pushPreview("text", info.lastMessage) : "Lead aguardando atendimento" }, log);
}

/**
 * Conversa em modo robô: interpreta a resposta do lead e segue o menu.
 * Devolve true quando tratou a mensagem.
 */
export async function handleBotReply(
  ctx: SystemContext,
  conversation: { id: string; bot_state: unknown },
  contact: { id: string; name: string | null; push_name: string | null },
  msg: InboundMessage,
  log: FastifyBaseLogger,
): Promise<boolean> {
  const cfg = ctx.settings.lead_menu;
  const state = conversation.bot_state as BotState | null;
  const menu = state ? cfg?.menus?.[state.menu] : undefined;
  if (!cfg?.enabled || !state || !menu) {
    // Menu desligado ou removido: a conversa vai para a fila humana e o plantão é avisado
    await db.from("conversations").update({ status: "queued", bot_state: null }).eq("id", conversation.id);
    await notifyOnCall({ systemId: ctx.id, systemName: ctx.name, conversationId: conversation.id, reason: "menu_off", lastMessage: msg.body }, log);
    await queuePush({ kind: "handoff", conversationId: conversation.id, preview: pushPreview(msg.type, msg.body) }, log);
    return false;
  }
  const vars = botVars(ctx.name, contact.name ?? contact.push_name);

  // Áudio, imagem etc.: melhor um humano responder
  if (msg.type !== "text") {
    await recordFunnel(ctx.id, contact.id, "Enviou mídia", "quente");
    await handoff(ctx, conversation.id, contact.id, renderTemplate(cfg.fallback_handoff, vars), { reason: "media", lastMessage: msg.body }, log);
    return true;
  }

  const idx = matchOption(menu, msg.body, vars);
  if (idx < 0 && state.after_break) {
    // Quem responde ao pedido costuma ser a recepção ("Do que se trata?"): o atendente assume na hora,
    // sem mensagem do robô no meio (as respostas rápidas /do-que-se-trata e /recado-dono ajudam)
    await recordFunnel(ctx.id, contact.id, "Pessoa respondeu ao quebra-robô", "quente");
    await handoff(ctx, conversation.id, contact.id, null, { reason: "bot_break", lastMessage: msg.body }, log);
    return true;
  }
  if (idx < 0) {
    const fallbacks = (state.fallbacks ?? 0) + 1;
    if (fallbacks > (cfg.max_fallbacks ?? 0)) {
      // Fora do menu: vai direto para o analista de plantão (max_fallbacks = 0, padrão)
      await recordFunnel(ctx.id, contact.id, "Resposta livre", "quente");
      await handoff(ctx, conversation.id, contact.id, renderTemplate(cfg.fallback_handoff, vars), { reason: "unrecognized", lastMessage: msg.body }, log);
    } else {
      await queueText({ systemId: ctx.id, conversationId: conversation.id, body: withMenu(renderTemplate(cfg.fallback, vars), cfg, state.menu, vars), senderType: "bot" });
      await db.from("conversations").update({ bot_state: { ...state, fallbacks } }).eq("id", conversation.id);
    }
    return true;
  }

  const option = menu.options[idx]!;
  const label = renderTemplate(option.label, vars);
  const text = renderTemplate(option.text ?? "", vars);
  log.info({ conversation: conversation.id, option: label }, "lead escolheu opção do menu");
  await recordFunnel(ctx.id, contact.id, label, STAGE[option.action]);

  switch (option.action) {
    case "handoff":
      await handoff(ctx, conversation.id, contact.id, text || renderTemplate(cfg.fallback_handoff, vars), { reason: "option", option: label, lastMessage: msg.body }, log);
      return true;

    case "optout": {
      await onLeadNoInterest(ctx.id, contact.id).catch(() => null);
      await db.from("contacts").update({ consent_status: "opt_out", consent_updated_at: new Date().toISOString() }).eq("id", contact.id);
      await db.from("consent_events").insert({
        system_id: ctx.id,
        contact_id: contact.id,
        status: "opt_out",
        source: "keyword",
        evidence: `Escolheu "${label}" no menu (mensagem ${msg.externalId})`,
      });
      await queueText({ systemId: ctx.id, conversationId: conversation.id, body: text || "Sem problemas! Não enviaremos mais mensagens.", senderType: "bot" });
      await db.from("conversations").update({ status: "resolved", resolved_at: new Date().toISOString(), unread_count: 0, bot_state: null }).eq("id", conversation.id);
      return true;
    }

    case "goto":
    case "reply": {
      const next = option.next && cfg.menus[option.next] ? option.next : null;
      if (next) {
        const body = text ? withMenu(text, cfg, next, vars) : renderMenu(cfg.menus[next]!, vars);
        await queueText({ systemId: ctx.id, conversationId: conversation.id, body, senderType: "bot" });
        await db.from("conversations").update({ bot_state: { menu: next, fallbacks: 0 }, unread_count: 0 }).eq("id", conversation.id);
      } else {
        // Sem próximo menu: responde e o robô sai de cena (lead fica aguardando, a equipe vê em "Todos abertos")
        if (text) await queueText({ systemId: ctx.id, conversationId: conversation.id, body: text, senderType: "bot" });
        await db.from("conversations").update({ status: "pending", bot_state: null }).eq("id", conversation.id);
      }
      return true;
    }
  }
}

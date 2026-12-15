import { startOfDayInZone, type LeadMenuConfig, type Tables } from "@webagent/shared";
import { botVars, withMenu } from "./bot";
import { campaignText, delayAfterSend, msUntilWindow, typingMs, OPT_OUT_FOOTER } from "./campaign-rules";
import { db } from "../lib/supabase";
import { ensureDispatcher, wakeDispatcher } from "../queues";
import { queueText } from "./outbound";
import { evolution } from "../evolution/client";

const DAY = 86_400_000;

interface Followup {
  afterDays: number;
  text: string;
}

type Campaign = Tables<"campaigns">;

/**
 * Coloca a campanha na fila do número (status "scheduled"). Campanhas de leads já têm a lista;
 * opt-in monta a lista agora. Quem decide quando envia é o despachante do sistema.
 */
export async function startCampaign(campaignId: string) {
  const { data: c } = await db.from("campaigns").select("*").eq("id", campaignId).single();
  if (!c) throw new Error("Campanha não encontrada.");
  if (c.status !== "draft") throw new Error("Esta campanha já foi iniciada.");

  let total: number;
  if (c.kind === "leads") {
    const { count } = await db.from("campaign_recipients").select("id", { count: "exact", head: true }).eq("campaign_id", c.id).eq("status", "pending");
    total = count ?? 0;
    if (!total) throw new Error("Nenhum lead válido para enviar.");
  } else {
    let query = db.from("contacts").select("id").eq("system_id", c.system_id).eq("consent_status", "opt_in");
    if (c.audience_tags.length) query = query.overlaps("tags", c.audience_tags);
    const { data: contacts } = await query.limit(20_000);
    if (!contacts?.length) throw new Error("Nenhum contato com consentimento (opt-in) neste público.");
    for (let i = 0; i < contacts.length; i += 500) {
      const chunk = contacts.slice(i, i + 500).map((ct) => ({ campaign_id: c.id, system_id: c.system_id, contact_id: ct.id }));
      const { error } = await db.from("campaign_recipients").upsert(chunk, { onConflict: "campaign_id,contact_id", ignoreDuplicates: true });
      if (error) throw error;
    }
    total = contacts.length;
  }

  await db
    .from("campaigns")
    .update({ status: "scheduled", total: c.kind === "leads" ? c.total : total, started_at: null, batch_count: 0 })
    .eq("id", c.id);
  await wakeDispatcher(c.system_id);
  return { total };
}

async function bump(campaignId: string, field: "sent" | "failed" | "skipped" | "replied" | "opted_out", by = 1) {
  const { data } = await db.from("campaigns").select(field).eq("id", campaignId).single();
  const current = (data as Record<string, number> | null)?.[field] ?? 0;
  await db.from("campaigns").update({ [field]: current + by } as Record<typeof field, number>).eq("id", campaignId);
}

async function conversationFor(systemId: string, channelId: string, contactId: string): Promise<{ id: string; status: string }> {
  const { data: conv } = await db
    .from("conversations")
    .select("id, status")
    .eq("channel_id", channelId)
    .eq("contact_id", contactId)
    .neq("status", "resolved")
    .maybeSingle();
  if (conv) return conv;
  const { data: protocol, error: pErr } = await db.rpc("next_protocol", { p_system: systemId });
  if (pErr || !protocol) throw pErr ?? new Error("Falha ao gerar protocolo");
  const { data, error } = await db
    .from("conversations")
    .insert({ system_id: systemId, channel_id: channelId, contact_id: contactId, protocol, status: "pending", origin: "campaign" })
    .select("id, status")
    .single();
  if (error) throw error;
  return data;
}

/* ===================================================================
 * Despachante do número (um por sistema)
 * =================================================================== */

async function setState(systemId: string, next: { nextAt?: number | null; campaignId?: string | null; note: string }) {
  await db.from("campaign_dispatch").upsert(
    {
      system_id: systemId,
      ...(next.nextAt !== undefined ? { next_at: next.nextAt ? new Date(next.nextAt).toISOString() : null } : {}),
      ...(next.campaignId !== undefined ? { current_campaign_id: next.campaignId } : {}),
      note: next.note,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "system_id" },
  );
}

/** Lote que está com o número: o que já está enviando, ou o próximo da fila cuja hora chegou. */
async function currentLote(systemId: string, now: number): Promise<{ lote: Campaign | null; waitMs: number | null }> {
  const { data: running } = await db
    .from("campaigns")
    .select("*")
    .eq("system_id", systemId)
    .eq("status", "running")
    .order("scheduled_at", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (running) return { lote: running, waitMs: null };

  const { data: next } = await db
    .from("campaigns")
    .select("*")
    .eq("system_id", systemId)
    .eq("status", "scheduled")
    .order("scheduled_at", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!next) return { lote: null, waitMs: null };
  const startAt = next.scheduled_at ? Date.parse(next.scheduled_at) : 0;
  if (startAt > now) return { lote: null, waitMs: startAt - now };

  const { data: promoted } = await db
    .from("campaigns")
    .update({ status: "running", batch_count: 0 })
    .eq("id", next.id)
    .eq("status", "scheduled")
    .select("*")
    .maybeSingle();
  return { lote: promoted ?? null, waitMs: promoted ? null : 1_000 };
}

/** Encerra o lote (libera o número para o próximo). Com motivo, os pendentes viram "ignorados". */
async function finishLote(c: Campaign, reason?: string) {
  if (reason) {
    const { data: rows } = await db
      .from("campaign_recipients")
      .update({ status: "skipped", error: reason })
      .eq("campaign_id", c.id)
      .eq("status", "pending")
      .select("id");
    if (rows?.length) await bump(c.id, "skipped", rows.length);
  }
  await db.from("campaigns").update({ status: "completed", finished_at: new Date().toISOString() }).eq("id", c.id).eq("status", "running");
}

async function sentTodayCount(campaignId: string, dayStart: string) {
  const { count } = await db
    .from("campaign_recipients")
    .select("id", { count: "exact", head: true })
    .eq("campaign_id", campaignId)
    .gte("last_sent_at", dayStart);
  return count ?? 0;
}

/** Quanto falta para o próximo dia do lote começar (meia-noite no fuso + abertura do horário). */
function msUntilNextDay(c: Campaign, now: Date, tz: string) {
  const tomorrow = new Date(new Date(startOfDayInZone(now, tz)).getTime() + DAY);
  const open = c.window_enabled ? msUntilWindow(tomorrow, tz, c.window_start, c.window_end) : 0;
  return tomorrow.getTime() - now.getTime() + open + 60_000;
}

const RECIPIENT_SELECT = "id, campaign_id, contact_id, status, step, message, followups, sent_at, next_at, contacts!inner(name, push_name, phone, consent_status)";

interface Candidate {
  campaign: Campaign;
  item: any;
  isFollowup: boolean;
}

/** Acompanhamento vencido (+3 dias, +7 dias...) de qualquer campanha do número, dentro do horário dela. */
async function dueFollowup(systemId: string, now: Date, tz: string, waits: number[]): Promise<Candidate | null> {
  const { data: rows } = await db
    .from("campaign_recipients")
    .select(RECIPIENT_SELECT)
    .eq("system_id", systemId)
    .eq("status", "sent")
    .is("replied_at", null)
    .not("next_at", "is", null)
    .lte("next_at", now.toISOString())
    .order("next_at")
    .limit(20);
  if (!rows?.length) return null;

  const ids = [...new Set(rows.map((r) => r.campaign_id))];
  const { data: camps } = await db.from("campaigns").select("*").in("id", ids);
  const byId = new Map((camps ?? []).map((c) => [c.id, c]));
  for (const r of rows) {
    const c = byId.get(r.campaign_id);
    if (!c || c.status === "canceled" || !c.followups_enabled) {
      await db.from("campaign_recipients").update({ next_at: null }).eq("id", r.id);
      continue;
    }
    if (c.status !== "running" && c.status !== "completed") continue; // pausada: espera retomar
    const win = c.window_enabled ? msUntilWindow(now, tz, c.window_start, c.window_end) : 0;
    if (win > 0) {
      waits.push(win + 5_000);
      continue;
    }
    return { campaign: c, item: r, isFollowup: true };
  }
  return null;
}

type SendResult = "sent" | "skipped" | "failed";

/** Envia uma mensagem (primeira ou acompanhamento) de um lote. */
async function sendItem(
  c: Campaign,
  item: any,
  isFollowup: boolean,
  channel: { id: string; instance_name: string },
  sysName: string,
): Promise<{ result: SendResult; checkedNumber: boolean }> {
  const contact = item.contacts as { name: string | null; push_name: string | null; phone: string; consent_status: string };
  const followups = (item.followups as Followup[]) ?? [];

  // Quem pediu para não receber nunca recebe (opt-out vale para qualquer campanha)
  const blocked = contact.consent_status === "opt_out" || (c.kind === "optin" && contact.consent_status !== "opt_in");
  if (blocked) {
    await db.from("campaign_recipients").update({ status: isFollowup ? "sent" : "skipped", next_at: null, error: "Contato sem consentimento" }).eq("id", item.id);
    if (!isFollowup) await bump(c.id, "skipped");
    return { result: "skipped", checkedNumber: false };
  }

  // Leads: nunca abordar duas vezes. Confere de novo na hora do envio (número e empresa), porque
  // outro lote da fila pode ter falado com o mesmo lead depois da importação deste.
  // Se a verificação falhar, o passo falha e tenta de novo em 1 minuto: na dúvida, não envia.
  if (!isFollowup && c.kind === "leads") {
    const { data: conflict, error: conflictError } = await db.rpc("lead_contact_conflict", { p_recipient: item.id });
    if (conflictError) throw conflictError;
    if (conflict) {
      await db.from("campaign_recipients").update({ status: "skipped", error: conflict }).eq("id", item.id).eq("status", "pending");
      await bump(c.id, "skipped");
      return { result: "skipped", checkedNumber: false };
    }
  }

  // Leads: confere se o número tem WhatsApp antes da primeira mensagem
  let checkedNumber = false;
  if (!isFollowup && c.kind === "leads") {
    try {
      checkedNumber = true;
      const [check] = await evolution.checkNumbers(channel.instance_name, [contact.phone]);
      if (check && check.exists === false) {
        await db.from("campaign_recipients").update({ status: "skipped", error: "Número sem WhatsApp" }).eq("id", item.id);
        await bump(c.id, "skipped");
        return { result: "skipped", checkedNumber };
      }
    } catch {
      // Se a checagem falhar, segue: o envio informa o erro
    }
  }

  let text: string;
  if (isFollowup) {
    text = followups[item.step - 1]?.text ?? "";
  } else if (c.kind === "leads") {
    text = (item.message as string) ?? "";
  } else {
    text = campaignText(c.message, contact, sysName).replace(OPT_OUT_FOOTER, "");
  }
  text = text.trim();
  if (!text) {
    await db.from("campaign_recipients").update(isFollowup ? { next_at: null } : { status: "skipped", error: "Mensagem vazia na planilha" }).eq("id", item.id);
    if (!isFollowup) await bump(c.id, "skipped");
    return { result: "skipped", checkedNumber };
  }

  // Menu de opções (1, 2, 3...): vai junto da mensagem e o robô conduz a conversa
  const { data: settings } = await db.from("system_settings").select("lead_menu").eq("system_id", c.system_id).single();
  const menuCfg = settings?.lead_menu as unknown as LeadMenuConfig | undefined;
  const menuOn = Boolean(c.with_menu && menuCfg?.enabled && menuCfg.menus?.[menuCfg.start]);
  const menuHasOptout = menuOn && menuCfg!.menus[menuCfg!.start]!.options.some((o) => o.action === "optout");

  try {
    const conv = await conversationFor(c.system_id, channel.id, item.contact_id);
    // O robô só fica de fora quando um atendente está conversando agora ("open").
    // Conversa nova, pendente, na fila ou já com o robô: o menu vai junto e o robô conduz.
    const useMenu = menuOn && conv.status !== "open";
    if (useMenu) text = withMenu(text, menuCfg!, menuCfg!.start, botVars(sysName, contact.name ?? contact.push_name));
    if (c.append_optout && !isFollowup && !(useMenu && menuHasOptout)) text += OPT_OUT_FOOTER;
    const messageId = await queueText({
      systemId: c.system_id,
      conversationId: conv.id,
      body: text,
      senderType: "system",
      typingMs: c.typing ? typingMs(text) : undefined,
    });
    if (useMenu) {
      await db.from("conversations").update({ status: "bot", bot_state: { menu: menuCfg!.start, fallbacks: 0 } }).eq("id", conv.id);
    }
    const sentAt = isFollowup ? (item.sent_at as string) : new Date().toISOString();
    const nextStep = isFollowup ? item.step + 1 : 1;
    const nextFollowup = c.followups_enabled ? followups[nextStep - 1] : undefined;
    await db
      .from("campaign_recipients")
      .update({
        status: "sent",
        step: nextStep,
        last_sent_at: new Date().toISOString(),
        next_at: nextFollowup ? new Date(new Date(sentAt).getTime() + nextFollowup.afterDays * DAY).toISOString() : null,
        ...(isFollowup ? {} : { message_id: messageId, sent_at: sentAt, error: null }),
      })
      .eq("id", item.id);
    if (!isFollowup) await bump(c.id, "sent");
    return { result: "sent", checkedNumber };
  } catch (err) {
    await db
      .from("campaign_recipients")
      .update(isFollowup ? { next_at: null, error: "Acompanhamento falhou" } : { status: "failed", error: err instanceof Error ? err.message.slice(0, 300) : "Falha" })
      .eq("id", item.id);
    if (!isFollowup) await bump(c.id, "failed");
    return { result: "failed", checkedNumber };
  }
}

/**
 * Um passo do despachante do número. Envia no máximo 1 mensagem e devolve em quantos ms
 * deve rodar de novo (null = nada a fazer até alguém acordá-lo).
 *
 * Ordem: acompanhamentos vencidos → lote atual (um lote por vez, na ordem de data/hora).
 * Se a hora do próximo lote chegar com o atual ainda enviando, o próximo espera.
 */
export async function dispatch(systemId: string): Promise<number | null> {
  const { data: sys } = await db.from("systems").select("name, timezone").eq("id", systemId).maybeSingle();
  if (!sys) return null;
  const now = new Date();
  const nowMs = now.getTime();

  // Intervalo entre envios do número (gravado no banco: acordar antes da hora não envia nada)
  const { data: state } = await db.from("campaign_dispatch").select("next_at").eq("system_id", systemId).maybeSingle();
  const gate = state?.next_at ? Date.parse(state.next_at) : 0;
  if (gate > nowMs + 500) return gate - nowMs;

  const waits: number[] = [];
  let candidate = await dueFollowup(systemId, now, sys.timezone, waits);

  // Lote atual
  const { lote, waitMs } = await currentLote(systemId, nowMs);
  if (waitMs !== null) waits.push(waitMs);
  let loteNote = "";
  if (!candidate && lote) {
    const win = lote.window_enabled ? msUntilWindow(now, sys.timezone, lote.window_start, lote.window_end) : 0;
    if (win > 0) {
      if (lote.on_overflow === "stop" && lote.started_at) {
        await finishLote(lote, "Horário de término do lote atingido");
        return 0; // libera o número para o próximo lote
      }
      waits.push(win + 5_000);
      loteNote = "Aguardando o horário do lote";
    } else if (lote.daily_limit && (await sentTodayCount(lote.id, startOfDayInZone(now, sys.timezone))) >= lote.daily_limit) {
      if (lote.on_overflow === "stop") {
        await finishLote(lote, "Limite do lote atingido");
        return 0;
      }
      waits.push(msUntilNextDay(lote, now, sys.timezone));
      loteNote = "Limite do dia atingido · continua amanhã";
    } else {
      let q = db.from("campaign_recipients").select(RECIPIENT_SELECT).eq("campaign_id", lote.id).eq("status", "pending");
      if (lote.respect_day) q = q.or(`send_after.is.null,send_after.lte.${now.toISOString()}`);
      const { data: item } = await q.order("send_after", { ascending: true, nullsFirst: true }).limit(1).maybeSingle();
      if (item) {
        candidate = { campaign: lote, item, isFollowup: false };
      } else {
        const { data: later } = await db
          .from("campaign_recipients")
          .select("send_after")
          .eq("campaign_id", lote.id)
          .eq("status", "pending")
          .order("send_after")
          .limit(1)
          .maybeSingle();
        if (later?.send_after) {
          waits.push(Math.max(60_000, Date.parse(later.send_after) - nowMs + 5_000));
          loteNote = "Aguardando o dia dos próximos leads";
        } else {
          await finishLote(lote);
          return 0; // terminou: o próximo lote pode começar
        }
      }
    }
  }

  if (!candidate) {
    // Próximo acompanhamento futuro (para acordar sozinho)
    const { data: nextFu } = await db
      .from("campaign_recipients")
      .select("next_at")
      .eq("system_id", systemId)
      .eq("status", "sent")
      .is("replied_at", null)
      .not("next_at", "is", null)
      .order("next_at")
      .limit(1)
      .maybeSingle();
    if (nextFu?.next_at) waits.push(Math.max(60_000, Date.parse(nextFu.next_at) - nowMs + 5_000));
    const wait = waits.length ? Math.max(1_000, Math.min(...waits)) : null;
    await setState(systemId, {
      campaignId: lote?.id ?? null,
      note: loteNote || (waitMs !== null ? "Próximo lote agendado" : wait ? "Aguardando acompanhamentos" : "Fila vazia"),
    });
    return wait;
  }

  const { data: channel } = await db
    .from("channels")
    .select("id, instance_name")
    .eq("system_id", systemId)
    .eq("type", "whatsapp")
    .eq("status", "connected")
    .limit(1)
    .maybeSingle();
  if (!channel) {
    await setState(systemId, { campaignId: lote?.id ?? null, note: "WhatsApp desconectado · retoma sozinho ao reconectar" });
    return 120_000;
  }

  const c = candidate.campaign;
  const { result, checkedNumber } = await sendItem(c, candidate.item, candidate.isFollowup, channel, sys.name);

  if (result === "skipped") {
    // Não saiu mensagem: segue logo (com folga se consultou o WhatsApp)
    return checkedNumber ? 3_000 + Math.random() * 3_000 : 1_000;
  }

  const pacing = delayAfterSend(
    {
      minIntervalS: c.min_interval_s,
      maxIntervalS: c.max_interval_s,
      batchSize: c.batch_size,
      batchPauseMinS: c.batch_pause_min_s,
      batchPauseMaxS: c.batch_pause_max_s,
    },
    c.batch_count,
  );
  await db
    .from("campaigns")
    .update({ batch_count: pacing.batchCount, ...(c.started_at || candidate.isFollowup ? {} : { started_at: new Date().toISOString() }) })
    .eq("id", c.id);
  await setState(systemId, {
    nextAt: nowMs + pacing.delayMs,
    campaignId: lote?.id ?? c.id,
    note: pacing.paused ? "Pausa entre blocos" : "Enviando",
  });
  return pacing.delayMs;
}

/** Varredura de segurança (a cada minuto): todo número com lote ativo ou acompanhamento vencido tem despachante. */
export async function sweepDispatchers() {
  const [{ data: active }, { data: due }] = await Promise.all([
    db.from("campaigns").select("system_id").in("status", ["scheduled", "running"]).limit(1000),
    db
      .from("campaign_recipients")
      .select("system_id")
      .eq("status", "sent")
      .is("replied_at", null)
      .not("next_at", "is", null)
      .lte("next_at", new Date().toISOString())
      .limit(1000),
  ]);
  const ids = new Set([...(active ?? []), ...(due ?? [])].map((r) => r.system_id));
  for (const id of ids) await ensureDispatcher(id);
  return ids.size;
}

/** Trabalho no formato antigo (um por campanha): só acorda o despachante do sistema dela. */
export async function legacyTick(campaignId: string) {
  const { data } = await db.from("campaigns").select("system_id").eq("id", campaignId).maybeSingle();
  if (data) await wakeDispatcher(data.system_id);
}

/** Resposta de um contato: interrompe os acompanhamentos pendentes das campanhas. */
export async function onContactReply(systemId: string, contactId: string): Promise<string[]> {
  const { data: rows } = await db
    .from("campaign_recipients")
    .update({ replied_at: new Date().toISOString(), next_at: null })
    .eq("system_id", systemId)
    .eq("contact_id", contactId)
    .is("replied_at", null)
    .gte("step", 1)
    .select("campaign_id");
  const ids = [...new Set((rows ?? []).map((r) => r.campaign_id))];
  for (const id of ids) await bump(id, "replied");
  return ids;
}

/**
 * Lead disse que não tem interesse. Só vale para quem recebeu campanha (cliente do suporte não é afetado).
 * Devolve null se o contato não veio de campanha; senão, a resposta pronta da planilha (ou string vazia).
 */
export async function onLeadNoInterest(systemId: string, contactId: string): Promise<string | null> {
  const { data } = await db
    .from("campaign_recipients")
    .select("campaign_id, row_data, campaigns!inner(mapping)")
    .eq("system_id", systemId)
    .eq("contact_id", contactId)
    .gte("step", 1)
    .order("sent_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const camp = data.campaigns as unknown as { mapping: { noInterest?: string | null } };
  await bump(data.campaign_id, "opted_out");
  const col = camp.mapping?.noInterest;
  return (col ? (data.row_data as Record<string, string>)[col] : "") || "";
}

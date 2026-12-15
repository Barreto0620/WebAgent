import type { FastifyInstance } from "fastify";
import { db } from "../lib/supabase";
import { requireSystemRole, requireUser } from "../lib/auth";
import { badRequest, notFound } from "../lib/errors";
import { z } from "zod";
import { startCampaign } from "../services/campaigns";
import { addLeads, leadSchema } from "../services/lead-import";
import { wakeDispatcher } from "../queues";
import { audit } from "../lib/audit";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** Ajustes de envio de um lote (criação e edição) */
const settingsShape = {
  minIntervalS: z.number().int().min(5).max(3600),
  maxIntervalS: z.number().int().min(5).max(3600),
  /** null = sem limite por dia */
  dailyLimit: z.number().int().min(1).max(10000).nullable(),
  windowStart: time,
  windowEnd: time,
  /** false = envia sem horário de término, até acabar */
  windowEnabled: z.boolean().default(true),
  /** Horário de término com leads pendentes: continua no dia seguinte ou encerra o lote */
  onOverflow: z.enum(["continue", "stop"]).default("continue"),
  /** Pausa em blocos: a cada N envios (null = desligada) */
  batchSize: z.number().int().min(1).max(1000).nullable().default(20),
  batchPauseMinS: z.number().int().min(30).max(7200).default(300),
  batchPauseMaxS: z.number().int().min(30).max(7200).default(600),
  typing: z.boolean().default(true),
};

type Settings = z.infer<z.ZodObject<typeof settingsShape>>;

function checkSettings(b: Settings) {
  if (b.maxIntervalS < b.minIntervalS) throw badRequest("Intervalo máximo menor que o mínimo.");
  if (b.windowEnabled && b.windowEnd === b.windowStart) throw badRequest("O horário de término precisa ser diferente do início.");
  if (b.batchPauseMaxS < b.batchPauseMinS) throw badRequest("Pausa máxima menor que a mínima.");
}

function settingsColumns(b: Settings) {
  return {
    min_interval_s: b.minIntervalS,
    max_interval_s: b.maxIntervalS,
    daily_limit: b.dailyLimit,
    window_start: b.windowStart,
    window_end: b.windowEnd,
    window_enabled: b.windowEnabled,
    on_overflow: b.onOverflow,
    batch_size: b.batchSize,
    batch_pause_min_s: b.batchPauseMinS,
    batch_pause_max_s: b.batchPauseMaxS,
    typing: b.typing,
  };
}

const updateSettingsSchema = z.object({
  ...settingsShape,
  name: z.string().trim().min(2).max(80).optional(),
  /** Só vale para lotes que ainda não começaram (rascunho, agendado, pausado) */
  scheduledAt: z.iso.datetime({ offset: true }).nullable().optional(),
});

const leadsCampaignSchema = z.object({
  systemId: z.uuid(),
  name: z.string().trim().min(2).max(80),
  sourceName: z.string().max(200).nullable(),
  sourceUrl: z.url().nullable(),
  mapping: z.record(z.string(), z.unknown()),
  respectDay: z.boolean(),
  followupsEnabled: z.boolean(),
  appendOptout: z.boolean(),
  withMenu: z.boolean().default(true),
  ...settingsShape,
  scheduledAt: z.iso.datetime({ offset: true }).nullable(),
  start: z.boolean(),
  leads: z.array(leadSchema).min(1).max(5000),
});

function slugTag(name: string) {
  return (
    "campanha-" +
    name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 20)
  );
}

async function load(id: string) {
  const { data } = await db.from("campaigns").select("id, system_id, status").eq("id", id).maybeSingle();
  if (!data) throw notFound("Campanha não encontrada.");
  return data;
}

export async function campaignRoutes(app: FastifyInstance) {
  // Cria campanha de leads a partir das linhas da planilha (já mapeadas no painel)
  app.post("/campaigns/leads", { bodyLimit: 20 * 1024 * 1024 }, async (req, reply) => {
    const user = await requireUser(req);
    const b = leadsCampaignSchema.parse(req.body);
    await requireSystemRole(user.id, b.systemId, "supervisor");
    checkSettings(b);

    const { data: c, error } = await db
      .from("campaigns")
      .insert({
        system_id: b.systemId,
        kind: "leads",
        name: b.name,
        message: "",
        source_name: b.sourceName,
        source_url: b.sourceUrl,
        mapping: b.mapping as never,
        respect_day: b.respectDay,
        followups_enabled: b.followupsEnabled,
        append_optout: b.appendOptout,
        with_menu: b.withMenu,
        ...settingsColumns(b),
        scheduled_at: b.scheduledAt,
        created_by: user.id,
        status: "draft",
      })
      .select("id, system_id")
      .single();
    if (error) throw error;

    const result = await addLeads(c, b.leads, slugTag(b.name));
    await db.from("audit_logs").insert({ system_id: b.systemId, actor_id: user.id, action: "campaign.import_leads", entity: "campaign", entity_id: c.id, metadata: result });
    let started = false;
    if (b.start) {
      try {
        const r = await startCampaign(c.id);
        started = true;
        await audit({ systemId: b.systemId, actorId: user.id, action: "campaign.start", entity: "campaign", entityId: c.id, metadata: r });
      } catch (e) {
        return reply.code(201).send({ id: c.id, ...result, started, startError: e instanceof Error ? e.message : "Não iniciou" });
      }
    }
    return reply.code(201).send({ id: c.id, ...result, started });
  });

  // Acrescenta linhas novas (ex.: planilha do link foi atualizada)
  app.post<{ Params: { id: string } }>("/campaigns/:id/leads", { bodyLimit: 20 * 1024 * 1024 }, async (req) => {
    const user = await requireUser(req);
    const c = await load(req.params.id);
    await requireSystemRole(user.id, c.system_id, "supervisor");
    const { leads } = z.object({ leads: z.array(leadSchema).min(1).max(5000) }).parse(req.body);
    const { data: full } = await db.from("campaigns").select("kind, name, status").eq("id", c.id).single();
    if (full?.kind !== "leads") throw badRequest("Esta campanha não é de planilha.");
    if (full.status === "canceled") throw badRequest("Campanha cancelada.");
    const result = await addLeads(c, leads, slugTag(full.name));
    await audit({ systemId: c.system_id, actorId: user.id, action: "campaign.sync_leads", entity: "campaign", entityId: c.id, metadata: result });
    // Se já tinha terminado e entraram novos leads, volta para a fila do número
    if (result.added > 0 && full.status === "completed") {
      await db.from("campaigns").update({ status: "scheduled", finished_at: null }).eq("id", c.id);
      await wakeDispatcher(c.system_id);
    }
    return result;
  });

  // Edita os ajustes de envio de um lote que ainda não terminou (vale a partir do próximo envio)
  app.patch<{ Params: { id: string } }>("/campaigns/:id/settings", async (req) => {
    const user = await requireUser(req);
    const c = await load(req.params.id);
    await requireSystemRole(user.id, c.system_id, "supervisor");
    if (c.status === "completed" || c.status === "canceled") throw badRequest("Este lote já terminou.");
    const b = updateSettingsSchema.parse(req.body);
    checkSettings(b);
    const canReschedule = c.status === "draft" || c.status === "scheduled" || c.status === "paused";
    if (b.scheduledAt !== undefined && !canReschedule) throw badRequest("O início não pode mudar com o lote enviando. Pause antes.");
    const { error } = await db
      .from("campaigns")
      .update({
        ...settingsColumns(b),
        ...(b.name ? { name: b.name } : {}),
        ...(b.scheduledAt !== undefined ? { scheduled_at: b.scheduledAt } : {}),
      })
      .eq("id", c.id);
    if (error) throw badRequest("Não foi possível salvar os ajustes.");
    await db.from("audit_logs").insert({ system_id: c.system_id, actor_id: user.id, action: "campaign.settings", entity: "campaign", entity_id: c.id, metadata: b as never });
    await wakeDispatcher(c.system_id);
    return { ok: true };
  });

  app.post<{ Params: { id: string } }>("/campaigns/:id/start", async (req) => {
    const user = await requireUser(req);
    const c = await load(req.params.id);
    await requireSystemRole(user.id, c.system_id, "supervisor");
    try {
      const r = await startCampaign(c.id);
      await db.from("audit_logs").insert({ system_id: c.system_id, actor_id: user.id, action: "campaign.start", entity: "campaign", entity_id: c.id, metadata: r });
      return r;
    } catch (e) {
      throw badRequest(e instanceof Error ? e.message : "Não foi possível iniciar.");
    }
  });

  app.post<{ Params: { id: string; action: string } }>("/campaigns/:id/:action", async (req) => {
    const user = await requireUser(req);
    const c = await load(req.params.id);
    await requireSystemRole(user.id, c.system_id, "supervisor");
    const action = req.params.action;
    if (action === "pause") {
      if (c.status !== "running" && c.status !== "scheduled") throw badRequest("Só campanhas em andamento podem ser pausadas.");
      await db.from("campaigns").update({ status: "paused" }).eq("id", c.id);
    } else if (action === "resume") {
      if (c.status !== "paused") throw badRequest("A campanha não está pausada.");
      // Volta para a fila: se outro lote estiver enviando, espera ele terminar
      await db.from("campaigns").update({ status: "scheduled" }).eq("id", c.id);
    } else if (action === "cancel") {
      if (c.status === "completed" || c.status === "canceled") throw badRequest("A campanha já terminou.");
      await db.from("campaigns").update({ status: "canceled", finished_at: new Date().toISOString() }).eq("id", c.id);
      await db.from("campaign_recipients").update({ status: "skipped", error: "Campanha cancelada" }).eq("campaign_id", c.id).eq("status", "pending");
      await db.from("campaign_recipients").update({ next_at: null }).eq("campaign_id", c.id).not("next_at", "is", null);
    } else {
      throw notFound();
    }
    await db.from("audit_logs").insert({ system_id: c.system_id, actor_id: user.id, action: `campaign.${action}`, entity: "campaign", entity_id: c.id });
    // O despachante recalcula: pausar/cancelar libera o número para o próximo lote
    await wakeDispatcher(c.system_id);
    return { ok: true };
  });
}

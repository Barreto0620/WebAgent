"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Save, Undo2 } from "lucide-react";
import type { Tables } from "@webagent/shared";
import { updateCampaignSettings } from "@/app/actions/campaigns";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import type { QueueSnapshot } from "../queue-data";
import { SendSettings, sameSendSettings, sendSettingsFromCampaign, toPayload, useNow, validateSendSettings } from "../send-settings";

/** Edita os ajustes de envio de um lote. Vale a partir do próximo envio. */
export function EditSettings({
  campaign,
  timezone,
  queue,
  pending,
  sentToday,
}: {
  campaign: Tables<"campaigns">;
  timezone: string;
  queue: QueueSnapshot;
  pending: number;
  sentToday: number;
}) {
  const original = useMemo(() => sendSettingsFromCampaign(campaign, timezone), [campaign, timezone]);
  const [v, setV] = useState(original);
  const [name, setName] = useState(campaign.name);
  const [saving, start] = useTransition();
  const router = useRouter();
  const now = useNow();

  const running = campaign.status === "running";
  const startDirty = v.startMode !== original.startMode || (v.startMode === "at" && v.startAt !== original.startAt);
  const errors = validateSendSettings(v, timezone, { checkStart: !running && startDirty, nowMs: now });
  const invalid = Object.keys(errors).length > 0 || name.trim().length < 2;
  const dirty = !sameSendSettings(v, original, timezone) || name.trim() !== campaign.name;

  function save() {
    const p = toPayload(v, timezone);
    start(async () => {
      const { scheduledAt, ...rest } = p;
      const r = await updateCampaignSettings(campaign.id, {
        ...rest,
        ...(name.trim() !== campaign.name ? { name: name.trim() } : {}),
        ...(!running && startDirty ? { scheduledAt } : {}),
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success(running ? "Ajustes salvos. Valem a partir do próximo envio." : "Ajustes salvos.");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-5 p-5">
      <Field label="Nome do lote" htmlFor="ed-name">
        <Input id="ed-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
      </Field>
      <SendSettings
        value={v}
        onChange={setV}
        timezone={timezone}
        pendingCount={pending}
        queue={queue}
        self={{ id: campaign.id, running, sentToday, batchCount: campaign.batch_count, started: Boolean(campaign.started_at) }}
        showStart={!running}
        checkStart={startDirty}
        respectDay={campaign.kind === "leads" && campaign.respect_day}
        idPrefix="ed"
      />
      {running && <p className="text-xs text-muted">Para mudar a data de início, pause o lote antes.</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" disabled={!dirty || saving} onClick={() => { setV(original); setName(campaign.name); }}>
          <Undo2 className="size-4" /> Desfazer
        </Button>
        <Button loading={saving} disabled={!dirty || invalid} onClick={save}>
          <Save className="size-4" /> Salvar ajustes
        </Button>
      </div>
    </div>
  );
}

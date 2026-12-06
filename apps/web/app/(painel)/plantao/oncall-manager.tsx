"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowUp, BellRing, Pencil, Plus, Send, Trash2, UserRound } from "lucide-react";
import { ONCALL_REASONS, formatPhone, oncallAlertText, type OnCallReason } from "@webagent/shared";
import { deleteAnalyst, reorderAnalysts, saveAnalyst, saveOnCallSettings, sendTestAlert, setAnalystActive } from "@/app/actions/oncall";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/page-header";
import { Field, Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export interface Analyst {
  id: string;
  name: string;
  phone: string;
  userId: string | null;
  active: boolean;
  position: number;
  createdAt: string;
}

interface Alert {
  id: string;
  analyst_name: string;
  reason: string;
  status: string;
  error: string | null;
  created_at: string;
  conversation_id: string | null;
}

const EMPTY = { name: "", phone: "", userId: "" };

/** Texto com *negrito* do WhatsApp para a prévia. */
function WaText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*[^*\n]+\*)/g).map((p, i) => (p.startsWith("*") && p.endsWith("*") && p.length > 2 ? <b key={i}>{p.slice(1, -1)}</b> : <span key={i}>{p}</span>))}
    </>
  );
}

export function OnCallManager({
  analysts,
  enabled,
  nextId,
  team,
  alerts,
  whatsappConnected,
  timezone,
  systemName,
}: {
  analysts: Analyst[];
  enabled: boolean;
  nextId: string | null;
  team: { id: string; name: string }[];
  alerts: Alert[];
  whatsappConnected: boolean;
  timezone: string;
  systemName: string;
}) {
  const [editing, setEditing] = useState<Analyst | "new" | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, success?: string) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        if (success) toast.success(success);
      } else toast.error(r.error);
    });

  function open(a: Analyst | "new") {
    setEditing(a);
    setForm(a === "new" ? EMPTY : { name: a.name, phone: formatPhone(a.phone), userId: a.userId ?? "" });
  }

  function move(idx: number, dir: -1 | 1) {
    const ids = analysts.map((a) => a.id);
    const j = idx + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[idx], ids[j]] = [ids[j]!, ids[idx]!];
    run(() => reorderAnalysts(ids));
  }

  const next = analysts.find((a) => a.id === nextId);
  const activeCount = analysts.filter((a) => a.active).length;
  const fmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: timezone });

  const preview = oncallAlertText({
    analystName: next?.name ?? "Ana Souza",
    systemName,
    establishment: "Studio B.Y.",
    phone: "5511987652100",
    protocol: "BW-261204-0047",
    reason: "unrecognized",
    lastMessage: "Seja bem-vinda ao Studio B.Y.! ✨ Eu sou a Letícia, responsável pelos agendamentos.",
    link: "https://webagent.bookweb.tech/atendimento?c=…",
  });

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex flex-col gap-6">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="flex items-start gap-3">
              <BellRing className="mt-0.5 size-5 text-primary" aria-hidden />
              <div>
                <p className="font-semibold">Plantão {enabled ? "ativo" : "desligado"}</p>
                <p className="text-sm text-muted">
                  {!enabled
                    ? "Os leads continuam indo para a Fila do painel, mas ninguém é avisado no WhatsApp."
                    : next
                      ? <>Próximo da vez: <b className="text-fg">{next.name}</b> · {formatPhone(next.phone)}</>
                      : "Cadastre ao menos um analista ativo para receber os avisos."}
                </p>
              </div>
            </div>
            <Switch id="oncall-enabled" label="Plantão ativo" checked={enabled} disabled={pending} onChange={(v) => run(() => saveOnCallSettings({ enabled: v }), v ? "Plantão ligado." : "Plantão desligado.")} />
          </div>
          {enabled && !whatsappConnected && (
            <p className="flex items-start gap-2 border-t border-line px-5 py-3 text-sm text-gold">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                O WhatsApp do sistema está desconectado: os avisos não saem até reconectar o número em <Link href="/canais" className="underline">Canais</Link>.
              </span>
            </p>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Analistas"
            description={`${activeCount} ativo(s) no rodízio. Use as setas para mudar a ordem.`}
            action={
              !editing && (
                <Button size="sm" onClick={() => open("new")}>
                  <Plus className="size-4" /> Adicionar analista
                </Button>
              )
            }
          />

          {editing && (
            <form
              className="grid gap-4 border-b border-line p-5 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                start(async () => {
                  const r = await saveAnalyst(editing === "new" ? null : editing.id, { name: form.name, phone: form.phone, userId: form.userId || null });
                  if (r.ok) {
                    toast.success(editing === "new" ? "Analista adicionado." : "Analista atualizado.");
                    setEditing(null);
                  } else toast.error(r.error);
                });
              }}
            >
              <Field label="Nome" htmlFor="an-name">
                <Input id="an-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={80} autoFocus placeholder="Ex.: Ana Souza" />
              </Field>
              <Field label="WhatsApp" htmlFor="an-phone" hint="Com DDD. Ex.: (11) 98888-7777">
                <Input id="an-phone" type="tel" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required maxLength={25} placeholder="(11) 98888-7777" />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Conta no painel (opcional)" htmlFor="an-user" hint="Se escolher, a conversa já aparece em “Meus” para essa pessoa quando ela for avisada.">
                  <select
                    id="an-user"
                    value={form.userId}
                    onChange={(e) => setForm({ ...form, userId: e.target.value })}
                    className="h-10 w-full rounded-lg border border-line bg-bg px-3 text-sm focus:border-primary focus:outline-none"
                  >
                    <option value="">Sem conta vinculada</option>
                    {team.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
                  Cancelar
                </Button>
                <Button type="submit" loading={pending}>
                  Salvar
                </Button>
              </div>
            </form>
          )}

          {analysts.length === 0 ? (
            <div className="p-5">
              <EmptyState icon={<UserRound className="size-6" />} title="Nenhum analista cadastrado">
                Adicione os analistas do suporte. Cada lead que precisar de atendimento humano avisa um deles, em sequência.
              </EmptyState>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {analysts.map((a, i) => {
                const isNext = enabled && a.id === nextId;
                const linked = team.find((t) => t.id === a.userId);
                return (
                  <li key={a.id} className={cn("flex flex-wrap items-center gap-3 px-5 py-3", !a.active && "opacity-60", isNext && "bg-primary/5")}>
                    <span className="w-6 text-center text-sm font-semibold tabular text-muted">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {a.name}
                        {isNext && <Badge tone="success">Próximo da vez</Badge>}
                        {!a.active && <Badge>Fora do rodízio</Badge>}
                      </p>
                      <p className="text-xs text-muted">
                        {formatPhone(a.phone)}
                        {linked && <> · conta: {linked.name}</>}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button size="icon" variant="ghost" aria-label="Subir" disabled={pending || i === 0} onClick={() => move(i, -1)}>
                        <ArrowUp className="size-4" />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Descer" disabled={pending || i === analysts.length - 1} onClick={() => move(i, 1)}>
                        <ArrowDown className="size-4" />
                      </Button>
                      {a.active && !isNext && enabled && (
                        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => saveOnCallSettings({ nextId: a.id }), `${a.name} é o próximo da vez.`)}>
                          Tornar o próximo
                        </Button>
                      )}
                      <Button size="icon" variant="ghost" aria-label="Enviar aviso de teste" title="Enviar aviso de teste" disabled={pending} onClick={() => run(() => sendTestAlert(a.id), `Aviso de teste enviado para ${a.name}.`)}>
                        <Send className="size-4" />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Editar" disabled={pending} onClick={() => open(a)}>
                        <Pencil className="size-4" />
                      </Button>
                      {confirmDel === a.id ? (
                        <>
                          <Button size="sm" variant="danger" disabled={pending} onClick={() => run(() => deleteAnalyst(a.id), "Analista removido.")}>
                            Remover
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmDel(null)}>
                            Cancelar
                          </Button>
                        </>
                      ) : (
                        <Button size="icon" variant="ghost" aria-label="Remover" disabled={pending} onClick={() => setConfirmDel(a.id)}>
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                      <Switch id={`an-active-${a.id}`} label={`${a.name} no rodízio`} checked={a.active} disabled={pending} onChange={(v) => run(() => setAnalystActive(a.id, v))} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Últimos avisos" description="Para quem cada lead foi passado e se o aviso chegou." />
          {alerts.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-muted">Nenhum aviso enviado ainda.</p>
          ) : (
            <ul className="divide-y divide-line">
              {alerts.map((al) => (
                <li key={al.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-sm">
                  <span className="w-24 shrink-0 tabular text-muted">{fmt.format(new Date(al.created_at))}</span>
                  <span className="font-medium">{al.analyst_name}</span>
                  <span className="min-w-0 flex-1 truncate text-muted">{ONCALL_REASONS[al.reason as OnCallReason] ?? al.reason}</span>
                  {al.conversation_id && (
                    <Link href={`/atendimento?c=${al.conversation_id}`} className="text-xs text-primary underline">
                      Ver conversa
                    </Link>
                  )}
                  <Badge tone={al.status === "sent" ? "success" : al.status === "failed" ? "danger" : "neutral"}>
                    {al.status === "sent" ? "Enviado" : al.status === "failed" ? "Falhou" : "Na fila"}
                  </Badge>
                  {al.status === "failed" && al.error && <p className="w-full pl-27 text-xs text-danger">{al.error}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="xl:sticky xl:top-20">
        <CardHeader title="Prévia do aviso" description="O que o analista recebe no WhatsApp (exemplo)." />
        <div className="px-5 pb-5">
          <div className="whitespace-pre-wrap rounded-xl rounded-tl-none border border-line bg-surface-2 p-3 text-[13px] leading-relaxed">
            <WaText text={preview} />
          </div>
        </div>
      </Card>
    </div>
  );
}

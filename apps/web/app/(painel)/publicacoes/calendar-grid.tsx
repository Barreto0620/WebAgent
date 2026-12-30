"use client";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CalendarPlus,
  Check,
  CheckCheck,
  Circle,
  Copy,
  Loader2,
  MoreHorizontal,
  MoveRight,
  Plus,
  X,
} from "lucide-react";
import {
  freePostingTimes,
  postingTimesOn,
  type PostingSlots,
} from "@webagent/shared";
import { duplicatePost, movePost } from "@/app/actions/posts";
import { cn, initials } from "@/lib/utils";
import {
  NEXT_STAGE,
  POST_STAGE,
  POST_STAGES,
  postView,
  type PostStage,
  type PostStatus,
  type PostView,
} from "./shared";
import { useStageChange } from "./stage-control";
import {
  addDays,
  canMove,
  MoveSheet,
  type MoveTarget,
  type SheetMode,
} from "./move-sheet";

export interface CalendarPost {
  id: string;
  caption: string;
  status: PostStatus;
  /** Horário (HH:mm) no fuso do sistema da publicação */
  time: string | null;
  system: { id: string; name: string; color: string };
  /** A pessoa pode mover, duplicar e confirmar (papel no sistema desta publicação) */
  manage: boolean;
  view: PostView;
  /** "Concluída por Ana · 15/12 às 09:12" */
  confirmed: string | null;
  /** Quem criou (null enquanto a cópia ainda está sendo criada) */
  author: string | null;
}

/** Horários fixos de cada sistema mostrado */
export interface SlotSystem {
  id: string;
  name: string;
  color: string;
  manage: boolean;
  slots: PostingSlots | null;
}

/** Horário de postagem que ainda está sem conteúdo */
interface EmptySlot {
  time: string;
  system: SlotSystem;
}

type Row =
  | { kind: "post"; time: string; post: CalendarPost }
  | { kind: "empty"; time: string; slot: EmptySlot };

const slotHref = (key: string, s: EmptySlot) =>
  `/publicacoes/nova?data=${key}&hora=${s.time}&sistema=${s.system.id}`;

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MIME = "application/x-webagent-post";

const cellLabel = new Intl.DateTimeFormat("pt-BR", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const listWeekday = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  timeZone: "UTC",
});
const pad = (n: number) => String(n).padStart(2, "0");

/** Visual de uma etapa confirmada à mão, antes de o servidor responder. */
const manualView = (status: PostStatus, stage: PostStage) =>
  postView({
    status,
    programmed_at: stage === "todo" ? null : "agora",
    completed_at: stage === "done" ? "agora" : null,
  });

export function CalendarGrid({
  year,
  month,
  today,
  manage,
  multi,
  newQuery,
  slotSystems,
  byDay: initial,
}: {
  year: number;
  month: number;
  /** AAAA-MM-DD no fuso do sistema */
  today: string;
  /** Pode criar publicação em pelo menos um dos sistemas mostrados */
  manage: boolean;
  /** Vários sistemas na tela: cada item mostra de qual é */
  multi: boolean;
  /** Complemento do link de criação ("&sistema=…") quando o destino não é o sistema ativo */
  newQuery: string;
  slotSystems: SlotSystem[];
  byDay: Record<string, CalendarPost[]>;
}) {
  const router = useRouter();
  const [byDay, setByDay] = useState(initial);
  const [dragging, setDragging] = useState<{
    id: string;
    from: string;
    status: PostStatus;
  } | null>(null);
  /** Alt/Option durante o arrasto (ou item que não pode mudar de dia) = duplicar */
  const [copying, setCopying] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<
    (MoveTarget & { mode?: SheetMode }) | null
  >(null);
  /** Lista (celular): por padrão só dias com conteúdo + hoje */
  const [allDays, setAllDays] = useState(false);
  /** Situação mostrada (null = todas; "empty" = só horários sem conteúdo) */
  const [stage, setStage] = useState<PostStage | "empty" | null>(null);
  const [, start] = useTransition();
  const { pending: confirming, change: changeStage } = useStageChange(
    (id, to) =>
      setByDay((m) =>
        Object.fromEntries(
          Object.entries(m).map(([k, list]) => [
            k,
            list.map((p) =>
              p.id === id
                ? { ...p, view: manualView(p.status, to), confirmed: null }
                : p,
            ),
          ]),
        ),
      ),
  );

  // Servidor mandou dados novos (refresh/troca de mês): descarta o estado otimista
  useEffect(() => setByDay(initial), [initial]);

  const lead = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);

  /** Mover: agendadas não voltam para dias passados (o horário exato o servidor confere). Duplicar: qualquer dia. */
  function canDrop(key: string, copy: boolean) {
    if (!dragging) return false;
    if (copy) return true;
    if (key === dragging.from) return false;
    return dragging.status === "draft" || key >= today;
  }

  function duplicate(id: string, from: string, to: string) {
    const post = byDay[from]?.find((p) => p.id === id);
    if (!post) return;
    const tmp: CalendarPost = {
      ...post,
      id: `tmp-${crypto.randomUUID()}`,
      status: "draft",
      view: manualView("draft", "todo"),
      confirmed: null,
      author: null,
    };
    setByDay((m) => ({ ...m, [to]: [...(m[to] ?? []), tmp] }));
    start(async () => {
      const r = await duplicatePost(id, to);
      if (!r.ok) {
        setByDay((m) => ({
          ...m,
          [to]: (m[to] ?? []).filter((p) => p.id !== tmp.id),
        }));
        toast.error(r.error);
        return;
      }
      toast.success("Cópia criada como rascunho.", {
        description: `Em ${cellLabel.format(new Date(`${to}T12:00:00Z`))}.`,
        action: {
          label: "Abrir",
          onClick: () => router.push(`/publicacoes/${r.id}`),
        },
      });
      router.refresh();
    });
  }

  function confirmSheet(target: MoveTarget, to: string, mode: SheetMode) {
    if (mode === "duplicate") duplicate(target.id, target.from, to);
    else move(target.id, target.from, to);
  }

  function move(id: string, from: string, to: string) {
    const post = byDay[from]?.find((p) => p.id === id);
    if (!post) return;
    const snapshot = byDay;
    // Mudou o dia depois de programar por fora: o banco pede nova confirmação
    const reopen = post.view.manual && post.view.stage === "programmed";
    const moved = reopen
      ? { ...post, view: manualView(post.status, "todo"), confirmed: null }
      : post;
    setByDay((m) => ({
      ...m,
      [from]: (m[from] ?? []).filter((p) => p.id !== id),
      [to]: [...(m[to] ?? []), moved],
    }));
    setMovingId(id);
    start(async () => {
      const r = await movePost(id, to);
      setMovingId(null);
      if (!r.ok) {
        setByDay(snapshot);
        toast.error(r.error);
        return;
      }
      toast.success(
        post.status === "scheduled"
          ? "Publicação remarcada."
          : "Conteúdo movido.",
        {
          description: `Agora em ${cellLabel.format(new Date(`${to}T12:00:00Z`))}.${reopen ? " Reprograme e confirme de novo." : ""}`,
        },
      );
      router.refresh();
    });
  }

  const itemsOf = (key: string) =>
    (byDay[key] ?? []).filter((p) => !stage || p.view.stage === stage);
  const monthDays = Array.from(
    { length: daysInMonth },
    (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`,
  );
  /** Horários fixos ainda sem conteúdo. Só de hoje em diante: o que passou não tem mais o que preencher. */
  const emptyOf = (key: string): EmptySlot[] =>
    key < today
      ? []
      : slotSystems.flatMap((system) =>
          system.slots
            ? freePostingTimes(
                postingTimesOn(system.slots, key),
                (byDay[key] ?? [])
                  .filter(
                    (p) => p.system.id === system.id && p.status !== "canceled",
                  )
                  .map((p) => p.time ?? ""),
              ).map((time) => ({ time, system }))
            : [],
        );
  const shownEmpty = (key: string) =>
    !stage || stage === "empty" ? emptyOf(key) : [];
  /** Publicações e horários vazios do dia, na ordem do relógio */
  const rowsOf = (key: string): Row[] =>
    [
      ...itemsOf(key).map((post): Row => ({
        kind: "post",
        time: post.time ?? "99",
        post,
      })),
      ...shownEmpty(key).map((slot): Row => ({
        kind: "empty",
        time: slot.time,
        slot,
      })),
    ].sort((a, b) => a.time.localeCompare(b.time));
  const slotsPerDay = slotSystems.reduce(
    (n, s) => n + (s.slots?.times.length ?? 0),
    0,
  );
  /** Linhas por dia antes do "+N mais": cabe a grade de horários inteira, até 6 */
  const maxRows = Math.min(6, Math.max(3, slotsPerDay));

  // Celular: além dos dias com conteúdo, os próximos 7 que ainda têm horário vazio
  const soon = addDays(today, 7);
  const listDays = allDays
    ? monthDays
    : monthDays.filter(
        (k) =>
          itemsOf(k).length > 0 ||
          (k === today && !stage) ||
          ((stage === "empty" || k <= soon) && shownEmpty(k).length > 0),
      );

  const monthPosts = monthDays.flatMap((k) => byDay[k] ?? []);
  const emptyCount = monthDays.reduce((n, k) => n + emptyOf(k).length, 0);
  const tabs: {
    key: PostStage | "empty" | null;
    label: string;
    count: number;
  }[] = [
    { key: null, label: "Todas", count: monthPosts.length },
    ...POST_STAGES.map((k) => ({
      key: k,
      label: POST_STAGE[k].plural as string,
      count: monthPosts.filter((p) => p.view.stage === k).length,
    })),
    ...(slotsPerDay || stage === "empty"
      ? [{ key: "empty" as const, label: "Sem conteúdo", count: emptyCount }]
      : []),
  ];
  const openSheet = (p: CalendarPost, from: string, mode?: SheetMode) =>
    setSheet({ id: p.id, caption: p.caption, status: p.status, from, mode });

  return (
    <>
      <div
        role="group"
        aria-label="Filtrar por situação"
        className="flex gap-1 overflow-x-auto border-b border-line px-3 py-2 sm:px-4"
      >
        {tabs.map((t) => (
          <button
            key={t.label}
            type="button"
            aria-pressed={stage === t.key}
            onClick={() => setStage(t.key)}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold transition-colors sm:h-8",
              stage === t.key
                ? "bg-primary/12 text-primary"
                : "text-muted hover:bg-surface-2 hover:text-fg",
            )}
          >
            {t.label} <span className="text-xs tabular">{t.count}</span>
          </button>
        ))}
      </div>
      {stage === "empty" && emptyCount === 0 && (
        <p className="border-b border-line px-5 py-3 text-sm text-muted">
          Nenhum horário vazio neste mês, de hoje em diante.
        </p>
      )}
      {stage &&
        stage !== "empty" &&
        monthPosts.length > 0 &&
        !tabs.find((t) => t.key === stage)?.count && (
          <p className="border-b border-line px-5 py-3 text-sm text-muted">
            Nenhuma publicação em “{POST_STAGE[stage].plural}” neste mês.
          </p>
        )}

      {/* Celular: agenda em lista, com alvos de toque grandes */}
      <div className="sm:hidden">
        <ul className="divide-y divide-line">
          {listDays.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-muted">
              {stage ? "Nada nesta situação." : "Nada neste mês ainda."}
            </li>
          )}
          {listDays.map((key) => {
            const items = itemsOf(key);
            const empties = shownEmpty(key);
            const date = new Date(`${key}T12:00:00Z`);
            const isPast = key < today;
            return (
              <li
                key={key}
                className={cn("flex gap-3 px-4 py-3", isPast && "opacity-70")}
              >
                <div className="flex w-11 shrink-0 flex-col items-center pt-0.5">
                  <span className="text-[10px] font-semibold text-muted uppercase">
                    {listWeekday.format(date).replace(".", "")}
                  </span>
                  <span
                    className={cn(
                      "grid size-8 place-items-center rounded-full font-display text-base font-bold tabular",
                      key === today && "bg-primary text-on-primary",
                    )}
                  >
                    {Number(key.slice(8))}
                  </span>
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  {items.map((p) => {
                    const temp = p.id.startsWith("tmp-");
                    const busy = temp || movingId === p.id;
                    const next = p.view.manual
                      ? NEXT_STAGE[p.view.stage]
                      : null;
                    return (
                      <div
                        key={p.id}
                        className="overflow-hidden rounded-lg border border-line bg-surface-2/50"
                        style={
                          multi
                            ? { borderLeft: `3px solid ${p.system.color}` }
                            : undefined
                        }
                        aria-busy={busy || undefined}
                      >
                        <div className="flex items-stretch gap-1">
                          <Link
                            href={temp ? "#" : `/publicacoes/${p.id}`}
                            className="flex min-h-12 min-w-0 flex-1 flex-col justify-center px-3 py-2"
                          >
                            <span className="flex items-center gap-1.5 text-[11px] text-muted">
                              {busy ? (
                                <Loader2 className="size-3 animate-spin text-primary" />
                              ) : (
                                <span
                                  className={cn(
                                    "size-1.5 shrink-0 rounded-full",
                                    p.view.dot,
                                  )}
                                />
                              )}
                              <span className="min-w-0 truncate">
                                {multi && (
                                  <b className="font-semibold text-fg">
                                    {p.system.name} ·{" "}
                                  </b>
                                )}
                                {temp ? "Copiando…" : p.view.label}
                                {p.time && ` · ${p.time}`}
                                {p.author && ` · por ${p.author}`}
                              </span>
                            </span>
                            <span className="truncate text-sm">
                              {p.caption || "Sem legenda"}
                            </span>
                          </Link>
                          {p.manage && !busy && (
                            <button
                              type="button"
                              onClick={() => openSheet(p, key)}
                              className="grid w-11 shrink-0 place-items-center text-muted hover:bg-surface-3 hover:text-fg"
                              aria-label={`Mover ou duplicar “${p.caption || "Sem legenda"}”`}
                            >
                              <MoreHorizontal className="size-5" />
                            </button>
                          )}
                        </div>
                        {p.manage && next && !busy && (
                          <button
                            type="button"
                            disabled={confirming}
                            onClick={() =>
                              changeStage(p.id, p.view.stage, next.to)
                            }
                            className="flex min-h-11 w-full items-center justify-center gap-1.5 border-t border-line text-[13px] font-semibold text-primary hover:bg-surface-3 disabled:opacity-60"
                          >
                            {next.to === "done" ? (
                              <CheckCheck className="size-4" aria-hidden />
                            ) : (
                              <Check className="size-4" aria-hidden />
                            )}
                            {next.label}
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {empties.length > 0 && (
                    <ul
                      className="flex flex-wrap gap-1.5"
                      aria-label="Horários sem conteúdo"
                    >
                      {empties.map((s) => {
                        const body = (
                          <>
                            <X
                              className="size-4 shrink-0 text-gold"
                              aria-hidden
                            />
                            <span className="tabular">{s.time}</span>
                            {multi && (
                              <span
                                className="size-2 rounded-sm"
                                style={{ background: s.system.color }}
                                aria-hidden
                              />
                            )}
                          </>
                        );
                        const style =
                          "inline-flex h-11 items-center gap-1.5 rounded-lg border border-dashed border-gold/50 px-3 text-[13px] font-semibold";
                        const name = `${multi ? `${s.system.name}, ` : ""}${s.time}: falta conteúdo`;
                        return (
                          <li key={`${s.system.id}-${s.time}`}>
                            {s.system.manage ? (
                              <Link
                                href={slotHref(key, s)}
                                className={cn(style, "hover:bg-gold/10")}
                                aria-label={`${name}. Adicionar`}
                              >
                                {body}
                              </Link>
                            ) : (
                              <span
                                className={style}
                                role="img"
                                aria-label={name}
                              >
                                {body}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {manage && (
                    <Link
                      href={`/publicacoes/nova?data=${key}${newQuery}`}
                      className={cn(
                        "inline-flex min-h-10 items-center gap-1.5 self-start rounded-lg px-2 text-xs font-semibold text-primary hover:bg-surface-2",
                        items.length === 0 && "min-h-8",
                      )}
                    >
                      <CalendarPlus className="size-4" />{" "}
                      {items.length ? "Adicionar outro" : "Adicionar conteúdo"}
                    </Link>
                  )}
                  {!manage && items.length === 0 && empties.length === 0 && (
                    <span className="pt-2 text-xs text-muted">
                      Nada neste dia.
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          onClick={() => setAllDays((v) => !v)}
          className="w-full border-t border-line px-4 py-3 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-fg"
        >
          {allDays
            ? "Mostrar só dias com conteúdo"
            : "Mostrar todos os dias do mês"}
        </button>
      </div>

      <div className="hidden overflow-x-auto sm:block">
        <div className="grid min-w-[560px] grid-cols-7 text-xs">
          {WEEKDAYS.map((d) => (
            <div
              key={d}
              className="border-b border-line px-2 py-2 text-center font-semibold text-muted"
            >
              {d}
            </div>
          ))}
          {cells.map((d, i) => {
            const key = d ? `${year}-${pad(month)}-${pad(d)}` : `x${i}`;
            const rows = d ? rowsOf(key) : [];
            const isPast = Boolean(d) && key < today;
            const droppable = Boolean(d) && canDrop(key, copying);
            const blocked = Boolean(
              d && dragging && key !== dragging.from && !droppable,
            );
            // "+1 mais" ocuparia o lugar da própria linha: só recolhe a partir de 2
            const collapsible = rows.length > maxRows + 1;
            const visible =
              expanded === key || !collapsible ? rows : rows.slice(0, maxRows);
            return (
              <div
                key={key}
                onDragOver={(e) => {
                  if (!dragging || !d) return;
                  const copy = e.altKey || !canMove(dragging.status);
                  if (copy !== copying) setCopying(copy);
                  if (!canDrop(key, copy)) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = copy ? "copy" : "move";
                  if (over !== key) setOver(key);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                    setOver((o) => (o === key ? null : o));
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  const id = e.dataTransfer.getData(MIME);
                  const copy =
                    Boolean(dragging) &&
                    (e.altKey || !canMove(dragging!.status));
                  if (dragging && id === dragging.id && canDrop(key, copy)) {
                    if (copy) duplicate(id, dragging.from, key);
                    else move(id, dragging.from, key);
                  }
                  setDragging(null);
                  setCopying(false);
                }}
                className={cn(
                  "group relative min-h-24 border-r border-b border-line p-1.5 transition-colors",
                  !d && "bg-surface-2/40",
                  isPast && "bg-surface-2/20",
                  d && manage && !dragging && "hover:bg-surface-2/60",
                  over === key &&
                    (copying
                      ? "bg-sky-500/10 ring-2 ring-sky-500 ring-inset"
                      : "bg-primary/10 ring-2 ring-primary ring-inset"),
                  blocked && "opacity-50",
                  (i + 1) % 7 === 0 && "border-r-0",
                )}
              >
                {d && (
                  <>
                    {manage && (
                      <Link
                        href={`/publicacoes/nova?data=${key}${newQuery}`}
                        draggable={false}
                        className="absolute inset-0 z-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                        aria-label={`Nova publicação em ${cellLabel.format(new Date(`${key}T12:00:00Z`))}`}
                        title="Adicionar conteúdo neste dia"
                      />
                    )}
                    <div className="pointer-events-none relative z-10 mb-1 flex items-center justify-between">
                      <span
                        className={cn(
                          "inline-grid size-6 place-items-center rounded-full text-[11px] tabular",
                          key === today
                            ? "bg-primary font-bold text-on-primary"
                            : isPast
                              ? "text-muted/60"
                              : "text-muted",
                        )}
                      >
                        {d}
                      </span>
                      {over === key && dragging && (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold",
                            copying
                              ? "bg-sky-500 text-white"
                              : "bg-primary text-on-primary",
                          )}
                        >
                          {copying ? (
                            <Copy className="size-3" />
                          ) : (
                            <MoveRight className="size-3" />
                          )}{" "}
                          {copying ? "Duplicar" : "Mover"}
                        </span>
                      )}
                      {manage && !dragging && (
                        <span
                          className="grid size-5 place-items-center rounded-md bg-primary text-on-primary opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
                          aria-hidden
                        >
                          <Plus className="size-3.5" />
                        </span>
                      )}
                    </div>
                    <ul className="relative z-10 flex flex-col gap-1">
                      {visible.map((row) => {
                        if (row.kind === "empty")
                          return (
                            <EmptyRow
                              key={`${row.slot.system.id}-${row.time}`}
                              day={key}
                              slot={row.slot}
                              multi={multi}
                            />
                          );
                        const p = row.post;
                        const temp = p.id.startsWith("tmp-");
                        const busy = temp || movingId === p.id;
                        const draggable = p.manage && !busy;
                        const next =
                          draggable && p.view.manual
                            ? NEXT_STAGE[p.view.stage]
                            : null;
                        const StageIcon =
                          p.view.stage === "done"
                            ? CheckCheck
                            : p.view.stage === "programmed"
                              ? Check
                              : Circle;
                        const stageColor =
                          p.view.tone === "danger"
                            ? "text-danger"
                            : p.view.stage === "done"
                              ? "text-primary"
                              : p.view.stage === "programmed"
                                ? "text-sky-500"
                                : "text-muted";
                        const movable = draggable && canMove(p.status);
                        if (temp)
                          return (
                            <li
                              key={p.id}
                              className="flex items-center gap-1 truncate rounded border border-dashed border-sky-500/60 bg-sky-500/10 px-1.5 py-0.5 text-[11px]"
                              aria-busy
                            >
                              <Loader2 className="size-2.5 shrink-0 animate-spin text-sky-500" />
                              <span className="truncate">
                                Copiando… {p.caption || "Sem legenda"}
                              </span>
                            </li>
                          );
                        return (
                          <li key={p.id} className="group/item relative">
                            <Link
                              href={`/publicacoes/${p.id}`}
                              draggable={draggable}
                              onDragStart={(e) => {
                                if (!draggable) return e.preventDefault();
                                e.dataTransfer.setData(MIME, p.id);
                                e.dataTransfer.effectAllowed = movable
                                  ? "copyMove"
                                  : "copy";
                                setCopying(e.altKey || !movable);
                                setDragging({
                                  id: p.id,
                                  from: key,
                                  status: p.status,
                                });
                              }}
                              onClick={(e) => {
                                // Toque (celular/tablet): arrastar não é confiável, abre "Mover ou duplicar"
                                if (
                                  draggable &&
                                  window.matchMedia("(pointer: coarse)").matches
                                ) {
                                  e.preventDefault();
                                  openSheet(p, key);
                                }
                              }}
                              onDragEnd={() => {
                                setDragging(null);
                                setOver(null);
                                setCopying(false);
                              }}
                              className={cn(
                                "flex min-h-6 items-center gap-1 truncate rounded bg-surface-2 py-0.5 pr-1.5 pl-6 text-[11px] hover:bg-surface-3",
                                draggable &&
                                  "pointer-fine:group-hover/item:pr-6",
                                draggable &&
                                  "cursor-grab active:cursor-grabbing",
                                dragging?.id === p.id &&
                                  !copying &&
                                  "opacity-40",
                              )}
                              style={
                                multi
                                  ? {
                                      boxShadow: `inset 3px 0 0 ${p.system.color}`,
                                    }
                                  : undefined
                              }
                              title={`${multi ? `${p.system.name} · ` : ""}${p.confirmed ?? p.view.label} · ${p.caption || "Sem legenda"}${p.author ? ` · criada por ${p.author}` : ""}${draggable ? (movable ? " — arraste para mover (solte segurando Alt para duplicar)" : " — arraste para duplicar") : ""}`}
                            >
                              {/* relative: prende o texto sr-only (absoluto) no corte; sem isso, legenda longa alarga a grade */}
                              <span
                                className={cn(
                                  "relative min-w-0 flex-1 truncate",
                                  p.view.stage === "done" && "text-muted",
                                )}
                              >
                                {p.time} {p.caption || "Sem legenda"}
                                <span className="sr-only">
                                  {" "}
                                  ({multi ? `${p.system.name}, ` : ""}
                                  {p.view.label})
                                </span>
                              </span>
                              {p.author && (
                                <span
                                  className="shrink-0 rounded bg-surface px-1 text-[9px] leading-4 font-bold text-muted"
                                  aria-label={`por ${p.author}`}
                                >
                                  {initials(p.author)}
                                </span>
                              )}
                            </Link>
                            {next ? (
                              <button
                                type="button"
                                disabled={confirming}
                                onClick={() =>
                                  changeStage(p.id, p.view.stage, next.to)
                                }
                                className={cn(
                                  "absolute top-0 left-1 grid h-6 w-5 place-items-center rounded hover:text-primary disabled:opacity-60",
                                  stageColor,
                                )}
                                aria-label={`${next.label} de “${p.caption || "Sem legenda"}”`}
                                title={`${p.view.label}. Clique para ${next.label.toLowerCase()}`}
                              >
                                <StageIcon className="size-3.5" aria-hidden />
                              </button>
                            ) : (
                              <span
                                className={cn(
                                  "pointer-events-none absolute top-0 left-1 grid h-6 w-5 place-items-center",
                                  stageColor,
                                )}
                                aria-hidden
                              >
                                {busy ? (
                                  <Loader2 className="size-3 animate-spin text-primary" />
                                ) : (
                                  <StageIcon className="size-3.5" />
                                )}
                              </span>
                            )}
                            {draggable && (
                              <button
                                type="button"
                                onClick={() => openSheet(p, key, "duplicate")}
                                className="absolute top-1/2 right-0.5 hidden size-5 -translate-y-1/2 place-items-center rounded text-muted hover:bg-surface hover:text-fg focus-visible:grid pointer-fine:group-hover/item:grid"
                                aria-label={`Duplicar “${p.caption || "Sem legenda"}” para outro dia`}
                                title="Duplicar para outro dia"
                              >
                                <Copy className="size-3" />
                              </button>
                            )}
                          </li>
                        );
                      })}
                      {collapsible && (
                        <li>
                          <button
                            type="button"
                            onClick={() =>
                              setExpanded((x) => (x === key ? null : key))
                            }
                            className="rounded px-1 text-[10px] font-semibold text-muted hover:text-fg"
                          >
                            {expanded === key
                              ? "Mostrar menos"
                              : `+${rows.length - maxRows} mais`}
                          </button>
                        </li>
                      )}
                    </ul>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {sheet && (
        <MoveSheet
          target={sheet}
          today={today}
          time={
            byDay[sheet.from]?.find((p) => p.id === sheet.id)?.time ?? undefined
          }
          initialMode={sheet.mode}
          onClose={() => setSheet(null)}
          onConfirm={(to, mode) => {
            confirmSheet(sheet, to, mode);
            setSheet(null);
          }}
        />
      )}
    </>
  );
}

/** Horário fixo sem conteúdo: tracejado com X em âmbar (falta algo, não é erro). Clique cria já com dia e hora. */
function EmptyRow({
  day,
  slot,
  multi,
}: {
  day: string;
  slot: EmptySlot;
  multi: boolean;
}) {
  const { system, time } = slot;
  const where = `${multi ? `${system.name}, ` : ""}${cellLabel.format(new Date(`${day}T12:00:00Z`))} às ${time}`;
  const style = multi
    ? { boxShadow: `inset 3px 0 0 ${system.color}` }
    : undefined;
  const base =
    "flex min-h-6 items-center gap-1 rounded border border-dashed border-gold/45 py-0.5 pr-1.5 pl-[5px] text-[11px] text-muted";
  const body = (
    <>
      <X className="size-3.5 shrink-0 text-gold" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        {time} {system.manage ? "Adicionar" : "Vazio"}
      </span>
    </>
  );
  return (
    <li>
      {system.manage ? (
        <Link
          href={slotHref(day, slot)}
          draggable={false}
          className={cn(
            base,
            "transition-colors hover:border-gold hover:bg-gold/10 hover:text-fg",
          )}
          style={style}
          title={`Falta conteúdo: ${where}. Clique para adicionar`}
          aria-label={`Falta conteúdo: ${where}. Adicionar`}
        >
          {body}
        </Link>
      ) : (
        <span className={base} style={style} title={`Falta conteúdo: ${where}`}>
          {body}
        </span>
      )}
    </li>
  );
}

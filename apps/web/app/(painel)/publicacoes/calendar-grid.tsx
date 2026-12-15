"use client";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CalendarPlus,
  Copy,
  Loader2,
  MoreHorizontal,
  MoveRight,
  Plus,
} from "lucide-react";
import { duplicatePost, movePost } from "@/app/actions/posts";
import { cn, initials } from "@/lib/utils";
import { POST_STATUS, type PostStatus } from "./shared";
import {
  canMove,
  MoveSheet,
  type MoveTarget,
  type SheetMode,
} from "./move-sheet";

export interface CalendarPost {
  id: string;
  caption: string;
  status: PostStatus;
  scheduled_at: string | null;
  /** Quem criou (null enquanto a cópia ainda está sendo criada) */
  author: string | null;
}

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

export function CalendarGrid({
  year,
  month,
  today,
  timezone,
  manage,
  byDay: initial,
}: {
  year: number;
  month: number;
  /** AAAA-MM-DD no fuso do sistema */
  today: string;
  timezone: string;
  manage: boolean;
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
  const [, start] = useTransition();

  // Servidor mandou dados novos (refresh/troca de mês): descarta o estado otimista
  useEffect(() => setByDay(initial), [initial]);

  const timeFmt = new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  });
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
    setByDay((m) => ({
      ...m,
      [from]: (m[from] ?? []).filter((p) => p.id !== id),
      [to]: [...(m[to] ?? []), post],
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
          description: `Agora em ${cellLabel.format(new Date(`${to}T12:00:00Z`))}.`,
        },
      );
      router.refresh();
    });
  }

  const monthDays = Array.from(
    { length: daysInMonth },
    (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`,
  );
  const listDays = allDays
    ? monthDays
    : monthDays.filter((k) => (byDay[k]?.length ?? 0) > 0 || k === today);

  return (
    <>
      {/* Celular: agenda em lista, com alvos de toque grandes */}
      <div className="sm:hidden">
        <ul className="divide-y divide-line">
          {listDays.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-muted">
              Nada neste mês ainda.
            </li>
          )}
          {listDays.map((key) => {
            const items = byDay[key] ?? [];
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
                    const st = POST_STATUS[p.status];
                    const temp = p.id.startsWith("tmp-");
                    const busy = temp || movingId === p.id;
                    return (
                      <div
                        key={p.id}
                        className="flex items-stretch gap-1 rounded-lg border border-line bg-surface-2/50"
                        aria-busy={busy || undefined}
                      >
                        <Link
                          href={temp ? "#" : `/publicacoes/${p.id}`}
                          className="flex min-h-12 min-w-0 flex-1 flex-col justify-center px-3 py-2"
                        >
                          <span className="flex items-center gap-1.5 text-[11px] text-muted">
                            {busy ? (
                              <Loader2 className="size-3 animate-spin text-primary" />
                            ) : (
                              <span
                                className={cn("size-1.5 rounded-full", st.dot)}
                              />
                            )}
                            {temp ? "Copiando…" : st.label}
                            {p.scheduled_at &&
                              ` · ${timeFmt.format(new Date(p.scheduled_at))}`}
                            {p.author && ` · por ${p.author}`}
                          </span>
                          <span className="truncate text-sm">
                            {p.caption || "Sem legenda"}
                          </span>
                        </Link>
                        {manage && !busy && (
                          <button
                            type="button"
                            onClick={() =>
                              setSheet({
                                id: p.id,
                                caption: p.caption,
                                status: p.status,
                                from: key,
                              })
                            }
                            className="grid w-11 shrink-0 place-items-center rounded-r-lg text-muted hover:bg-surface-3 hover:text-fg"
                            aria-label={`Mover ou duplicar “${p.caption || "Sem legenda"}”`}
                          >
                            <MoreHorizontal className="size-5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {manage && (
                    <Link
                      href={`/publicacoes/nova?data=${key}`}
                      className={cn(
                        "inline-flex min-h-10 items-center gap-1.5 self-start rounded-lg px-2 text-xs font-semibold text-primary hover:bg-surface-2",
                        items.length === 0 && "min-h-8",
                      )}
                    >
                      <CalendarPlus className="size-4" />{" "}
                      {items.length ? "Adicionar outro" : "Adicionar conteúdo"}
                    </Link>
                  )}
                  {!manage && items.length === 0 && (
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
            const items = d ? (byDay[key] ?? []) : [];
            const isPast = Boolean(d) && key < today;
            const droppable = Boolean(d) && canDrop(key, copying);
            const blocked = Boolean(
              d && dragging && key !== dragging.from && !droppable,
            );
            const visible = expanded === key ? items : items.slice(0, 3);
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
                        href={`/publicacoes/nova?data=${key}`}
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
                      {visible.map((p) => {
                        const st = POST_STATUS[p.status];
                        const temp = p.id.startsWith("tmp-");
                        const busy = temp || movingId === p.id;
                        const draggable = manage && !busy;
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
                                  setSheet({
                                    id: p.id,
                                    caption: p.caption,
                                    status: p.status,
                                    from: key,
                                  });
                                }
                              }}
                              onDragEnd={() => {
                                setDragging(null);
                                setOver(null);
                                setCopying(false);
                              }}
                              className={cn(
                                "flex items-center gap-1 truncate rounded bg-surface-2 px-1.5 py-0.5 text-[11px] hover:bg-surface-3",
                                draggable &&
                                  "pointer-fine:group-hover/item:pr-6",
                                draggable &&
                                  "cursor-grab active:cursor-grabbing",
                                dragging?.id === p.id &&
                                  !copying &&
                                  "opacity-40",
                              )}
                              title={`${st.label} · ${p.caption || "Sem legenda"}${p.author ? ` · por ${p.author}` : ""}${draggable ? (movable ? " — arraste para mover (solte segurando Alt para duplicar)" : " — arraste para duplicar") : ""}`}
                            >
                              {busy ? (
                                <Loader2 className="size-2.5 shrink-0 animate-spin text-primary" />
                              ) : (
                                <span
                                  className={cn(
                                    "size-1.5 shrink-0 rounded-full",
                                    st.dot,
                                  )}
                                />
                              )}
                              <span className="min-w-0 flex-1 truncate">
                                {p.scheduled_at
                                  ? timeFmt.format(new Date(p.scheduled_at))
                                  : ""}{" "}
                                {p.caption || "Sem legenda"}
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
                            {draggable && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSheet({
                                    id: p.id,
                                    caption: p.caption,
                                    status: p.status,
                                    from: key,
                                    mode: "duplicate",
                                  })
                                }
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
                      {items.length > 3 && (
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
                              : `+${items.length - 3} mais`}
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
          time={(() => {
            const at = byDay[sheet.from]?.find(
              (p) => p.id === sheet.id,
            )?.scheduled_at;
            return at ? timeFmt.format(new Date(at)) : undefined;
          })()}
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

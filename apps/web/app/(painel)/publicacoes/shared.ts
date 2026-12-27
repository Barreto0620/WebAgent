import { zonedParts } from "@webagent/shared";

export const POST_STATUS = {
  draft: { label: "Rascunho", tone: "neutral" as const, dot: "bg-muted" },
  scheduled: { label: "Agendada", tone: "info" as const, dot: "bg-sky-500" },
  publishing: { label: "Publicando", tone: "warning" as const, dot: "bg-gold" },
  published: { label: "Publicada", tone: "success" as const, dot: "bg-primary" },
  partial: { label: "Parcial", tone: "warning" as const, dot: "bg-gold" },
  failed: { label: "Falhou", tone: "danger" as const, dot: "bg-danger" },
  canceled: { label: "Cancelada", tone: "neutral" as const, dot: "bg-muted" },
};
export type PostStatus = keyof typeof POST_STATUS;

/** Em que pé está a publicação, somando a postagem automática e a confirmação manual. */
export type PostStage = "todo" | "programmed" | "done";
export const POST_STAGES: PostStage[] = ["todo", "programmed", "done"];
export const POST_STAGE = {
  todo: { label: "A fazer", plural: "A fazer", dot: "bg-muted" },
  programmed: { label: "Programada", plural: "Programadas", dot: "bg-sky-500" },
  done: { label: "Concluída", plural: "Concluídas", dot: "bg-primary" },
} as const;

/** Botão que leva cada etapa à seguinte. */
export const NEXT_STAGE: Record<PostStage, { to: PostStage; label: string } | null> = {
  todo: { to: "programmed", label: "Confirmar programação" },
  programmed: { to: "done", label: "Confirmar conclusão" },
  done: null,
};

export interface PostView {
  stage: PostStage;
  /** A etapa é confirmada por uma pessoa (false = vem da postagem automática) */
  manual: boolean;
  label: string;
  tone: "neutral" | "info" | "warning" | "success" | "danger";
  dot: string;
}

/** Etapa, rótulo e cor de uma publicação. */
export function postView(p: { status: string; programmed_at: string | null; completed_at: string | null }): PostView {
  const st = POST_STATUS[p.status as PostStatus];
  if (p.status === "scheduled" || p.status === "publishing") return { stage: "programmed", manual: false, ...st };
  if (p.status === "published") return { stage: "done", manual: false, ...st };
  if (p.completed_at) return { stage: "done", manual: true, label: POST_STAGE.done.label, tone: "success", dot: POST_STAGE.done.dot };
  if (p.programmed_at) return { stage: "programmed", manual: true, label: POST_STAGE.programmed.label, tone: "info", dot: POST_STAGE.programmed.dot };
  return { stage: "todo", manual: true, ...st };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Data/hora UTC (ISO) → valor de <input type="datetime-local"> no fuso do sistema. */
export function isoToLocalInput(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return "";
  const p = zonedParts(new Date(iso), timeZone);
  return `${p.isoDate}T${pad(Math.floor(p.minutes / 60))}:${pad(p.minutes % 60)}`;
}

/** Valor de <input type="datetime-local"> no fuso do sistema → ISO UTC. */
export function localInputToIso(local: string, timeZone: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) return null;
  const guess = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  // Duas passadas resolvem a virada de horário de verão
  let ts = guess;
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(ts), timeZone);
    const seen = Date.parse(`${p.isoDate}T00:00:00Z`) + p.minutes * 60_000;
    ts += guess - seen;
  }
  return new Date(ts).toISOString();
}

/** Nome-base dos arquivos baixados: 2026-12-15-lancamento-do-curso */
export function downloadBaseName(localDate: string, caption: string): string {
  const slug = caption
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .split("-")
    .slice(0, 6)
    .join("-");
  return [localDate.slice(0, 10) || "publicacao", slug].filter(Boolean).join("-");
}

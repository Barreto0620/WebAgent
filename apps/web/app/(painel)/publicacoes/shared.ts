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

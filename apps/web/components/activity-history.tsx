import { History, UserRound } from "lucide-react";
import type { HistoryEntry } from "@/lib/people";
import { Card, CardHeader } from "@/components/ui/card";
import { cn, initials } from "@/lib/utils";

const fmtCache = new Map<string, Intl.DateTimeFormat>();
/** "14/12 às 22:10" no fuso do sistema */
export function formatStamp(iso: string, timeZone: string) {
  let f = fmtCache.get(timeZone);
  if (!f) fmtCache.set(timeZone, (f = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone })));
  return f.format(new Date(iso)).replace(", ", " às ");
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;

/** Frase de cada ação registrada. Ações desconhecidas aparecem pelo código, sem quebrar a tela. */
function describe(e: HistoryEntry, timeZone: string): string {
  const m = e.metadata;
  const when = (v: unknown) => (typeof v === "string" && v ? formatStamp(v, timeZone) : null);
  switch (e.action) {
    // Campanhas
    case "campaign.create":
      return "Criou a campanha";
    case "campaign.import_leads": {
      const leads = num(m.pending) || num(m.added);
      const skipped = num(m.alreadyContacted);
      return `Criou o lote com ${plural(leads, "lead", "leads")}${skipped ? ` (${plural(skipped, "já contatado pulado", "já contatados pulados")})` : ""}`;
    }
    case "campaign.sync_leads": {
      const added = num(m.added);
      const skipped = num(m.alreadyContacted);
      if (!added) return "Atualizou da planilha: nenhuma linha nova";
      return `Atualizou da planilha: ${plural(added, "lead novo", "leads novos")}${skipped ? ` (${plural(skipped, "já contatado pulado", "já contatados pulados")})` : ""}`;
    }
    case "campaign.start":
      return "Colocou o lote na fila";
    case "campaign.pause":
      return "Pausou o lote";
    case "campaign.resume":
      return "Retomou o lote";
    case "campaign.cancel":
      return "Cancelou o lote";
    case "campaign.messages_edit": {
      const n = num(m.count);
      const what = typeof m.removed === "string" && /instagram/i.test(m.removed) ? "o link do Instagram" : "um trecho";
      return `Retirou ${what} de ${plural(n, "mensagem pendente", "mensagens pendentes")}`;
    }
    case "campaign.settings": {
      const parts = ["Alterou os ajustes de envio"];
      if (typeof m.name === "string" && m.name) parts.push(`renomeou para “${m.name}”`);
      if ("scheduledAt" in m) parts.push(m.scheduledAt ? `início em ${when(m.scheduledAt)}` : "início assim que possível");
      return parts.join(" · ");
    }
    // Publicações
    case "post.create":
      return "Criou a publicação";
    case "post.update":
      return "Editou o conteúdo";
    case "post.duplicate":
      return "Criou como cópia de outra publicação";
    case "post.schedule":
      return m.scheduledAt ? `Agendou para ${when(m.scheduledAt)}` : "Mandou publicar agora";
    case "post.move": {
      const from = when(m.from);
      const to = when(m.to);
      return to ? `Mudou de dia${from ? `: de ${from}` : ""} para ${to}` : "Mudou de dia";
    }
    case "post.cancel":
      return "Cancelou o agendamento (voltou para rascunho)";
    case "post.retry":
      return "Mandou tentar publicar de novo";
    case "post.stage":
      if (m.to === "done") return "Confirmou como concluída";
      if (m.to === "programmed") return m.from === "done" ? "Desfez a conclusão (voltou para programada)" : "Confirmou como programada";
      return "Desfez a confirmação (voltou para a fazer)";
    default:
      return e.action;
  }
}

/** "Criado por Fulano · 14/12 às 22:10" */
export function AuthorLine({ name, at, timeZone, verb = "Criado por", className }: { name: string; at: string; timeZone: string; verb?: string; className?: string }) {
  return (
    <p className={cn("flex items-center gap-1.5 text-xs text-muted", className)}>
      <UserRound className="size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">
        {verb} <b className="font-medium text-fg">{name}</b> · {formatStamp(at, timeZone)}
      </span>
    </p>
  );
}

/** Quem fez o quê, do mais recente para o mais antigo. */
export function ActivityHistory({ entries, timeZone, emptyText }: { entries: HistoryEntry[]; timeZone: string; emptyText: string }) {
  return (
    <Card>
      <CardHeader title="Histórico" description="Quem fez o quê, do mais recente para o mais antigo." />
      {entries.length === 0 ? (
        <p className="flex items-center justify-center gap-2 px-5 py-6 text-center text-sm text-muted">
          <History className="size-4 shrink-0" aria-hidden /> {emptyText}
        </p>
      ) : (
        <ol className="flex flex-col px-5 py-4">
          {entries.map((e, i) => (
            <li key={e.id} className="relative flex gap-3 pb-4 last:pb-0">
              {i < entries.length - 1 && <span className="absolute top-8 bottom-0 left-[13px] w-px bg-line" aria-hidden />}
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-[11px] font-bold text-muted" aria-hidden>
                {initials(e.actorName)}
              </span>
              <div className="min-w-0 flex-1 pt-0.5 text-sm">
                <p>
                  <b className="font-semibold">{e.actorName}</b> <span className="text-muted">·</span> {describe(e, timeZone)}
                </p>
                <time dateTime={e.createdAt} className="text-xs text-muted tabular">{formatStamp(e.createdAt, timeZone)}</time>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

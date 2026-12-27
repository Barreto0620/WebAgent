"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, CheckCheck, CheckCircle2, RotateCcw } from "lucide-react";
import { setPostStage } from "@/app/actions/posts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { NEXT_STAGE, POST_STAGE, POST_STAGES, type PostStage } from "./shared";

const DONE_MSG: Record<PostStage, string> = {
  todo: "Confirmação desfeita. Voltou para “A fazer”.",
  programmed: "Programação confirmada.",
  done: "Conclusão confirmada.",
};

/**
 * Confirma a etapa e oferece "Desfazer" no aviso.
 * onChange permite à tela mostrar a mudança na hora (e voltar atrás se o servidor recusar).
 */
export function useStageChange(onChange?: (id: string, stage: PostStage) => void) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function change(id: string, from: PostStage, to: PostStage, undoable = true) {
    onChange?.(id, to);
    start(async () => {
      const r = await setPostStage(id, to).catch(() => ({ ok: false as const, error: "Sem conexão com o servidor. Tente de novo." }));
      if (!r.ok) {
        onChange?.(id, from);
        toast.error(r.error);
        return;
      }
      toast.success(DONE_MSG[to], undoable ? { action: { label: "Desfazer", onClick: () => change(id, to, from, false) } } : undefined);
      router.refresh();
    });
  }
  return { pending, change };
}

/** Botão que confirma a próxima etapa. Some quando a publicação já está concluída. */
export function StageButton({ id, stage, className }: { id: string; stage: PostStage; className?: string }) {
  const { pending, change } = useStageChange();
  const next = NEXT_STAGE[stage];
  if (!next) return null;
  const Icon = next.to === "done" ? CheckCheck : Check;
  return (
    <Button size="sm" variant={next.to === "done" ? "primary" : "secondary"} loading={pending} onClick={() => change(id, stage, next.to)} className={className}>
      {!pending && <Icon className="size-4" aria-hidden />} {next.label}
    </Button>
  );
}

export interface StageStamp {
  /** Quem confirmou */
  name: string;
  /** "14/12 às 16:20" */
  at: string;
}

/** Acompanhamento na página da publicação: as três etapas, quem confirmou cada uma e os botões. */
export function StageCard({
  id,
  stage,
  manual,
  manage,
  programmed,
  completed,
}: {
  id: string;
  stage: PostStage;
  /** false = a etapa vem da postagem automática; aqui é só leitura */
  manual: boolean;
  manage: boolean;
  programmed: StageStamp | null;
  completed: StageStamp | null;
}) {
  const { pending, change } = useStageChange();
  const current = POST_STAGES.indexOf(stage);
  const next = NEXT_STAGE[stage];
  const prev = current > 0 ? POST_STAGES[current - 1]! : null;
  const stamps: Record<PostStage, StageStamp | null> = { todo: null, programmed, done: completed };

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <ol className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:gap-6" aria-label="Etapas da publicação">
          {POST_STAGES.map((s, i) => {
            const reached = i <= current;
            const stamp = stamps[s];
            return (
              <li key={s} className="flex items-start gap-2.5" aria-current={i === current ? "step" : undefined}>
                <span
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-full border text-xs font-bold tabular",
                    reached ? "border-primary bg-primary/15 text-primary" : "border-line text-muted",
                  )}
                  aria-hidden
                >
                  {reached && i > 0 ? <Check className="size-4" /> : i + 1}
                </span>
                <span className="min-w-0 pt-0.5">
                  <span className={cn("block text-sm font-semibold", !reached && "text-muted")}>{POST_STAGE[s].label}</span>
                  {stamp && (
                    <span className="block text-xs text-muted">
                      por {stamp.name} · {stamp.at}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
        {manage && manual && (
          <span className="flex flex-wrap gap-2">
            {prev && (
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => change(id, stage, prev)}>
                <RotateCcw className="size-4" aria-hidden /> {stage === "done" ? "Desfazer conclusão" : "Desfazer programação"}
              </Button>
            )}
            {next && (
              <Button size="sm" loading={pending} onClick={() => change(id, stage, next.to)}>
                {!pending && <CheckCircle2 className="size-4" aria-hidden />} {next.label}
              </Button>
            )}
          </span>
        )}
      </div>
      <p className="text-xs text-muted">
        {manual
          ? "Para o que você posta por fora do painel. Confirmar não publica nada: só mostra à equipe em que pé está."
          : "Esta publicação sai pelo painel: a etapa muda sozinha quando ela é agendada e publicada."}
      </p>
    </Card>
  );
}

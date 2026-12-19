"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { botBreakerText, DEFAULT_BOT_BREAKER, type BotBreakerConfig } from "@webagent/shared";
import { saveBotBreaker } from "@/app/actions/lead-menu";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

const EXAMPLE = "Olá! Agradecemos seu contato 😊 No momento não estamos disponíveis, mas retornaremos assim que possível.\n1 - Agendar\n2 - Preços";

/** Quebra-robô: o que fazer quando o WhatsApp Business do lead responde sozinho. */
export function BotBreakerCard({ initial, systemName }: { initial: BotBreakerConfig; systemName: string }) {
  const [cfg, setCfg] = useState<BotBreakerConfig>(initial);
  const [pending, start] = useTransition();
  const dirty = JSON.stringify(cfg) !== JSON.stringify(initial);
  const withOwner = botBreakerText(cfg, { responsavel: "João", sistema: systemName });
  const without = botBreakerText(cfg, { sistema: systemName });

  return (
    <Card>
      <CardHeader
        title="Quando o lead responde com robô"
        description="Muitos negócios têm resposta automática no WhatsApp. O sistema reconhece essa resposta, não passa para a Fila e pede, uma única vez, para falar com o responsável."
        action={<Switch id="breaker-on" label="Quebra-robô ativo" checked={cfg.enabled} onChange={(v) => setCfg({ ...cfg, enabled: v })} />}
      />
      <div className="grid gap-5 p-5 lg:grid-cols-[1.2fr_1fr]">
        <div className="flex flex-col gap-4">
          <Field label="Pedido quando a planilha tem o nome do responsável" htmlFor="bb-owner" hint="Use {{responsavel}}. O nome vem da coluna Responsável, Dono, Sócio ou Proprietário da planilha (só o primeiro nome).">
            <Textarea id="bb-owner" value={cfg.message_with_owner} maxLength={600} onChange={(e) => setCfg({ ...cfg, message_with_owner: e.target.value })} />
          </Field>
          <Field label="Pedido sem o nome do responsável" htmlFor="bb-plain" hint="Curto e educado funciona melhor. Não use links: aumenta o risco de bloqueio.">
            <Textarea id="bb-plain" value={cfg.message} maxLength={600} onChange={(e) => setCfg({ ...cfg, message: e.target.value })} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Espera mínima (segundos)" htmlFor="bb-min">
              <Input id="bb-min" type="number" min={30} max={900} value={cfg.min_delay_s} onChange={(e) => setCfg({ ...cfg, min_delay_s: Number(e.target.value) || 0 })} />
            </Field>
            <Field label="Espera máxima (segundos)" htmlFor="bb-max" hint="Sorteada a cada lead: parece gente e evita conversa entre robôs.">
              <Input id="bb-max" type="number" min={30} max={900} value={cfg.max_delay_s} onChange={(e) => setCfg({ ...cfg, max_delay_s: Number(e.target.value) || 0 })} />
            </Field>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="grid-bg flex flex-col gap-2 rounded-xl border border-line bg-bg p-4 text-[13px]" aria-label="Prévia">
            <p className="self-center rounded-full bg-surface px-3 py-1 text-[11px] text-muted">Prévia</p>
            <div className="max-w-[88%] self-start rounded-xl rounded-tl-sm border border-line bg-[var(--bubble-in)] px-3 py-2 whitespace-pre-wrap">{EXAMPLE}</div>
            <p className="self-center rounded-full bg-surface px-3 py-1 text-[11px] text-muted">resposta automática reconhecida · espera {cfg.min_delay_s}–{cfg.max_delay_s} s</p>
            <div className="max-w-[88%] self-end rounded-xl rounded-tr-sm bg-[var(--bubble-out)] px-3 py-2 whitespace-pre-wrap">{withOwner}</div>
            <p className="text-[11px] text-muted">Sem nome na planilha: “{without}”</p>
          </div>
          <ul className="flex flex-col gap-1.5 rounded-xl bg-surface-2 p-4 text-[12.5px] text-muted">
            <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />No máximo 1 pedido por lead. Outras respostas automáticas são ignoradas.</li>
            <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />Se uma pessoa responder (ou pedir SAIR) durante a espera, o pedido é cancelado.</li>
            <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />Os acompanhamentos (+3/+7 dias) continuam: o dono ainda não viu sua mensagem.</li>
            <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />Quando uma pessoa responder ao pedido, o analista de plantão é avisado.</li>
          </ul>
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
        {dirty && <span className="mr-auto self-center text-xs text-gold">Alterações não salvas</span>}
        <Button variant="ghost" disabled={pending} onClick={() => setCfg({ ...DEFAULT_BOT_BREAKER })}>
          Restaurar padrão
        </Button>
        <Button
          disabled={!dirty}
          loading={pending}
          onClick={() =>
            start(async () => {
              const r = await saveBotBreaker(cfg);
              if (r.ok) toast.success("Quebra-robô salvo. Vale para as próximas respostas.");
              else toast.error(r.error);
            })
          }
        >
          Salvar
        </Button>
      </div>
    </Card>
  );
}

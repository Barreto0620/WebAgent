import { firstName, renderTemplate } from "@webagent/shared";

/** Regras puras das campanhas (sem banco nem fila): testadas em campaign-rules.test.ts */
export const OPT_OUT_FOOTER = "\n\nPara não receber mais mensagens, responda SAIR.";

// Horário de envio: regra única em @webagent/shared (painel e despachante usam a mesma)
export { inWindow, msUntilWindow } from "@webagent/shared";

export function campaignText(template: string, contact: { name: string | null; push_name: string | null }, systemName: string) {
  const nome = contact.name ?? contact.push_name ?? "";
  return renderTemplate(template, { nome, primeiro_nome: firstName(nome) || "tudo bem", sistema: systemName }).trim() + OPT_OUT_FOOTER;
}

export function randomDelay(minS: number, maxS: number) {
  return (minS + Math.random() * (maxS - minS)) * 1000;
}

export interface Pacing {
  minIntervalS: number;
  maxIntervalS: number;
  batchSize: number | null;
  batchPauseMinS: number;
  batchPauseMaxS: number;
}

/**
 * Espera depois de um envio: intervalo aleatório e, ao completar um bloco, uma pausa longa.
 * Devolve também o contador do bloco já atualizado (zera depois da pausa).
 */
export function delayAfterSend(p: Pacing, batchCount: number, rand = Math.random): { delayMs: number; batchCount: number; paused: boolean } {
  const count = batchCount + 1;
  if (p.batchSize && count >= p.batchSize) {
    return { delayMs: (p.batchPauseMinS + rand() * (p.batchPauseMaxS - p.batchPauseMinS)) * 1000, batchCount: 0, paused: true };
  }
  return { delayMs: (p.minIntervalS + rand() * (p.maxIntervalS - p.minIntervalS)) * 1000, batchCount: count, paused: false };
}

/**
 * Tempo de "digitando…" antes da mensagem: cresce com o tamanho do texto, de 1,2 s até 4 s, com variação.
 * Teto baixo de propósito: a fila de envio é a mesma das respostas dos atendentes.
 */
export function typingMs(text: string, rand = Math.random) {
  const base = 1500 + Math.min(text.length, 300) * 6;
  return Math.round(Math.min(4000, base * (0.8 + rand() * 0.4)));
}

import { firstName, renderTemplate, zonedParts } from "@webagent/shared";

/** Regras puras das campanhas (sem banco nem fila): testadas em campaign-rules.test.ts */
export const OPT_OUT_FOOTER = "\n\nPara não receber mais mensagens, responda SAIR.";

const toMin = (t: string) => {
  const [h, m] = t.slice(0, 5).split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Está dentro do horário? Aceita horário que atravessa a meia-noite (ex.: 22:00 até 02:00). */
export function inWindow(minutes: number, start: string, end: string): boolean {
  const s = toMin(start);
  const e = toMin(end);
  return s < e ? minutes >= s && minutes < e : minutes >= s || minutes < e;
}

/** Quantos ms faltam para o horário de envio abrir (0 se já está aberto). */
export function msUntilWindow(now: Date, tz: string, start: string, end: string): number {
  const { minutes } = zonedParts(now, tz);
  if (inWindow(minutes, start, end)) return 0;
  const wait = (toMin(start) - minutes + 24 * 60) % (24 * 60);
  return wait * 60_000;
}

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

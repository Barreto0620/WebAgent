"use client";

let ctx: AudioContext | null = null;

/**
 * Som curto de aviso, gerado na hora (sem arquivo de áudio).
 * "soft" = nova mensagem · "urgent" = lead novo aguardando.
 * O navegador só toca depois do primeiro toque/clique na página.
 */
export function playChime(kind: "soft" | "urgent" = "soft") {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const notes = kind === "urgent" ? [880, 1174.66, 1567.98] : [987.77, 1318.51];
    const t0 = ctx.currentTime;
    notes.forEach((freq, i) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      const start = t0 + i * 0.12;
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(0.09, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
      o.connect(g).connect(ctx!.destination);
      o.start(start);
      o.stop(start + 0.34);
    });
  } catch {
    /* áudio bloqueado antes da primeira interação */
  }
}

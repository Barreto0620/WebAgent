import { test } from "node:test";
import assert from "node:assert/strict";
process.env.SUPABASE_URL ??= "http://localhost:54321";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test-service-role-key-000000";
process.env.EVOLUTION_API_KEY ??= "test-evolution-key-0000";
process.env.WEBHOOK_SECRET ??= "0".repeat(32);
process.env.REDIS_URL ??= "redis://127.0.0.1:1/0";

const { msUntilWindow, inWindow, campaignText, randomDelay, delayAfterSend, typingMs, OPT_OUT_FOOTER } = await import("./campaign-rules");
const tz = "America/Sao_Paulo";

test("janela de envio", () => {
  // 10:00 em SP (13:00 UTC) dentro de 09–20
  assert.equal(msUntilWindow(new Date("2026-11-25T13:00:00Z"), tz, "09:00", "20:00"), 0);
  // 07:00 em SP: faltam 2 h
  assert.equal(msUntilWindow(new Date("2026-11-25T10:00:00Z"), tz, "09:00", "20:00"), 2 * 3_600_000);
  // 21:00 em SP: abre às 09:00 do dia seguinte (12 h)
  assert.equal(msUntilWindow(new Date("2026-11-26T00:00:00Z"), tz, "09:00:00", "20:00:00"), 12 * 3_600_000);
});

test("texto da campanha com rodapé de descadastro", () => {
  const t = campaignText("Oi {{primeiro_nome}}, novidade no {{sistema}}!", { name: "Marina Souza", push_name: null }, "Bookweb");
  assert.equal(t, "Oi Marina, novidade no Bookweb!" + OPT_OUT_FOOTER);
});

test("intervalo aleatório dentro do limite", () => {
  for (let i = 0; i < 50; i++) {
    const d = randomDelay(20, 60);
    assert.ok(d >= 20_000 && d <= 60_000);
  }
});

test("horário que atravessa a meia-noite", () => {
  assert.equal(inWindow(23 * 60, "22:00", "02:00"), true);
  assert.equal(inWindow(60, "22:00", "02:00"), true);
  assert.equal(inWindow(2 * 60, "22:00", "02:00"), false);
  assert.equal(inWindow(12 * 60, "22:00", "02:00"), false);
  // 12:00 em SP (15:00 UTC): abre às 22:00 (10 h)
  assert.equal(msUntilWindow(new Date("2026-11-25T15:00:00Z"), tz, "22:00", "02:00"), 10 * 3_600_000);
  // 01:00 em SP: aberto
  assert.equal(msUntilWindow(new Date("2026-11-25T04:00:00Z"), tz, "22:00", "02:00"), 0);
});

test("pausa em blocos", () => {
  const p = { minIntervalS: 30, maxIntervalS: 60, batchSize: 3, batchPauseMinS: 300, batchPauseMaxS: 600 };
  const a = delayAfterSend(p, 0, () => 0);
  assert.deepEqual(a, { delayMs: 30_000, batchCount: 1, paused: false });
  const b = delayAfterSend(p, 2, () => 1);
  assert.deepEqual(b, { delayMs: 600_000, batchCount: 0, paused: true });
  // Sem bloco: nunca pausa
  const c = delayAfterSend({ ...p, batchSize: null }, 999, () => 0.5);
  assert.deepEqual(c, { delayMs: 45_000, batchCount: 1000, paused: false });
});

test("digitando… dentro dos limites", () => {
  assert.equal(typingMs("", () => 0), 1200);
  assert.equal(typingMs("x".repeat(5000), () => 1), 3960);
  for (let i = 0; i < 50; i++) {
    const t = typingMs("Olá, tudo bem? ".repeat(5));
    assert.ok(t >= 1200 && t <= 4000);
  }
});

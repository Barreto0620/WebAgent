import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastLote, forecastQueue, inWindow, isoToZonedLocal, msUntilWindow, sortQueue, zonedLocalToIso, type LoteSettings } from "./campaign-schedule";

const tz = "America/Sao_Paulo";
const base: LoteSettings = {
  minIntervalS: 30,
  maxIntervalS: 30,
  batchSize: null,
  batchPauseMinS: 300,
  batchPauseMaxS: 300,
  windowEnabled: false,
  windowStart: "09:00",
  windowEnd: "18:00",
  dailyLimit: null,
  onOverflow: "continue",
};
const at = (local: string) => Date.parse(zonedLocalToIso(local, tz));

test("fuso: data/hora local do sistema ↔ UTC", () => {
  assert.equal(zonedLocalToIso("2026-12-05T14:30", tz), "2026-12-05T17:30:00.000Z");
  assert.equal(zonedLocalToIso("2026-12-31T23:59", tz), "2027-01-01T02:59:00.000Z");
  assert.equal(isoToZonedLocal("2026-12-05T17:30:00.000Z", tz), "2026-12-05T14:30");
  assert.equal(zonedLocalToIso("2026-07-01T08:00", "Europe/Lisbon"), "2026-07-01T07:00:00.000Z");
  assert.throws(() => zonedLocalToIso("05/12/2026", tz));
});

test("horário de envio, inclusive atravessando a meia-noite", () => {
  assert.equal(inWindow(23 * 60, "22:00", "02:00"), true);
  assert.equal(inWindow(3 * 60, "22:00", "02:00"), false);
  assert.equal(msUntilWindow(new Date(at("2026-12-05T20:00")), tz, "22:00", "02:00"), 2 * 3_600_000);
});

test("lote sem horário nem limite: intervalo médio entre envios", () => {
  const from = at("2026-12-05T10:00");
  const f = forecastLote(from, 10, base, tz);
  assert.equal(f.sent, 10);
  assert.equal(f.startAt, from);
  assert.equal(f.endAt, from + 9 * 30_000);
  assert.equal(f.leftover, 0);
});

test("horário de término: continua no dia seguinte ou encerra", () => {
  const s = { ...base, windowEnabled: true, minIntervalS: 60, maxIntervalS: 60 };
  const from = at("2026-12-05T17:59");
  const cont = forecastLote(from, 5, s, tz);
  assert.equal(cont.sent, 5);
  assert.equal(cont.endAt, at("2026-12-06T09:03"));
  assert.equal(cont.days, 2);
  const stop = forecastLote(from, 5, { ...s, onOverflow: "stop" }, tz);
  assert.equal(stop.sent, 1);
  assert.equal(stop.leftover, 4);
});

test("início antes do horário espera abrir", () => {
  const f = forecastLote(at("2026-12-05T07:15"), 1, { ...base, windowEnabled: true }, tz);
  assert.equal(f.startAt, at("2026-12-05T09:00"));
});

test("limite diário espalha em dias", () => {
  const f = forecastLote(at("2026-12-05T10:00"), 5, { ...base, dailyLimit: 2 }, tz);
  assert.equal(f.sent, 5);
  assert.equal(f.days, 3);
  const stop = forecastLote(at("2026-12-05T10:00"), 5, { ...base, dailyLimit: 2, onOverflow: "stop" }, tz);
  assert.equal(stop.sent, 2);
});

test("pausa em blocos", () => {
  const from = at("2026-12-05T10:00");
  const f = forecastLote(from, 4, { ...base, minIntervalS: 10, maxIntervalS: 10, batchSize: 2, batchPauseMinS: 600, batchPauseMaxS: 600 }, tz);
  assert.equal(f.endAt, from + 10_000 + 600_000 + 10_000);
});

test("fila: o próximo espera o anterior terminar", () => {
  const now = at("2026-12-05T10:00");
  const items = [
    { id: "a", running: true, scheduledAt: null, pending: 10, settings: base },
    { id: "b", running: false, scheduledAt: at("2026-12-05T10:01"), pending: 3, settings: base },
    { id: "c", running: false, scheduledAt: at("2026-12-06T10:00"), pending: 3, settings: base },
  ];
  const [a, b, c] = forecastQueue(items, now, tz);
  assert.equal(a!.endAt, now + 9 * 30_000);
  assert.equal(b!.delayedByPrevious, true);
  assert.equal(b!.startAt, a!.endAt! + 30_000);
  assert.equal(c!.delayedByPrevious, false);
  assert.equal(c!.startAt, at("2026-12-06T10:00"));
});

test("fila respeita o intervalo do último envio", () => {
  const now = at("2026-12-05T10:00");
  const [a] = forecastQueue([{ id: "a", running: true, scheduledAt: null, pending: 1, settings: base }], now, tz, now + 45_000);
  assert.equal(a!.startAt, now + 45_000);
});

test("ordem da fila", () => {
  const r = sortQueue([
    { id: "x", running: false, scheduledAt: 5 },
    { id: "y", running: false, scheduledAt: null },
    { id: "z", running: true, scheduledAt: 9 },
  ]);
  assert.deepEqual(r.map((i) => i.id), ["z", "y", "x"]);
});

test("desempenho: 5.000 leads com horário e limite", () => {
  const t0 = performance.now();
  const f = forecastLote(at("2026-12-05T10:00"), 5000, { ...base, windowEnabled: true, dailyLimit: 300, batchSize: 20 }, tz);
  assert.equal(f.sent, 5000);
  assert.ok(performance.now() - t0 < 1500, `levou ${performance.now() - t0} ms`);
});

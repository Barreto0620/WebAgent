import { test } from "node:test";
import assert from "node:assert/strict";
import { freePostingTimes, nextFreePosting, normalizePostingTimes, postingTimesOn } from "./posting-slots";

const T = ["12:00", "19:00", "21:30"];
const ALL = [0, 1, 2, 3, 4, 5, 6];

test("normaliza: descarta inválidos e repetidos e ordena", () => {
  assert.deepEqual(normalizePostingTimes(["21:30", "12:00", "24:00", "9:00", "12:00", ""]), ["12:00", "21:30"]);
});

test("dia sem nada: todos os horários vazios; dia cheio: nenhum", () => {
  assert.deepEqual(freePostingTimes(T, []), T);
  assert.deepEqual(freePostingTimes(T, ["21:30", "12:00", "19:00"]), []);
});

test("horário próximo ocupa a vaga; distante é extra", () => {
  assert.deepEqual(freePostingTimes(T, ["19:15"]), ["12:00", "21:30"]);
  assert.deepEqual(freePostingTimes(T, ["15:30"]), T);
});

test("cada publicação ocupa uma vaga só, e a exata tem prioridade", () => {
  assert.deepEqual(freePostingTimes(T, ["19:00", "19:00"]), ["12:00", "21:30"]);
  assert.deepEqual(freePostingTimes(["19:00", "19:30"], ["19:10", "19:00"]), []);
});

test("dias da semana: só os escolhidos", () => {
  assert.deepEqual(postingTimesOn({ times: T, weekdays: [1, 2, 3, 4, 5] }, "2027-01-02"), []); // sábado
  assert.deepEqual(postingTimesOn({ times: T, weekdays: [6] }, "2027-01-02"), T);
});

test("próximo vazio: pula ocupados, horários passados e vira o ano", () => {
  const taken = ["2026-12-30T21:30", "2026-12-31T12:00", "2026-12-31T19:00", "2026-12-31T21:30"];
  assert.equal(nextFreePosting({ times: T, weekdays: ALL }, taken, "2026-12-30T19:05"), "2027-01-01T12:00");
  assert.equal(nextFreePosting({ times: T, weekdays: ALL }, taken, "2026-12-30T18:59"), "2026-12-30T19:00");
  assert.equal(nextFreePosting({ times: [], weekdays: ALL }, [], "2026-12-30T18:59"), null);
  assert.equal(nextFreePosting({ times: T, weekdays: [] }, [], "2026-12-30T18:59"), null);
});

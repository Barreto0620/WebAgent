import { test } from "node:test";
import assert from "node:assert/strict";
import { oncallAlertText } from "./oncall";
import { formatPhone } from "./phone";
import { describeInterval } from "./campaign-schedule";

test("formatPhone: celular e fixo do Brasil, e estrangeiro", () => {
  assert.equal(formatPhone("5511987652100"), "+55 (11) 98765-2100");
  assert.equal(formatPhone("551133334444"), "+55 (11) 3333-4444");
  assert.equal(formatPhone("14155550123"), "+14155550123");
});

test("aviso de plantão traz estabelecimento, telefone completo, protocolo e link", () => {
  const t = oncallAlertText({
    analystName: "Ana Souza",
    systemName: "Bookweb",
    establishment: "Studio B.Y.",
    phone: "5511987652100",
    protocol: "BW-261204-0047",
    reason: "unrecognized",
    lastMessage: "  Seja   bem-vinda\nao Studio ",
    link: "https://x/atendimento?c=1",
  });
  assert.match(t, /Olá, Ana!/);
  assert.match(t, /\*Estabelecimento:\* Studio B\.Y\./);
  assert.match(t, /\*Contato:\* \+55 \(11\) 98765-2100/);
  assert.match(t, /\*Protocolo:\* BW-261204-0047/);
  assert.match(t, /“Seja bem-vinda ao Studio”/);
  assert.match(t, /profissional e completa/);
  assert.ok(t.trimEnd().endsWith("https://x/atendimento?c=1"));
});

test("aviso sem nome do estabelecimento e sem mensagem", () => {
  const t = oncallAlertText({ analystName: "Bruno", systemName: "S", establishment: null, phone: "5511900000000", protocol: "P", reason: "option", option: "Falar com um especialista", link: "L" });
  assert.match(t, /Não informado/);
  assert.match(t, /\(“Falar com um especialista”\)/);
  assert.doesNotMatch(t, /Mensagem do lead/);
});

test("describeInterval", () => {
  assert.equal(describeInterval(480, 600), "8 a 10 min");
  assert.equal(describeInterval(45, 120), "45 s a 2 min");
  assert.equal(describeInterval(90, 150), "1,5 a 2,5 min");
});

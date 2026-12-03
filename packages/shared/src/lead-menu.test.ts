import { test } from "node:test";
import assert from "node:assert/strict";
import { matchOption, renderMenu, type Menu } from "./lead-menu";

const menu: Menu = {
  prompt: "Como posso te ajudar? Responda com o *número*:",
  options: [
    { label: "Quero conhecer o {{sistema}}", action: "reply", next: "interesse" },
    { label: "Quanto custa?", action: "reply" },
    { label: "Falar com um especialista", action: "handoff" },
    { label: "Não tenho interesse", action: "optout" },
    { label: "Voltar ao início", action: "goto", key: "0" },
  ],
};
const vars = { sistema: "BookWeb" };

test("menu com números em destaque", () => {
  const t = renderMenu(menu, vars);
  assert.match(t, /^Como posso te ajudar\?/);
  assert.match(t, /1️⃣ Quero conhecer o BookWeb/);
  assert.match(t, /4️⃣ Não tenho interesse/);
  assert.match(t, /0️⃣ Voltar ao início/);
});

test("entende a escolha", () => {
  assert.equal(matchOption(menu, "1", vars), 0);
  assert.equal(matchOption(menu, " 2 ", vars), 1);
  assert.equal(matchOption(menu, "3️⃣", vars), 2);
  assert.equal(matchOption(menu, "opção 4", vars), 3);
  assert.equal(matchOption(menu, "*2*", vars), 1);
  assert.equal(matchOption(menu, "0", vars), 4);
  assert.equal(matchOption(menu, "quanto custa", vars), 1);
  assert.equal(matchOption(menu, "Falar com um especialista", vars), 2);
  assert.equal(matchOption(menu, "9", vars), -1);
  assert.equal(matchOption(menu, "oi tudo bem?", vars), -1);
  assert.equal(matchOption(menu, "meu número é 11999998888", vars), -1);
});

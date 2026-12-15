import { test } from "node:test";
import assert from "node:assert/strict";
import { detectMapping, isNoInterest, leadExtras, normalizeKey, parseLeadDay, parseRating, renderRow } from "./leads";
import { OPENER_TEMPLATE } from "./lead-menu";

const headers = ["Dia", "Canal", "Encaixe", "Cidade", "Nicho", "Negócio", "Telefone", "Instagram", "Site", "Google", "Mensagem 1", "Se demonstrar interesse", "Se perguntar o preço", "Se não tiver interesse", "+3 dias sem resposta", "+7 dias (encerrar)", "Obs."];

test("detecta colunas da planilha de leads", () => {
  const m = detectMapping(headers);
  assert.equal(m.phone, "Telefone");
  assert.equal(m.name, "Negócio");
  assert.equal(m.message, "Mensagem 1");
  assert.equal(m.channel, "Canal");
  assert.equal(m.day, "Dia");
  assert.deepEqual(m.followups, [
    { column: "+3 dias sem resposta", afterDays: 3 },
    { column: "+7 dias (encerrar)", afterDays: 7 },
  ]);
  assert.deepEqual(m.script, ["Se demonstrar interesse", "Se perguntar o preço", "Se não tiver interesse"]);
  assert.equal(m.noInterest, "Se não tiver interesse");
});

test("modelo com colunas", () => {
  assert.equal(normalizeKey("Negócio"), "negocio");
  assert.equal(renderRow("Olá, {{Negócio}} de {{ cidade }}!", { "Negócio": "Happy Pet", Cidade: "Santo André" }), "Olá, Happy Pet de Santo André!");
});

test("dia do lead", () => {
  const now = new Date("2026-11-26T12:00:00Z");
  assert.equal(parseLeadDay("26/11", now, "America/Sao_Paulo"), "2026-11-26T03:00:00.000Z");
  assert.equal(parseLeadDay("07/12", now, "America/Sao_Paulo"), "2026-12-07T03:00:00.000Z");
  assert.equal(parseLeadDay("05/01", now, "America/Sao_Paulo"), "2027-01-05T03:00:00.000Z");
  assert.equal(parseLeadDay("", now, "America/Sao_Paulo"), null);
  assert.equal(parseLeadDay("abc", now, "America/Sao_Paulo"), null);
});

test("não tenho interesse", () => {
  assert.equal(isNoInterest("Não tenho interesse, obrigado"), true);
  assert.equal(isNoInterest("sem interesse"), true);
  assert.equal(isNoInterest("Por favor não me mande mais mensagens"), true);
  assert.equal(isNoInterest("Tenho interesse sim! Qual o preço?"), false);
  assert.equal(isNoInterest("não sei se tenho interesse, me explica melhor"), false);
});

import { buildLeads, capacityPerDay, googleSheetsCsvUrl, parseCsv, tableToRows } from "./leads";

test("csv com aspas e quebra de linha", () => {
  const t = parseCsv('Nome;Telefone;Mensagem\n"Ana";"(11) 98888-7777";"Olá\nAna, tudo bem?"\n');
  assert.equal(t.length, 2);
  assert.equal(t[1]![2], "Olá\nAna, tudo bem?");
  assert.deepEqual(parseCsv('a,"b ""x""",c'), [["a", 'b "x"', "c"]]);
});

test("link do Google Planilhas", () => {
  assert.equal(
    googleSheetsCsvUrl("https://docs.google.com/spreadsheets/d/1AbC_d-9/edit?usp=sharing#gid=123"),
    "https://docs.google.com/spreadsheets/d/1AbC_d-9/export?format=csv&gid=123",
  );
  assert.equal(googleSheetsCsvUrl("https://example.com/x.xlsx"), null);
});

test("monta leads filtrando canal e ligação", () => {
  const { rows } = tableToRows([
    ["Dia", "Canal", "Negócio", "Telefone", "Mensagem 1", "+3 dias sem resposta", "+7 dias (encerrar)"],
    ["26/11", "whatsapp", "Art in Pets", "(11) 97038-3482", "Olá, pessoal!", "Reforçando...", "Última mensagem"],
    ["26/11", "ligar", "Clínica", "(11) 4054-2772", "[Ligação] Bom dia", "", ""],
    ["27/11", "whatsapp", "Sem fone", "", "Oi", "", ""],
  ]);
  const m = detectMapping(Object.keys(rows[0]!));
  const r = buildLeads(rows, { ...m, channelValue: "whatsapp", messageMode: "column", template: "" }, new Date("2026-11-26T12:00:00Z"), "America/Sao_Paulo");
  assert.equal(r.leads.length, 1);
  assert.equal(r.leads[0]!.name, "Art in Pets");
  assert.equal(r.leads[0]!.sendAfter, "2026-11-26T03:00:00.000Z");
  assert.deepEqual(r.leads[0]!.followups, [{ afterDays: 3, text: "Reforçando..." }, { afterDays: 7, text: "Última mensagem" }]);
  assert.equal(r.ignored.reduce((a, b) => a + b.count, 0), 2);
});

test("roteiro de ligação: ignora por padrão e inclui quando pedido", () => {
  const { rows } = tableToRows([
    ["Negócio", "Telefone", "Mensagem 1"],
    ["Clínica", "(11) 98888-1111", "[Ligação] Bom dia! Falo com quem cuida da agenda?"],
  ]);
  const m = detectMapping(Object.keys(rows[0]!));
  const base = { ...m, channelValue: "", messageMode: "column" as const, template: "" };
  const a = buildLeads(rows, base, new Date(), "America/Sao_Paulo");
  assert.equal(a.leads.length, 0);
  assert.equal(a.callScripts, 1);
  assert.deepEqual(a.skipped[0], { name: "Clínica", phone: "(11) 98888-1111", reason: "roteiro de ligação" });
  const b = buildLeads(rows, { ...base, includeCallScripts: true }, new Date(), "America/Sao_Paulo");
  assert.equal(b.leads.length, 1);
  assert.equal(b.leads[0]!.message, "Bom dia! Falo com quem cuida da agenda?");
});

test("capacidade diária", () => {
  assert.equal(capacityPerDay("09:00", "18:00", 82.5, 30), 30);
  assert.equal(capacityPerDay("09:00", "03:00", 20, 30), 0);
  assert.equal(capacityPerDay("09:00", "09:30", 60, 100), 30);
});

const barbearia = {
  "Negócio": "Barbearia Santana",
  Cidade: "São Paulo",
  Nicho: "barbearia",
  Google: "4,8 (128)",
  "Obs.": "Bairro: Santana. Sem site no Google. Sem sistema de agendamento visível",
};

test("nota do Google: lê formatos comuns", () => {
  assert.deepEqual(parseRating("4,8 (128)"), { nota: 4.8, total: 128 });
  assert.deepEqual(parseRating("4.9 · 1.234 avaliações"), { nota: 4.9, total: 1234 });
  assert.deepEqual(parseRating("5 ⭐ 71"), { nota: 5, total: 71 });
  assert.equal(parseRating(""), null);
  assert.equal(parseRating("sem avaliações"), null);
});

test("variáveis calculadas da linha", () => {
  const x = leadExtras(barbearia);
  assert.equal(x.avaliacao, "4,8 ⭐ com 128 avaliações");
  assert.equal(x.bairro, "Santana");
  assert.equal(x.local, "Santana");
  assert.equal(x.busca, "barbearia");
  assert.equal(x.segmento, "barbearias");
  assert.equal(x.dor, "reduzir furos na agenda");
  // estética pesquisa por "clínica de estética"; salão e fisioterapia têm frase própria
  assert.equal(leadExtras({ Nicho: "estética" }).busca, "clínica de estética");
  assert.equal(leadExtras({ Nicho: "Salão de Beleza" }).segmento, "salões de beleza");
  assert.equal(leadExtras({ Nicho: "Fisioterapia" }).segmento, "clínicas de fisioterapia");
  // nicho desconhecido: frase geral
  assert.equal(leadExtras({ Nicho: "Oficina" }).dor, "reduzir faltas e horários vagos");
  // sem bairro: usa a cidade
  assert.equal(leadExtras({ Cidade: "Santo André" }).local, "Santo André");
});

test("avaliação só aparece se for boa", () => {
  assert.equal(leadExtras({ Google: "4,4 (300)" }).avaliacao, undefined);
  assert.equal(leadExtras({ Google: "5,0 (3)" }).avaliacao, undefined);
  assert.equal(leadExtras({ Google: "4,5 (5)" }).avaliacao, "4,5 ⭐ com 5 avaliações");
});

test("coluna da planilha vence a variável calculada", () => {
  assert.equal(leadExtras({ Bairro: "Mooca", "Obs.": "Bairro: Santana." }).bairro, undefined);
  assert.equal(renderRow("{{bairro}}", { Bairro: "Mooca", "Obs.": "Bairro: Santana." }), "Mooca");
});

test("trecho opcional [[ ]]", () => {
  assert.equal(renderRow("Oi.[[ Nota {{avaliacao}}.]] Fim", { Google: "4,9 (10)" }), "Oi. Nota 4,9 ⭐ com 10 avaliações. Fim");
  assert.equal(renderRow("Oi.[[ Nota {{avaliacao}}.]] Fim", { Google: "3,9 (10)" }), "Oi. Fim");
  assert.equal(renderRow("A\n\n[[{{x}}]]\n\nB", {}), "A\n\nB");
});

test("modelo recomendado: mensagem completa", () => {
  const msg = renderRow(OPENER_TEMPLATE, barbearia);
  assert.match(msg, /Falo com a equipe da \*Barbearia Santana\*\?/);
  assert.match(msg, /Estava procurando \*barbearia em Santana\* no Google e encontrei vocês\. Parabéns pelas avaliações: \*4,8 ⭐ com 128 avaliações\*, um trabalho muito bem reconhecido! 👏/);
  assert.match(msg, /Ajudamos barbearias a \*reduzir furos na agenda\*:/);
  // Sem nota boa e sem bairro: frase do elogio some, local vira a cidade
  const semNota = renderRow(OPENER_TEMPLATE, { "Negócio": "Studio X", Cidade: "Santo André", Nicho: "salão de beleza", Google: "4,1 (20)" });
  assert.match(semNota, /procurando \*salão de beleza em Santo André\* no Google e encontrei vocês\.\n/);
  assert.doesNotMatch(semNota, /avaliações|\[\[|\]\]|\{\{/);
});

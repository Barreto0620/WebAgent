import { test } from "node:test";
import assert from "node:assert/strict";
import {
  companyKey,
  decide,
  formatCnpj,
  leadPhoneKey,
  parseLeadCity,
  phoneKey,
  pickOwner,
  resolveCities,
  splitReceitaLine,
  titleName,
  type Candidate,
} from "./match";

test("lê a linha da Receita (rápido e com aspas duplicadas)", () => {
  assert.deepEqual(splitReceitaLine('"12345678";"0001";"90";"1";"BARBEARIA REI";"02"'), ["12345678", "0001", "90", "1", "BARBEARIA REI", "02"]);
  assert.deepEqual(splitReceitaLine('"1";"SALAO ""BELA"" LTDA";"x"\r'), ["1", 'SALAO "BELA" LTDA', "x"]);
  assert.deepEqual(splitReceitaLine('"1";;"x"'), ["1", "", "x"]);
});

test("chave de telefone cobre número antigo sem o 9 e DDD repetido", () => {
  assert.equal(phoneKey("11", "987654321"), "1187654321");
  assert.equal(phoneKey("11", "87654321"), "1187654321");
  assert.equal(phoneKey("011", "1187654321"), "1187654321");
  assert.equal(phoneKey("", "87654321"), null);
  assert.equal(leadPhoneKey("5511987654321"), "1187654321");
  assert.equal(leadPhoneKey("351912345678"), null);
});

test("nome da empresa vira a mesma chave do banco", () => {
  assert.equal(companyKey("Padaria São João Ltda."), "padariasaojoao");
  assert.equal(companyKey("PADARIA SAO JOAO - ME"), "padariasaojoao");
  assert.equal(companyKey("Teste"), null);
});

test("cidade e bairro da planilha", () => {
  assert.deepEqual(parseLeadCity("São Paulo - Moema"), { city: "sao paulo", bairro: "moema" });
  assert.deepEqual(parseLeadCity("São Paulo - Mooca/V. Prudente"), { city: "sao paulo", bairro: "mooca" });
  assert.deepEqual(parseLeadCity("Diadema"), { city: "diadema", bairro: null });
});

test("cidade abreviada encontra o município da Receita", () => {
  const m = new Map([["7107", "SAO PAULO"], ["7075", "SAO BERNARDO DO CAMPO"], ["7077", "SAO CAETANO DO SUL"], ["6377", "DIADEMA"], ["9999", "SAO PAULO DAS MISSOES"]]);
  const r = resolveCities(["sao paulo", "sao bernardo", "sao caetano", "diadema", "cidade inexistente"], m);
  assert.deepEqual(r.get("sao paulo"), ["7107"]);
  assert.deepEqual(r.get("sao bernardo"), ["7075"]);
  assert.deepEqual(r.get("sao caetano"), ["7077"]);
  assert.equal(r.has("cidade inexistente"), false);
});

test("responsável: sócio-administrador primeiro, depois titular do MEI", () => {
  assert.deepEqual(
    pickOwner([{ name: "JOSE SOCIO", qualification: "22" }, { name: "MARIA DA SILVA", qualification: "49" }], null, false),
    { name: "Maria da Silva", role: "sócio-administrador", source: "socio" },
  );
  assert.deepEqual(pickOwner([], { razao: "JOAO PEDRO SOUZA 12345678901", natureza: "2135" }, true), { name: "Joao Pedro Souza", role: "titular (MEI)", source: "empresario" });
  // Razão social que não parece nome de gente não vira "responsável"
  assert.equal(pickOwner([], { razao: "STUDIO 31", natureza: "2135" }, true), null);
  assert.equal(pickOwner([], { razao: "BELEZA LTDA", natureza: "2062" }, false), null);
  assert.equal(titleName("ANA DOS SANTOS E SILVA"), "Ana dos Santos e Silva");
});

const cand = (p: Partial<Candidate>): Candidate => ({ basico: "1", cnpj: "1", how: "telefone", fantasia: "", bairro: "", cep: "", email: "", cnae: "", inicio: "", ...p });

test("telefone único na Receita = confiança alta", () => {
  const v = decide([cand({ basico: "A" }), cand({ basico: "A", cnpj: "A2" })], { key: "barbeariarei", bairro: null });
  assert.equal(v.confidence, "alta");
  assert.equal(v.chosen?.basico, "A");
});

test("telefone de contador (várias empresas) não identifica ninguém", () => {
  const many = ["A", "B", "C", "D"].map((b) => cand({ basico: b }));
  assert.equal(decide(many, { key: "barbeariarei", bairro: null }).confidence, null);
  // ...mas, se poucas, o nome desempata
  const few = [cand({ basico: "A", fantasia: "Barbearia Rei" }), cand({ basico: "B", fantasia: "Outra" })];
  assert.equal(decide(few, { key: "barbeariarei", bairro: null }).chosen?.basico, "A");
});

test("nome idêntico: alta no mesmo bairro, média sem bairro, baixa se parcial ou várias", () => {
  const ex = cand({ basico: "A", how: "nome-exato", bairro: "MOEMA" });
  assert.equal(decide([ex], { key: "x", bairro: "moema" }).confidence, "alta");
  assert.equal(decide([ex], { key: "x", bairro: null }).confidence, "media");
  assert.equal(decide([cand({ how: "nome-parcial" })], { key: "x", bairro: null }).confidence, "baixa");
  const two = [cand({ basico: "A", how: "nome-exato", bairro: "MOEMA" }), cand({ basico: "B", how: "nome-exato", bairro: "LAPA" })];
  assert.equal(decide(two, { key: "x", bairro: "lapa" }).chosen?.basico, "B");
  assert.equal(decide(two, { key: "x", bairro: null }).chosen, null);
  assert.equal(decide([], { key: "x", bairro: null }).reason, "não encontrada");
});

test("CNPJ formatado", () => {
  assert.equal(formatCnpj("12345678000190"), "12.345.678/0001-90");
});

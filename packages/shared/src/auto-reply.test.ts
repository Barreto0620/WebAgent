import { test } from "node:test";
import assert from "node:assert/strict";
import { botBreakerConfig, botBreakerDelayMs, botBreakerText, DEFAULT_BOT_BREAKER, detectAutoReply, ownerFromRow } from "./auto-reply";

const auto = (text: string, s?: number) => detectAutoReply({ text, secondsSinceOurMessage: s ?? null }).isAuto;

test("reconhece mensagens automáticas comuns do WhatsApp Business", () => {
  const samples = [
    "Olá! Agradecemos seu contato. No momento não estamos disponíveis, mas retornaremos assim que possível.",
    "Esta é uma mensagem automática. Nosso horário de atendimento é de segunda a sexta, das 9h às 18h.",
    "Seja bem-vindo à Barbearia Rei! 💈\nEscolha uma opção:\n1 - Agendar horário\n2 - Preços\n3 - Endereço",
    "Olá! Sou a assistente virtual do Studio Bela. Como posso te ajudar?",
    "Oi! Estamos fora do horário de atendimento. Deixe sua mensagem.",
    "Para agendar, clique no link: https://booking.exemplo.com/rei",
    "Olá 👋\n1️⃣ Agendar\n2️⃣ Falar com atendente\n3️⃣ Endereço",
    "Obrigado pela mensagem! Em breve um de nossos atendentes vai falar com você.",
    "Digite o número da opção desejada:\n*1* Serviços\n*2* Horários",
  ];
  for (const s of samples) assert.equal(auto(s), true, s);
});

test("texto longo respondido em segundos é robô", () => {
  const text = "Olá, tudo bem? Aqui é o Salão Bela, ficamos felizes com seu contato com a gente!";
  assert.equal(auto(text, 3), true);
  assert.equal(auto(text, 600), false);
});

test("respostas de gente não são confundidas com robô", () => {
  const humans = [
    "Bom dia",
    "Quem é?",
    "1",
    "Oi, pode falar",
    "Sou o dono, do que se trata?",
    "Tenho interesse, quanto custa?",
    "Não tenho interesse obrigado",
    "Oi, to atendendo agora, logo te respondo",
    "Obrigado pelo contato, me manda mais informações",
    "Qual o nome da sua empresa?",
  ];
  for (const h of humans) assert.equal(auto(h, 40), false, h);
});

test("resposta curta só é robô se disser que é automática", () => {
  assert.equal(auto("Seja bem-vindo!", 2), false);
  assert.equal(auto("Mensagem automática.", 2), true);
});

test("identificação humana vence os sinais de robô", () => {
  assert.equal(auto("Sou a responsável. Nosso horário de atendimento é até 18h, pode falar.", 3), false);
});

test("casos reais de campanha (dez/2026)", () => {
  // Robô com IA que nega ser o responsável: "não sou a responsável" não é pessoa se identificando
  assert.equal(
    auto("Olá! Sou a assistente virtual da Estética X 💜\nAgradeço o contato e o carinho com nossa clínica, mas não sou a responsável por esse assunto de sistemas e parcerias, então não consigo avaliar propostas por aqui.", 16),
    true,
  );
  assert.equal(auto("‎Barbearia X agradece seu contato. Como podemos ajudar?", 6), true);
  assert.equal(auto("Obrigado pelo contato, equipe WebCash! Recebemos sua mensagem sobre o BookWeb e já conectamos você com nossa equipe aqui neste chat. Eles vão avaliar sua proposta em breve.", 18), true);
  assert.equal(auto("Olá, Seja Bem Vinda ao Studio X, sua mensagem será respondida em breve ☺️", 7), true);
  // Pessoa que se identifica continua sendo pessoa
  assert.equal(auto("Não sou eu que cuido disso, mas sou a gerente, pode falar", 30), false);
});

test("explica os sinais encontrados", () => {
  const r = detectAutoReply({ text: "Esta é uma mensagem automática. Retornaremos em breve." });
  assert.ok(r.reasons.includes("diz que é mensagem automática"));
  assert.ok(r.reasons.includes("promete retorno"));
});

test("nome do responsável vem da planilha", () => {
  assert.equal(ownerFromRow({ Empresa: "Rei", Responsável: "JOÃO PEDRO SILVA" }), "João");
  assert.equal(ownerFromRow({ "Sócio administrador": "maria souza" }), "Maria");
  assert.equal(ownerFromRow({ Empresa: "Rei" }), "");
  assert.equal(ownerFromRow({ Dono: "123" }), "");
  assert.equal(ownerFromRow(null), "");
});

test("pedido usa o nome do responsável quando existe", () => {
  const cfg = DEFAULT_BOT_BREAKER;
  assert.match(botBreakerText(cfg, { responsavel: "João", sistema: "BookWeb" }), /\*João\*/);
  assert.match(botBreakerText(cfg, { sistema: "BookWeb" }), /responsável pela empresa/);
});

test("configuração antiga ou incompleta recebe os padrões e limites seguros", () => {
  assert.deepEqual(botBreakerConfig(null), DEFAULT_BOT_BREAKER);
  const c = botBreakerConfig({ enabled: false, min_delay_s: 5, max_delay_s: 3 });
  assert.equal(c.enabled, false);
  assert.equal(c.min_delay_s, 30);
  assert.equal(c.max_delay_s, 30);
  assert.equal(botBreakerConfig({ max_delay_s: 99999 }).max_delay_s, 900);
});

test("espera sorteada fica entre o mínimo e o máximo", () => {
  const cfg = { ...DEFAULT_BOT_BREAKER, min_delay_s: 60, max_delay_s: 120 };
  assert.equal(botBreakerDelayMs(cfg, () => 0), 60_000);
  assert.equal(botBreakerDelayMs(cfg, () => 1), 120_000);
});

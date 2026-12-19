/**
 * Cruzamento de leads (Google Maps) com os dados abertos do CNPJ (Receita Federal).
 * Funções puras: testadas sem rede nem arquivos.
 *
 * Layout oficial (sem cabeçalho, campos entre aspas, separados por ";", ISO-8859-1):
 *   Estabelecimentos: 0 CNPJ básico · 1 ordem · 2 DV · 3 matriz/filial · 4 nome fantasia · 5 situação (02 = ativa)
 *     · 10 início atividade · 11 CNAE principal · 13–16 endereço · 17 bairro · 18 CEP · 19 UF · 20 município (código Receita)
 *     · 21 DDD 1 · 22 telefone 1 · 23 DDD 2 · 24 telefone 2 · 27 e-mail
 *   Empresas: 0 CNPJ básico · 1 razão social · 2 natureza jurídica · 5 porte
 *   Sócios: 0 CNPJ básico · 1 tipo (2 = pessoa física) · 2 nome · 4 qualificação
 *   Simples: 0 CNPJ básico · 4 opção pelo MEI (S/N)
 */

/** Divide uma linha do CSV da Receita. Caminho rápido para o formato padrão ("a";"b";"c"). */
export function splitReceitaLine(line: string): string[] {
  const l = line.endsWith("\r") ? line.slice(0, -1) : line;
  if (l.startsWith('"') && l.endsWith('"') && !l.includes('""')) {
    const fast = l.slice(1, -1).split('";"');
    if (!fast.some((f) => f.includes('"'))) return fast;
  }
  // Caminho completo: aspas duplicadas, campos sem aspas
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < l.length; i++) {
    const ch = l[i]!;
    if (quoted) {
      if (ch === '"' && l[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ";") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

export function stripAccents(t: string) {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Mesma regra do banco (public.company_key): "Padaria São João Ltda." = "PADARIA SAO JOAO - ME" → "padariasaojoao". */
export function companyKey(name: string | null | undefined): string | null {
  const words = stripAccents((name ?? "").toLowerCase())
    .replace(/&/g, " e ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/(\s(ltda|limitada|eireli|epp|me|mei|sa|s a|e cia|cia))+$/, "");
  const k = words.replace(/\s+/g, "");
  if (k.length < 4 || /^\d+$/.test(k)) return null;
  if (["semnome", "naoinformado", "naoinformada", "null", "nulo", "teste", "empresa", "cliente", "negocio"].includes(k)) return null;
  return k;
}

/** Chave de telefone para cruzar: DDD + 8 últimos dígitos (cobre números antigos sem o 9). */
export function phoneKey(ddd: string, number: string): string | null {
  const d = ddd.replace(/\D/g, "").replace(/^0+/, "");
  let n = number.replace(/\D/g, "");
  if (n.length > 9 && n.startsWith(d)) n = n.slice(d.length); // DDD repetido no número
  if (d.length !== 2 || n.length < 8) return null;
  return d + n.slice(-8);
}

/** Telefone do lead (E.164 sem "+", ex.: 5511987654321) → chave. */
export function leadPhoneKey(e164: string): string | null {
  const d = e164.replace(/\D/g, "");
  if (!d.startsWith("55") || d.length < 12) return null;
  return phoneKey(d.slice(2, 4), d.slice(4));
}

/** "São Paulo - Moema" → { city: "sao paulo", bairro: "moema" } */
export function parseLeadCity(raw: string | null | undefined): { city: string; bairro: string | null } {
  const [city, ...rest] = (raw ?? "").split(/\s+[-–]\s+/);
  const norm = (t: string) => stripAccents(t.toLowerCase()).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  const bairro = rest.join(" ").split("/")[0] ?? "";
  return { city: norm(city ?? ""), bairro: norm(bairro) || null };
}

export function normPlace(t: string | null | undefined) {
  return stripAccents((t ?? "").toLowerCase()).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Códigos de município da Receita para as cidades dos leads.
 * Nome igual primeiro; senão, o único que começa com o nome ("sao bernardo" → "sao bernardo do campo").
 */
export function resolveCities(leadCities: string[], municipios: Map<string, string>): Map<string, string[]> {
  const byName = new Map<string, string[]>();
  for (const [code, name] of municipios) {
    const n = normPlace(name);
    byName.set(n, [...(byName.get(n) ?? []), code]);
  }
  const out = new Map<string, string[]>();
  for (const city of new Set(leadCities)) {
    if (!city) continue;
    const exact = byName.get(city);
    if (exact) {
      out.set(city, exact);
      continue;
    }
    const prefix = [...byName.entries()].filter(([n]) => n.startsWith(`${city} `));
    if (prefix.length) out.set(city, prefix.flatMap(([, codes]) => codes));
  }
  return out;
}

/** Qualificações de sócio, da mais à menos indicada para "responsável". */
const OWNER_QUALIFICATION_RANK: Record<string, number> = {
  "49": 1, // Sócio-Administrador
  "05": 2, // Administrador
  "65": 3, // Titular Pessoa Física Residente ou Domiciliado no Brasil
  "16": 4, // Presidente
  "10": 5, // Diretor
  "22": 6, // Sócio
};

export const QUALIFICATION_LABEL: Record<string, string> = {
  "49": "sócio-administrador",
  "05": "administrador",
  "65": "titular",
  "16": "presidente",
  "10": "diretor",
  "22": "sócio",
  "50": "empresário",
};

export interface Partner {
  name: string;
  qualification: string;
}

const PARTICLES = new Set(["da", "de", "do", "das", "dos", "e"]);

/** "MARIA DA SILVA SOUZA" → "Maria da Silva Souza" */
export function titleName(raw: string): string {
  return raw
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => (i > 0 && PARTICLES.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/** Natureza 2135 = Empresário (Individual): o nome empresarial é o nome do dono, às vezes seguido do CPF. */
export const NATUREZA_EMPRESARIO_INDIVIDUAL = "2135";

export interface Owner {
  name: string;
  role: string;
  source: "socio" | "empresario";
}

/**
 * Responsável pela empresa: sócio pessoa física com a melhor qualificação;
 * sem sócios, o titular do empresário individual (inclui MEI), tirado da razão social.
 */
export function pickOwner(partners: Partner[], company: { razao: string; natureza: string } | null, isMei: boolean): Owner | null {
  const ranked = partners
    .filter((p) => p.name.trim().length >= 5)
    .sort((a, b) => (OWNER_QUALIFICATION_RANK[a.qualification] ?? 99) - (OWNER_QUALIFICATION_RANK[b.qualification] ?? 99));
  const best = ranked[0];
  if (best && (OWNER_QUALIFICATION_RANK[best.qualification] ?? 99) < 99) {
    return { name: titleName(best.name), role: QUALIFICATION_LABEL[best.qualification] ?? "sócio", source: "socio" };
  }
  if (company && (company.natureza === NATUREZA_EMPRESARIO_INDIVIDUAL || isMei)) {
    const name = company.razao.replace(/[\d.\-/]+\s*$/, "").trim();
    // Precisa parecer nome de gente: 2+ palavras, só letras
    if (/^[\p{L}' ]+$/u.test(name) && name.split(/\s+/).length >= 2) {
      return { name: titleName(name), role: isMei ? "titular (MEI)" : "titular", source: "empresario" };
    }
  }
  return null;
}

export type MatchHow = "telefone" | "nome-exato" | "nome-parcial";

export interface Candidate {
  basico: string;
  cnpj: string;
  how: MatchHow;
  fantasia: string;
  bairro: string;
  cep: string;
  email: string;
  cnae: string;
  inicio: string;
}

export type Confidence = "alta" | "media" | "baixa";

export interface Verdict {
  confidence: Confidence | null;
  chosen: Candidate | null;
  reason: string;
}

/** Telefone em mais empresas do que isso é de contador/escritório: não serve para identificar. */
export const SHARED_PHONE_LIMIT = 3;

/**
 * Escolhe a empresa do lead entre os candidatos e diz o quanto confiar.
 * alta  = telefone bate (e não é telefone de contador), ou nome idêntico no mesmo bairro;
 * media = nome idêntico, única empresa com esse nome na cidade;
 * baixa = só nome parecido, ou várias empresas possíveis (vai como sugestão para o analista).
 */
export function decide(cands: Candidate[], lead: { key: string | null; bairro: string | null }): Verdict {
  const distinct = (list: Candidate[]) => [...new Map(list.map((c) => [c.basico, c])).values()];
  const byPhone = distinct(cands.filter((c) => c.how === "telefone"));
  const nameMatches = (c: Candidate) => {
    const k = companyKey(c.fantasia);
    return Boolean(k && lead.key && (k === lead.key || (Math.min(k.length, lead.key.length) >= 6 && (k.includes(lead.key) || lead.key.includes(k)))));
  };

  if (byPhone.length === 1) return { confidence: "alta", chosen: byPhone[0]!, reason: "telefone confere com a Receita" };
  if (byPhone.length > 1 && byPhone.length <= SHARED_PHONE_LIMIT) {
    const named = byPhone.filter(nameMatches);
    if (named.length === 1) return { confidence: "alta", chosen: named[0]!, reason: "telefone e nome conferem" };
  }

  const exact = distinct(cands.filter((c) => c.how === "nome-exato"));
  if (exact.length === 1) {
    const sameBairro = lead.bairro && normPlace(exact[0]!.bairro) === lead.bairro;
    return sameBairro
      ? { confidence: "alta", chosen: exact[0]!, reason: "nome idêntico no mesmo bairro" }
      : { confidence: "media", chosen: exact[0]!, reason: "nome idêntico, única na cidade" };
  }
  if (exact.length > 1 && lead.bairro) {
    const inBairro = exact.filter((c) => normPlace(c.bairro) === lead.bairro);
    if (inBairro.length === 1) return { confidence: "alta", chosen: inBairro[0]!, reason: "nome idêntico no mesmo bairro" };
  }

  const partial = distinct(cands.filter((c) => c.how === "nome-parcial"));
  const pool = exact.length ? exact : partial;
  if (pool.length === 1) return { confidence: "baixa", chosen: pool[0]!, reason: "nome parecido (conferir)" };
  if (pool.length > 1) return { confidence: "baixa", chosen: null, reason: `${pool.length} empresas possíveis (conferir)` };
  if (byPhone.length > SHARED_PHONE_LIMIT) return { confidence: null, chosen: null, reason: "telefone de contador/escritório (várias empresas)" };
  return { confidence: null, chosen: null, reason: "não encontrada" };
}

export function formatCnpj(c: string) {
  return c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : c;
}

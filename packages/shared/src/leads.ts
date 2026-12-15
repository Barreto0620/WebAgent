/**
 * Leads vindos de planilha (arquivo ou link). Funções puras, usadas no painel e na API.
 */
import { zonedParts } from "./business-hours";

export type LeadRow = Record<string, string>;

/** Normaliza nome de coluna: "Mensagem 1" → "mensagem_1", "Negócio" → "negocio". */
export function normalizeKey(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9+]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export interface LeadMapping {
  phone: string | null;
  name: string | null;
  message: string | null;
  channel: string | null;
  day: string | null;
  /** Colunas de acompanhamento: "+3 dias sem resposta" → 3 */
  followups: { column: string; afterDays: number }[];
  /** Respostas prontas para o atendente (ex.: "Se perguntar o preço") */
  script: string[];
  /** Coluna com a resposta para quem diz que não tem interesse */
  noInterest: string | null;
}

const has = (k: string, ...words: string[]) => words.some((w) => k.includes(w));

/** Sugere o mapeamento a partir dos cabeçalhos. */
export function detectMapping(headers: string[]): LeadMapping {
  const keys = headers.map((h) => ({ h, k: normalizeKey(h) }));
  const find = (pred: (k: string) => boolean) => keys.find(({ k }) => pred(k))?.h ?? null;

  const followups = keys
    .map(({ h, k }) => {
      const m = k.match(/^\+?_?(\d{1,2})_?dias?/);
      return m ? { column: h, afterDays: Number(m[1]) } : null;
    })
    .filter((x): x is { column: string; afterDays: number } => x !== null)
    .sort((a, b) => a.afterDays - b.afterDays);

  const script = keys.filter(({ k }) => k.startsWith("se_")).map(({ h }) => h);
  return {
    phone: find((k) => has(k, "telefone", "celular", "whatsapp_numero", "fone", "numero")) ?? find((k) => k === "whatsapp"),
    name: find((k) => has(k, "negocio", "empresa", "nome", "razao_social", "cliente")),
    message: find((k) => /^mensagem(_1)?$/.test(k) || k === "msg") ?? find((k) => k.startsWith("mensagem")),
    channel: find((k) => k === "canal" || k === "origem"),
    day: find((k) => k === "dia" || k === "data" || has(k, "data_envio")),
    followups,
    script,
    noInterest: find((k) => has(k, "nao_tiver_interesse", "sem_interesse")),
  };
}

/** Nota mínima (e quantidade mínima de avaliações) para citar a avaliação do Google na mensagem. */
export const MIN_RATING = 4.5;
export const MIN_REVIEWS = 5;

interface NicheInfo {
  /** Como a pessoa pesquisaria no Google ("clínica de estética") */
  busca?: string;
  /** Plural para "Ajudamos ___ a ..." */
  segmento: string;
  /** A dor que o BookWeb resolve para esse nicho */
  dor: string;
}

/** Nicho → frase. A ordem importa: o primeiro padrão que bater vence. */
const NICHES: [RegExp, NicheInfo][] = [
  [/barbe/, { segmento: "barbearias", dor: "reduzir furos na agenda" }],
  [/sal(a|o)o|cabele|hair/, { segmento: "salões de beleza", dor: "reduzir faltas" }],
  [/fisio/, { segmento: "clínicas de fisioterapia", dor: "reduzir faltas nas sessões" }],
  [/psicolog/, { segmento: "consultórios de psicologia", dor: "reduzir sessões desmarcadas" }],
  [/odont|dentist/, { segmento: "consultórios odontológicos", dor: "reduzir faltas nas consultas" }],
  [/nutri/, { segmento: "consultórios de nutrição", dor: "reduzir faltas nas consultas" }],
  [/podolog/, { segmento: "clínicas de podologia", dor: "reduzir faltas" }],
  [/veterin/, { segmento: "clínicas veterinárias", dor: "reduzir faltas nas consultas" }],
  [/\bpet\b|petshop|tosa/, { segmento: "pet shops", dor: "reduzir horários vagos" }],
  [/estetic/, { busca: "clínica de estética", segmento: "clínicas de estética", dor: "reduzir faltas" }],
  [/unha|manicure|nail/, { segmento: "estúdios de unhas", dor: "reduzir faltas e horários vagos" }],
  [/cilio|sobrancelha|lash|maquia/, { segmento: "estúdios de beleza", dor: "reduzir faltas e horários vagos" }],
  [/tatu|tattoo|piercing/, { segmento: "estúdios de tatuagem", dor: "reduzir furos na agenda" }],
  [/massag|\bspa\b/, { segmento: "espaços de massagem", dor: "reduzir faltas" }],
  [/pilates|yoga|personal|academia|funcional/, { segmento: "estúdios", dor: "reduzir faltas nas aulas" }],
];
const GENERIC_NICHE: NicheInfo = { segmento: "negócios com agenda", dor: "reduzir faltas e horários vagos" };

/** "4,8 (128)", "4.8 · 128 avaliações", "5 ⭐ 1.234" → { nota: 4.8, total: 128 } */
export function parseRating(raw: string | null | undefined): { nota: number; total: number } | null {
  const m = (raw ?? "").match(/([1-5](?:[.,]\d)?)\D+?(\d{1,3}(?:\.\d{3})+|\d+)/);
  if (!m) return null;
  const nota = Number(m[1]!.replace(",", "."));
  const total = Number(m[2]!.replace(/\./g, ""));
  return nota >= 1 && nota <= 5 && total > 0 ? { nota, total } : null;
}

/**
 * Variáveis calculadas a partir da linha (além das colunas), para personalizar a abertura:
 *  - {{avaliacao}} "4,8 ⭐ com 128 avaliações", {{nota}}, {{avaliacoes}}: só com nota ≥ 4,5 e 5+ avaliações
 *    (coluna Google, Avaliações ou Nota);
 *  - {{bairro}}: coluna Bairro ou "Bairro: X" nas observações; {{local}}: bairro, senão a cidade;
 *  - {{busca}}, {{segmento}}, {{dor}}: a partir do nicho (com uma frase geral se o nicho não for conhecido).
 * Uma coluna da planilha com o mesmo nome sempre vence.
 */
export function leadExtras(row: LeadRow): Record<string, string> {
  const byKey = new Map(Object.entries(row).map(([k, v]) => [normalizeKey(k), (v ?? "").trim()]));
  const first = (...keys: string[]) => keys.map((k) => byKey.get(k)).find((v) => v) ?? "";
  const out: Record<string, string> = {};

  const rating = parseRating(first("google", "avaliacoes", "avaliacao", "nota", "nota_google", "google_maps", "maps"));
  if (rating && rating.nota >= MIN_RATING && rating.total >= MIN_REVIEWS) {
    out.nota = rating.nota.toFixed(1).replace(".", ",");
    out.avaliacoes = rating.total.toLocaleString("pt-BR");
    out.avaliacao = `${out.nota} ⭐ com ${out.avaliacoes} ${rating.total === 1 ? "avaliação" : "avaliações"}`;
  }

  const notes = first("obs", "observacao", "observacoes", "notas");
  const bairro = first("bairro") || (notes.match(/bairro\s*:\s*([^.;\n|]+)/i)?.[1]?.trim() ?? "");
  if (bairro) out.bairro = bairro;
  const local = bairro || first("cidade", "municipio");
  if (local) out.local = local;

  const nicho = first("nicho", "segmento", "ramo", "categoria");
  if (nicho) {
    const key = normalizeKey(nicho).replace(/_/g, " ");
    const info = NICHES.find(([re]) => re.test(key))?.[1] ?? GENERIC_NICHE;
    out.busca = info.busca ?? nicho.toLowerCase();
    out.segmento = info.segmento;
    out.dor = info.dor;
  } else {
    out.segmento = GENERIC_NICHE.segmento;
    out.dor = GENERIC_NICHE.dor;
  }

  // Coluna real com o mesmo nome vence a variável calculada
  for (const k of Object.keys(out)) if (byKey.get(k)) delete out[k];
  return out;
}

const VAR = /\{\{\s*([^}]+?)\s*\}\}/g;

/**
 * Substitui {{Coluna}} pelo valor da linha (nome da coluna sem acento, maiúsculas ou espaços)
 * e pelas variáveis calculadas (leadExtras).
 * Trechos entre [[ ]] são opcionais: saem inteiros quando falta algum dado de dentro deles.
 */
export function renderRow(template: string, row: LeadRow): string {
  const byKey = new Map(Object.entries(row).map(([k, v]) => [normalizeKey(k), v ?? ""]));
  for (const [k, v] of Object.entries(leadExtras(row))) if (!byKey.get(k)) byKey.set(k, v);
  const value = (key: string) => (byKey.get(normalizeKey(key)) ?? "").trim();

  const withOptional = template.replace(/\[\[([\s\S]*?)\]\]/g, (_, block: string) => {
    const keys = [...block.matchAll(VAR)].map((m) => m[1]!);
    return keys.some((k) => !value(k)) ? "" : block;
  });
  return withOptional
    .replace(VAR, (_, key: string) => value(key))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
}

/**
 * Interpreta a coluna "Dia" ("26/11", "26/11/2026", "2026-11-26") e devolve o início do dia
 * no fuso informado (ISO UTC). Sem ano: usa o ano atual; se cair mais de 60 dias no passado, o próximo.
 */
export function parseLeadDay(raw: string | null | undefined, now: Date, timeZone: string): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  let d: number, m: number, y: number | null = null;
  let match = v.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
  if (match) {
    d = Number(match[1]);
    m = Number(match[2]);
    if (match[3]) y = Number(match[3].length === 2 ? `20${match[3]}` : match[3]);
  } else if ((match = v.match(/^(\d{4})-(\d{2})-(\d{2})/))) {
    y = Number(match[1]);
    m = Number(match[2]);
    d = Number(match[3]);
  } else {
    return null;
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const today = zonedParts(now, timeZone).isoDate;
  const year = y ?? Number(today.slice(0, 4));
  const iso = (yy: number) => `${yy}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  let date = iso(year);
  if (y === null && new Date(date).getTime() < new Date(today).getTime() - 60 * 86_400_000) date = iso(year + 1);
  const offset = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
    .formatToParts(new Date(`${date}T12:00:00Z`))
    .find((p) => p.type === "timeZoneName")?.value.replace("GMT", "") || "+00:00";
  const out = new Date(`${date}T00:00:00${offset}`);
  return Number.isNaN(out.getTime()) ? null : out.toISOString();
}

/** Resposta clara de "não tenho interesse" / "não quero receber". Conservador de propósito. */
export function isNoInterest(text: string | null | undefined): boolean {
  const t = (text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  return /\b(nao\s+(tenho|temos|tem|ha)\s+(nenhum\s+)?interesse|sem\s+interesse|nao\s+(quero|queremos)\s+(receber|mais|nada)|nao\s+me\s+(mande|envie|mandem|enviem)|pare(m)?\s+de\s+(me\s+)?(mandar|enviar)|nao\s+(mande|envie)\s+mais|remov[ae]\s+(meu|o\s+meu|nosso)\s+(numero|contato))\b/.test(t);
}

export interface LeadOptions extends LeadMapping {
  /** Só linhas cujo canal contém este texto (ex.: "whatsapp"). Vazio = todas. */
  channelValue: string;
  /** "column": mensagem vem da coluna; "template": texto único com {{Coluna}} */
  messageMode: "column" | "template";
  template: string;
  /** Incluir linhas cuja mensagem é roteiro de ligação ("[Ligação] ..."), tirando a marcação. */
  includeCallScripts?: boolean;
}

export interface SkippedRow {
  name: string;
  phone: string;
  reason: string;
}

const CALL_SCRIPT = /^\s*\[(liga[cç][aã]o|ligar)\]\s*/i;

export interface BuiltLead {
  phone: string;
  name: string | null;
  message: string;
  sendAfter: string | null;
  followups: { afterDays: number; text: string }[];
  row: LeadRow;
}

/** Aplica o mapeamento: filtra canal, monta mensagem e acompanhamentos de cada linha. */
export function buildLeads(
  rows: LeadRow[],
  o: LeadOptions,
  now: Date,
  timeZone: string,
): { leads: BuiltLead[]; ignored: { reason: string; count: number }[]; skipped: SkippedRow[]; callScripts: number } {
  const reasons = new Map<string, number>();
  const skipped: SkippedRow[] = [];
  const leads: BuiltLead[] = [];
  const wanted = o.channelValue.trim().toLowerCase();
  let callScripts = 0;

  for (const row of rows) {
    const name = (o.name ? row[o.name] : "")?.trim() ?? "";
    const phone = (o.phone ? row[o.phone] : "")?.trim() ?? "";
    const skip = (reason: string) => {
      reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
      if (skipped.length < 300) skipped.push({ name: name || "(sem nome)", phone, reason });
    };
    if (o.channel && wanted && !(row[o.channel] ?? "").toLowerCase().includes(wanted)) {
      skip(`canal diferente de "${o.channelValue}"`);
      continue;
    }
    if (!phone) {
      skip("sem telefone");
      continue;
    }
    let message = (o.messageMode === "template" ? renderRow(o.template, row) : o.message ? (row[o.message] ?? "") : "").trim();
    if (!message) {
      skip("sem mensagem");
      continue;
    }
    if (CALL_SCRIPT.test(message)) {
      callScripts++;
      if (!o.includeCallScripts) {
        skip("roteiro de ligação");
        continue;
      }
      message = message.replace(CALL_SCRIPT, "").trim();
    }
    leads.push({
      phone,
      name: name || null,
      message,
      sendAfter: o.day ? parseLeadDay(row[o.day], now, timeZone) : null,
      followups: o.followups.map((f) => ({ afterDays: f.afterDays, text: (row[f.column] ?? "").trim() })).filter((f) => f.text),
      row,
    });
  }
  return { leads, ignored: [...reasons.entries()].map(([reason, count]) => ({ reason, count })), skipped, callScripts };
}

/** Quantos envios cabem por dia na janela, dado o intervalo médio (em segundos). */
export function capacityPerDay(windowStart: string, windowEnd: string, avgIntervalS: number, dailyLimit: number): number {
  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const minutes = toMin(windowEnd) - toMin(windowStart);
  if (minutes <= 0 || avgIntervalS <= 0) return 0;
  return Math.max(0, Math.min(dailyLimit, Math.floor((minutes * 60) / avgIntervalS)));
}

/** Converte link de compartilhamento do Google Planilhas em link de exportação CSV da aba indicada. */
export function googleSheetsCsvUrl(link: string): string | null {
  try {
    const u = new URL(link);
    if (u.hostname !== "docs.google.com") return null;
    const m = u.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (!m) return null;
    const gid = u.searchParams.get("gid") ?? u.hash.match(/gid=(\d+)/)?.[1] ?? "0";
    return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv&gid=${gid}`;
  } catch {
    return null;
  }
}

/** CSV com aspas, quebras de linha dentro de células e separador , ou ; (detectado). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.slice(0, src.indexOf("\n") === -1 ? undefined : src.indexOf("\n"));
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Tabela (1ª linha = cabeçalho) → objetos por coluna. */
export function tableToRows(table: string[][]): { headers: string[]; rows: LeadRow[] } {
  const [head = [], ...body] = table;
  const headers = head.map((h, i) => h.trim() || `Coluna ${i + 1}`);
  const rows = body.map((cells) => Object.fromEntries(headers.map((h, i) => [h, (cells[i] ?? "").toString()])));
  return { headers, rows };
}

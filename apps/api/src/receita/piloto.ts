/**
 * Piloto "dono do lead": cruza os leads já importados com os dados abertos do CNPJ (Receita Federal)
 * e mede quantos donos conseguimos identificar. NÃO envia mensagens e NÃO grava nada no banco.
 *
 *   node dist/receita-piloto.js verificar   → confere acesso à Receita, mês, tamanhos e disco (segundos)
 *   node dist/receita-piloto.js piloto      → processa e gera o relatório (1 a 3 horas)
 *
 * Variáveis: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (leitura dos leads),
 * RECEITA_DIR (padrão /data), RECEITA_URL (endereço base), RECEITA_MES (ex.: 2026-12).
 *
 * LGPD: o relatório tem nomes de sócios (dado público da Receita). Fica só no volume do servidor;
 * apague depois de conferir (o próprio relatório mostra o comando).
 */
import { createClient } from "@supabase/supabase-js";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { leadExtras, maskPhone, type LeadRow } from "@webagent/shared";
import { DEFAULT_BASE_URL, download, freeBytes, latestMonthUrl, listZips, remoteSize, zipLines } from "./files";
import {
  companyKey,
  decide,
  formatCnpj,
  leadPhoneKey,
  normPlace,
  parseLeadCity,
  phoneKey,
  pickOwner,
  resolveCities,
  splitReceitaLine,
  type Candidate,
  type Owner,
  type Partner,
  type Verdict,
} from "./match";

const DATA = process.env.RECEITA_DIR || "/data";
const TMP = join(DATA, "tmp");
const MAX_CANDIDATES = 30;
const MIN_FREE_BYTES = 3 * 1024 ** 3;

const t0 = Date.now();
const log = (m: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
const gb = (n: number) => `${(n / 1024 ** 3).toFixed(2)} GB`;

interface Lead {
  name: string;
  phone: string;
  key: string | null;
  phoneKey: string | null;
  city: string;
  bairro: string | null;
  rawCity: string;
  cands: Candidate[];
}

async function loadLeads(): Promise<Lead[]> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltam SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.");
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const seen = new Map<string, Lead>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("campaign_recipients")
      .select("contact_id, lead_name, row_data, contacts!inner(phone)")
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(`Supabase: ${error.message}`);
    for (const r of data ?? []) {
      if (seen.has(r.contact_id)) continue;
      const row = (r.row_data ?? {}) as LeadRow;
      const phone = (r.contacts as unknown as { phone: string }).phone;
      const name = r.lead_name ?? row["Negócio"] ?? "";
      const rawCity = row["Cidade"] ?? row["cidade"] ?? "";
      const place = parseLeadCity(rawCity);
      seen.set(r.contact_id, {
        name,
        phone,
        key: companyKey(name),
        phoneKey: leadPhoneKey(phone),
        city: place.city,
        bairro: place.bairro ?? (normPlace(leadExtras(row).bairro) || null),
        rawCity,
        cands: [],
      });
    }
    if (!data || data.length < 1000) break;
  }
  return [...seen.values()];
}

function pick(zips: string[], prefix: string) {
  return zips.filter((z) => new RegExp(`^${prefix}\\d*\\.zip$`, "i").test(z));
}

async function withZip(monthUrl: string, name: string, fn: (lines: AsyncGenerator<string>) => Promise<void>) {
  const started = Date.now();
  log(`baixando ${name}…`);
  const file = await download(monthUrl + name, TMP, log);
  log(`lendo ${name}…`);
  await fn(zipLines(file));
  await rm(file, { force: true });
  log(`${name} ok em ${Math.round((Date.now() - started) / 1000)}s (arquivo apagado)`);
}

async function municipios(monthUrl: string, zips: string[]): Promise<Map<string, string>> {
  const name = pick(zips, "Municipios")[0];
  if (!name) throw new Error("Municipios.zip não encontrado na pasta do mês.");
  const map = new Map<string, string>();
  await withZip(monthUrl, name, async (lines) => {
    for await (const l of lines) {
      const [code, city] = splitReceitaLine(l);
      if (code && city) map.set(code, city);
    }
  });
  if (map.size < 5000) throw new Error(`Municipios.zip com formato inesperado (${map.size} linhas). Pare e me avise.`);
  return map;
}

async function verificar() {
  const base = process.env.RECEITA_URL || DEFAULT_BASE_URL;
  log(`endereço base: ${base}`);
  const month = await latestMonthUrl(base, process.env.RECEITA_MES);
  log(`mês mais recente: ${month}`);
  const zips = await listZips(month);
  const needed = [...pick(zips, "Estabelecimentos"), ...pick(zips, "Empresas"), ...pick(zips, "Socios"), ...pick(zips, "Simples"), ...pick(zips, "Municipios")];
  if (pick(zips, "Estabelecimentos").length === 0) throw new Error(`Nenhum Estabelecimentos*.zip em ${month}. Arquivos: ${zips.join(", ") || "nenhum"}`);
  let total = 0;
  let biggest = 0;
  for (const z of needed) {
    const s = (await remoteSize(month + z)) ?? 0;
    total += s;
    biggest = Math.max(biggest, s);
    log(`  ${z.padEnd(22)} ${s ? gb(s) : "tamanho desconhecido"}`);
  }
  const free = await freeBytes(DATA);
  log(`total a baixar: ${gb(total)} · maior arquivo: ${gb(biggest)} · disco livre em ${DATA}: ${gb(free)}`);
  if (free < Math.max(MIN_FREE_BYTES, biggest * 1.5)) throw new Error("Pouco espaço em disco para o processamento.");

  const leads = await loadLeads();
  log(`leads no banco: ${leads.length} (com telefone válido: ${leads.filter((l) => l.phoneKey).length})`);
  const muni = await municipios(month, zips);
  const cities = resolveCities(leads.map((l) => l.city), muni);
  for (const c of new Set(leads.map((l) => l.city))) {
    const codes = cities.get(c);
    log(`  cidade "${c}" → ${codes ? codes.map((k) => `${k} (${muni.get(k)})`).join(", ") : "NÃO ENCONTRADA"}`);
  }
  log("✔ verificação concluída: pode rodar o piloto.");
}

async function piloto() {
  const base = process.env.RECEITA_URL || DEFAULT_BASE_URL;
  const month = await latestMonthUrl(base, process.env.RECEITA_MES);
  const zips = await listZips(month);
  log(`mês: ${month}`);

  const leads = await loadLeads();
  log(`leads: ${leads.length}`);
  const muni = await municipios(month, zips);
  const cityCodes = resolveCities(leads.map((l) => l.city), muni);
  const cityOf = new Map<string, string>(); // código Receita → cidade do lead
  for (const [city, codes] of cityCodes) for (const c of codes) cityOf.set(c, city);

  const byPhone = new Map<string, Lead[]>();
  const byKey = new Map<string, Lead[]>();
  const byCity = new Map<string, Lead[]>();
  for (const l of leads) {
    if (l.phoneKey) byPhone.set(l.phoneKey, [...(byPhone.get(l.phoneKey) ?? []), l]);
    if (l.key) byKey.set(l.key, [...(byKey.get(l.key) ?? []), l]);
    if (l.key && l.key.length >= 6) byCity.set(l.city, [...(byCity.get(l.city) ?? []), l]);
  }
  const add = (l: Lead, c: Candidate) => {
    if (l.cands.length < MAX_CANDIDATES) l.cands.push(c);
  };

  // 1) Estabelecimentos: telefone (todo o estado de SP) e nome (cidades dos leads), só empresas ativas
  let rows = 0;
  let sp = 0;
  for (const z of pick(zips, "Estabelecimentos")) {
    await withZip(month, z, async (lines) => {
      for await (const line of lines) {
        rows++;
        if (!line.includes('"SP";"')) continue;
        const f = splitReceitaLine(line);
        if (f[19] !== "SP" || f[5] !== "02") continue;
        sp++;
        const cand = (how: Candidate["how"]): Candidate => ({
          basico: f[0]!,
          cnpj: `${f[0]}${f[1]}${f[2]}`,
          how,
          fantasia: f[4] ?? "",
          bairro: f[17] ?? "",
          cep: f[18] ?? "",
          email: (f[27] ?? "").toLowerCase(),
          cnae: f[11] ?? "",
          inicio: f[10] ?? "",
        });
        for (const [ddd, tel] of [[f[21], f[22]], [f[23], f[24]]] as const) {
          const k = ddd && tel ? phoneKey(ddd, tel) : null;
          for (const l of (k && byPhone.get(k)) || []) add(l, cand("telefone"));
        }
        const city = cityOf.get(f[20] ?? "");
        const k = city ? companyKey(f[4]) : null;
        if (!city || !k) continue;
        for (const l of byKey.get(k) ?? []) if (l.city === city) add(l, cand("nome-exato"));
        if (k.length < 6) continue;
        for (const l of byCity.get(city) ?? []) {
          if (l.key !== k && (k.includes(l.key!) || l.key!.includes(k))) add(l, cand("nome-parcial"));
        }
      }
    });
    log(`  linhas lidas até agora: ${rows.toLocaleString("pt-BR")} (ativas em SP: ${sp.toLocaleString("pt-BR")})`);
  }
  if (rows < 1_000_000) throw new Error(`Estabelecimentos com poucas linhas (${rows}): formato inesperado. Pare e me avise.`);

  const verdicts = new Map<Lead, Verdict>();
  for (const l of leads) verdicts.set(l, decide(l.cands, { key: l.key, bairro: l.bairro }));
  const wanted = new Set([...verdicts.values()].map((v) => v.chosen?.basico).filter((b): b is string => Boolean(b)));
  log(`empresas escolhidas: ${wanted.size}. Buscando razão social, MEI e sócios…`);

  // 2) Empresas, Simples e Sócios só das escolhidas (filtro pelo CNPJ básico antes de abrir a linha)
  const companies = new Map<string, { razao: string; natureza: string }>();
  for (const z of pick(zips, "Empresas")) {
    await withZip(month, z, async (lines) => {
      for await (const line of lines) {
        if (!wanted.has(line.slice(1, 9))) continue;
        const f = splitReceitaLine(line);
        companies.set(f[0]!, { razao: f[1] ?? "", natureza: f[2] ?? "" });
      }
    });
  }
  const mei = new Set<string>();
  for (const z of pick(zips, "Simples")) {
    await withZip(month, z, async (lines) => {
      for await (const line of lines) {
        if (!wanted.has(line.slice(1, 9))) continue;
        const f = splitReceitaLine(line);
        if (f[4] === "S") mei.add(f[0]!);
      }
    });
  }
  const partners = new Map<string, Partner[]>();
  for (const z of pick(zips, "Socios")) {
    await withZip(month, z, async (lines) => {
      for await (const line of lines) {
        if (!wanted.has(line.slice(1, 9))) continue;
        const f = splitReceitaLine(line);
        if (f[1] !== "2") continue; // só pessoa física
        partners.set(f[0]!, [...(partners.get(f[0]!) ?? []), { name: f[2] ?? "", qualification: f[4] ?? "" }]);
      }
    });
  }

  // 3) Relatório
  type Row = { lead: Lead; v: Verdict; owner: Owner | null; isMei: boolean };
  const result: Row[] = leads.map((lead) => {
    const v = verdicts.get(lead)!;
    const b = v.chosen?.basico;
    const isMei = b ? mei.has(b) : false;
    return { lead, v, isMei, owner: b ? pickOwner(partners.get(b) ?? [], companies.get(b) ?? null, isMei) : null };
  });

  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const header = ["Lead", "Cidade", "Telefone", "Confiança", "Como achou", "CNPJ", "Razão social", "Nome fantasia", "MEI", "Responsável", "Cargo", "E-mail (Receita)", "Candidatos"];
  const csv = [
    header.join(";"),
    ...result.map(({ lead, v, owner, isMei }) =>
      [
        lead.name,
        lead.rawCity,
        maskPhone(lead.phone),
        v.confidence ?? "-",
        v.reason,
        v.chosen ? formatCnpj(v.chosen.cnpj) : "",
        v.chosen ? (companies.get(v.chosen.basico)?.razao ?? "") : "",
        v.chosen?.fantasia ?? "",
        v.chosen ? (isMei ? "sim" : "não") : "",
        owner?.name ?? "",
        owner?.role ?? "",
        v.chosen?.email ?? "",
        String(new Set(lead.cands.map((c) => c.basico)).size),
      ]
        .map((x) => esc(String(x)))
        .join(";"),
    ),
  ].join("\r\n");
  await writeFile(join(DATA, "piloto-resultado.csv"), `\uFEFF${csv}`, "utf8");

  const n = leads.length;
  const pct = (x: number) => `${x} (${n ? Math.round((x / n) * 100) : 0}%)`;
  const count = (fn: (r: Row) => boolean) => result.filter(fn).length;
  const summary = [
    `PILOTO DONO DO LEAD · dados da Receita ${month.split("/").filter(Boolean).pop()} · ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
    `Leads analisados:                 ${n}`,
    `Empresa encontrada (qualquer):    ${pct(count((r) => Boolean(r.v.chosen)))}`,
    `  confiança alta:                 ${pct(count((r) => r.v.confidence === "alta"))}`,
    `  confiança média:                ${pct(count((r) => r.v.confidence === "media"))}`,
    `  confiança baixa (conferir):     ${pct(count((r) => r.v.confidence === "baixa"))}`,
    `  pelo telefone:                  ${pct(count((r) => r.v.chosen?.how === "telefone"))}`,
    `Dono identificado (qualquer):     ${pct(count((r) => Boolean(r.owner)))}`,
    `  ★ dono + confiança alta/média:  ${pct(count((r) => Boolean(r.owner) && (r.v.confidence === "alta" || r.v.confidence === "media")))}  ← usaríamos nas mensagens`,
    `  sócio (empresa com QSA):        ${pct(count((r) => r.owner?.source === "socio"))}`,
    `  titular de MEI/individual:      ${pct(count((r) => r.owner?.source === "empresario"))}`,
    `E-mail cadastrado na Receita:     ${pct(count((r) => Boolean(r.v.chosen?.email)))}`,
    `Telefone de contador (descartado): ${count((r) => r.v.reason.startsWith("telefone de contador"))}`,
    `Tempo total: ${Math.round((Date.now() - t0) / 60_000)} min · linhas lidas: ${rows.toLocaleString("pt-BR")}`,
    "",
    `Detalhes: ${join(DATA, "piloto-resultado.csv")} (contém nomes de sócios: apague depois de conferir)`,
  ].join("\n");
  await writeFile(join(DATA, "piloto-resumo.txt"), summary, "utf8");
  console.log(`\n${summary}`);
}

const mode = process.argv[2] ?? "verificar";
const run = mode === "piloto" ? piloto : mode === "verificar" ? verificar : null;
if (!run) {
  console.error('Use: verificar | piloto');
  process.exit(2);
}
run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(`✘ ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  });

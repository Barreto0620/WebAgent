import { createWriteStream } from "node:fs";
import { mkdir, rm, stat, statfs } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { join } from "node:path";
import yauzl from "yauzl";

export const DEFAULT_BASE_URL = "https://arquivos.receitafederal.gov.br/dados/cnpj/dados_abertos_cnpj/";
const UA = "WebAgent-dados-abertos/1.0";
const STALL_MS = 90_000;
const MAX_ATTEMPTS = 12;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch com erro legível ("fetch failed" vira endereço + causa, ex.: ENOTFOUND, ETIMEDOUT). */
async function get(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, headers: { "user-agent": UA, ...(init?.headers ?? {}) } });
  } catch (err) {
    const cause = (err as { cause?: { code?: string; message?: string } }).cause;
    throw new Error(`Não consegui acessar ${url}: ${cause?.code ?? cause?.message ?? (err as Error).message}`);
  }
}

/** Links de uma listagem de diretório (formato Apache, usado pela Receita). */
function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"?#]+)"/gi)].map((m) => decodeURIComponent(m[1]!));
}

/** Pasta do mês mais recente (ex.: .../2026-12/). RECEITA_MES força um mês. */
export async function latestMonthUrl(baseUrl: string, forced?: string): Promise<string> {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  if (forced) return `${base}${forced.replace(/\/?$/, "/")}`;
  const res = await get(base);
  if (!res.ok) throw new Error(`A Receita respondeu ${res.status} em ${base}`);
  const months = hrefs(await res.text())
    .map((h) => h.replace(/^.*\/(?=\d{4}-\d{2}\/?$)/, ""))
    .filter((h) => /^\d{4}-\d{2}\/?$/.test(h))
    .map((h) => h.replace(/\/?$/, "/"))
    .sort();
  if (!months.length) {
    throw new Error(`Não encontrei pastas de mês (AAAA-MM) em ${base}. A Receita pode ter mudado o endereço: confira e rode com RECEITA_URL=<novo endereço>.`);
  }
  return `${base}${months.at(-1)}`;
}

/** Arquivos .zip da pasta do mês. */
export async function listZips(monthUrl: string): Promise<string[]> {
  const res = await get(monthUrl);
  if (!res.ok) throw new Error(`A Receita respondeu ${res.status} em ${monthUrl}`);
  return [...new Set(hrefs(await res.text()).map((h) => h.split("/").pop()!).filter((h) => /\.zip$/i.test(h)))].sort();
}

export async function remoteSize(url: string): Promise<number | null> {
  const res = await get(url, { method: "HEAD" });
  if (!res.ok) return null;
  const n = Number(res.headers.get("content-length"));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function freeBytes(dir: string): Promise<number> {
  await mkdir(dir, { recursive: true });
  const s = await statfs(dir);
  return s.bavail * s.bsize;
}

/**
 * Baixa para o disco retomando de onde parou (Range) quando a conexão cai ou trava.
 * Confere o tamanho final com o informado pelo servidor.
 */
export async function download(url: string, dir: string, log: (m: string) => void): Promise<string> {
  await mkdir(dir, { recursive: true });
  const file = join(dir, url.split("/").pop()!);
  const total = await remoteSize(url);
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const have = await stat(file).then((s) => s.size).catch(() => 0);
    if (total && have === total) return file;
    if (total && have > total) await rm(file, { force: true });
    const ctrl = new AbortController();
    let timer = setTimeout(() => ctrl.abort(), STALL_MS);
    try {
      const res = await get(url, { headers: have > 0 && total ? { range: `bytes=${have}-` } : {}, signal: ctrl.signal });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const append = res.status === 206;
      const body = Readable.fromWeb(res.body as never);
      body.on("data", () => {
        clearTimeout(timer);
        timer = setTimeout(() => ctrl.abort(), STALL_MS);
      });
      await pipeline(body, createWriteStream(file, { flags: append ? "a" : "w" }));
      clearTimeout(timer);
      const size = (await stat(file)).size;
      if (!total || size === total) return file;
      throw new Error(`arquivo incompleto (${size} de ${total} bytes)`);
    } catch (err) {
      clearTimeout(timer);
      const wait = Math.min(120_000, 5_000 * attempt);
      log(`  download de ${url.split("/").pop()} falhou (${err instanceof Error ? err.message : err}); tentativa ${attempt}/${MAX_ATTEMPTS}, retomando em ${wait / 1000}s`);
      await sleep(wait);
    }
  }
  throw new Error(`Não consegui baixar ${url} depois de ${MAX_ATTEMPTS} tentativas.`);
}

/**
 * Lê as linhas do CSV dentro do ZIP (ISO-8859-1), sem descompactar em disco.
 * Aceita ZIP64 (arquivos acima de 4 GB descompactados).
 */
export async function* zipLines(file: string): AsyncGenerator<string> {
  const zip = await new Promise<yauzl.ZipFile>((ok, ko) => yauzl.open(file, { lazyEntries: true, autoClose: true }, (e, z) => (e ? ko(e) : ok(z!))));
  const entry = await new Promise<yauzl.Entry>((ok, ko) => {
    zip.once("entry", ok);
    zip.once("error", ko);
    zip.once("end", () => ko(new Error(`${file}: ZIP vazio`)));
    zip.readEntry();
  });
  const stream = await new Promise<NodeJS.ReadableStream>((ok, ko) => zip.openReadStream(entry, (e, s) => (e ? ko(e) : ok(s!))));
  let rest = "";
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    const text = rest + chunk.toString("latin1");
    const lines = text.split("\n");
    rest = lines.pop() ?? "";
    for (const l of lines) if (l) yield l;
  }
  if (rest) yield rest;
  zip.close();
}

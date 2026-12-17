import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import type { NextConfig } from "next";

// Raiz do monorepo. fileURLToPath (e não URL.pathname) para funcionar no Windows
// e em caminhos com espaço: pathname devolve "/C:/Users/Nome%20Sobrenome/...".
const rootDir = fileURLToPath(new URL("../../", import.meta.url));

// Em desenvolvimento o .env fica na raiz (cp .env.example .env), mas o Next só lê
// o .env da pasta apps/web. Carrega o da raiz sem sobrescrever o que já existir.
const rootEnv = `${rootDir}.env`;
const rootEnvFound = existsSync(rootEnv);
if (rootEnvFound) {
  for (const [k, v] of Object.entries(parseEnv(readEnvText(rootEnv)))) process.env[k] ??= v;
}

/**
 * Lê o .env aceitando UTF-8 (com ou sem BOM) e UTF-16. No Windows, o PowerShell 5
 * (">" e Out-File) e o Bloco de Notas ("Unicode") gravam em UTF-16, que o Node não lê.
 */
function readEnvText(file: string): string {
  const buf = readFileSync(file);
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString("utf16le");
  if (buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.subarray(2)).swap16().toString("utf16le");
  return buf.toString("utf8").replace(/^\uFEFF/, "");
}

// Em desenvolvimento, falha logo com uma mensagem clara em vez de quebrar em cada página.
// (No build do Docker as variáveis chegam por ARG/ENV e NODE_ENV é "production".)
if (process.env.NODE_ENV !== "production") {
  const missing = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"].filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(
      `Faltam variáveis de ambiente: ${missing.join(", ")}.\n` +
        (rootEnvFound
          ? `O arquivo ${rootEnv} existe, mas essas variáveis não estão nele (ou estão vazias). Confira os nomes e os valores.`
          : `Crie o arquivo ${rootEnv} a partir do .env.example (no Windows: Copy-Item .env.example .env). ` +
            `O nome deve ser exatamente ".env", sem ".txt" no final.`) +
        ` Depois reinicie o pnpm dev.`,
    );
  }
}

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  transpilePackages: ["@webagent/shared"],
  serverExternalPackages: ["exceljs"],
  experimental: {
    // Planilhas de leads são enviadas por server action
    serverActions: { bodySizeLimit: "15mb" },
    // Voltar a uma aba visitada há pouco abre na hora (dados recarregam em segundo plano ao salvar algo)
    staleTimes: { dynamic: 30, static: 180 },
  },
  outputFileTracingRoot: rootDir,
  images: { remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }, { protocol: "https", hostname: "pps.whatsapp.net" }] },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Service worker: sempre a versão mais nova (atualizações chegam na hora) e só código próprio
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default config;

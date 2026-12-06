import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// Raiz do monorepo. fileURLToPath (e não URL.pathname) para funcionar no Windows
// e em caminhos com espaço: pathname devolve "/C:/Users/Nome%20Sobrenome/...".
const rootDir = fileURLToPath(new URL("../../", import.meta.url));

// Em desenvolvimento o .env fica na raiz (cp .env.example .env), mas o Next só lê
// o .env da pasta apps/web. Carrega o da raiz sem sobrescrever o que já existir.
const rootEnv = `${rootDir}.env`;
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// Em desenvolvimento, falha logo com uma mensagem clara em vez de quebrar em cada página.
// (No build do Docker as variáveis chegam por ARG/ENV e NODE_ENV é "production".)
if (process.env.NODE_ENV !== "production") {
  const missing = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"].filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(
      `Faltam variáveis de ambiente: ${missing.join(", ")}.\n` +
        `Crie o arquivo ${rootEnv} a partir do .env.example (no Windows: Copy-Item .env.example .env) ` +
        `e reinicie o pnpm dev. Atenção: o nome deve ser exatamente ".env", sem ".txt" no final.`,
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
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default config;

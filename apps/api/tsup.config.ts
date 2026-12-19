import { defineConfig } from "tsup";

export default defineConfig({
  // receita-piloto: programa avulso (dados abertos do CNPJ), não roda junto com a API
  entry: { index: "src/index.ts", "receita-piloto": "src/receita/piloto.ts" },
  format: ["esm"],
  platform: "node",
  target: "node22",
  sourcemap: true,
  clean: true,
  // O pacote compartilhado é TypeScript puro: entra no bundle.
  noExternal: ["@webagent/shared"],
});

import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "WebAgent · WebCash",
    short_name: "WebAgent",
    description: "Atendimento e mensageria da WebCash Company",
    start_url: "/atendimento",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#070908",
    theme_color: "#0a0d0b",
    lang: "pt-BR",
    dir: "ltr",
    categories: ["business", "productivity"],
    prefer_related_applications: false,
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Atalhos ao segurar o ícone do app (Android e computador)
    shortcuts: [
      { name: "Conversas", short_name: "Conversas", url: "/atendimento", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Contatos", short_name: "Contatos", url: "/contatos", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Início", short_name: "Início", url: "/dashboard", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
  };
}

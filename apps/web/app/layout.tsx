import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Toaster } from "sonner";
import { CookieBanner } from "@/components/cookie-banner";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "WebAgent", template: "%s · WebAgent" },
  description: "Central de atendimento e mensageria da WebCash Company.",
  applicationName: "WebAgent",
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
  manifest: "/manifest.webmanifest",
  // iPhone: abre em tela cheia pelo ícone da Tela de Início, com a barra de status sobre o app
  appleWebApp: { capable: true, title: "WebAgent", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false, email: false, address: false },
  other: { "mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Android: o teclado encolhe a página (o campo de mensagem fica visível, como no WhatsApp)
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0d0b" },
    { media: "(prefers-color-scheme: light)", color: "#f5f7f5" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const theme = store.get("wa_theme")?.value === "light" ? "light" : "dark";
  const hasConsent = Boolean(store.get("wa_consent")?.value);
  return (
    <html lang="pt-BR" data-theme={theme} suppressHydrationWarning>
      <body className="min-h-dvh">
        {children}
        <Toaster position="top-center" theme={theme} richColors closeButton offset={{ top: "calc(env(safe-area-inset-top) + 12px)" }} mobileOffset={{ top: "calc(env(safe-area-inset-top) + 8px)" }} />
        {!hasConsent && <CookieBanner />}
      </body>
    </html>
  );
}

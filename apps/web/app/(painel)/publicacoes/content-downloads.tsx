"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Download } from "lucide-react";
import type { PostMedia } from "@webagent/shared";
import { getBrowserClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

type Media = Pick<PostMedia, "path" | "kind">;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function fileName(base: string, index: number, path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "bin";
  return `${base}-${String(index + 1).padStart(2, "0")}.${ext}`;
}

function clickDownload(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Baixa um arquivo do bucket com nome amigável (Content-Disposition: attachment). */
export async function downloadOne(path: string, base: string, index: number) {
  const supabase = getBrowserClient();
  const name = fileName(base, index, path);
  const { data, error } = await supabase.storage.from("social").createSignedUrl(path, 600, { download: name });
  if (error || !data) throw new Error("Não foi possível gerar o link do arquivo.");
  clickDownload(data.signedUrl, name);
}

/** Barra de ações: baixar mídia + legenda (.txt) e copiar legenda. */
export function ContentDownloads({ media, caption, base, compact = false }: { media: Media[]; caption: string; base: string; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const total = media.length + (caption ? 1 : 0);

  async function downloadAll() {
    if (!total) return;
    setBusy(true);
    let failed = 0;
    try {
      for (const [i, m] of media.entries()) {
        try {
          await downloadOne(m.path, base, i);
        } catch {
          failed++;
        }
        // Intervalo curto: navegadores bloqueiam vários downloads disparados juntos
        await sleep(450);
      }
      if (caption) {
        const url = URL.createObjectURL(new Blob([caption], { type: "text/plain;charset=utf-8" }));
        clickDownload(url, `${base}-legenda.txt`);
        setTimeout(() => URL.revokeObjectURL(url), 5_000);
      }
      if (failed) toast.error(`${failed} arquivo(s) não puderam ser baixados.`);
      else toast.success(`${total} arquivo(s) baixado(s).`, { description: "Se o navegador perguntar, permita vários downloads deste site." });
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(caption);
      setCopied(true);
      toast.success("Legenda copiada.");
      setTimeout(() => setCopied(false), 2_000);
    } catch {
      toast.error("Não foi possível copiar. Selecione o texto manualmente.");
    }
  }

  if (!total) return null;
  return (
    <span className="flex flex-wrap gap-2">
      {caption && (
        <Button size="sm" variant="ghost" onClick={() => void copy()}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {compact ? "Copiar" : "Copiar legenda"}
        </Button>
      )}
      <Button size="sm" variant="secondary" loading={busy} onClick={() => void downloadAll()}>
        <Download className="size-4" /> {compact ? "Baixar" : "Baixar tudo"} ({total})
      </Button>
    </span>
  );
}

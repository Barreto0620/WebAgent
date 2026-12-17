import { MoreVertical, PlusSquare, Share } from "lucide-react";
import type { Platform } from "./pwa-provider";

/** Passo a passo para instalar o app (iPhone precisa disso para receber notificações). */
export function InstallSteps({ platform }: { platform: Platform }) {
  const steps =
    platform === "ios"
      ? [
          <>Abra o WebAgent no <strong>Safari</strong> e toque em <Share className="mx-0.5 inline size-4 -translate-y-px text-primary" aria-label="Compartilhar" /> <strong>Compartilhar</strong>.</>,
          <>Escolha <PlusSquare className="mx-0.5 inline size-4 -translate-y-px text-primary" aria-hidden /> <strong>Adicionar à Tela de Início</strong> e confirme.</>,
          <>Abra pelo novo ícone <strong>WebAgent</strong> e ative as notificações.</>,
        ]
      : platform === "android"
        ? [
            <>No Chrome, toque em <MoreVertical className="mx-0.5 inline size-4 -translate-y-px text-primary" aria-label="Menu" /> (menu do navegador).</>,
            <>Escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.</>,
            <>Abra pelo ícone <strong>WebAgent</strong>: fica em tela cheia, como um aplicativo.</>,
          ]
        : [
            <>No Chrome ou Edge, clique no ícone de instalar na barra de endereço.</>,
            <>Confirme em <strong>Instalar</strong>.</>,
            <>O WebAgent abre em janela própria e avisa mesmo minimizado.</>,
          ];
  return (
    <ol className="flex flex-col gap-2 text-[13px]">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-2.5">
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary/15 text-[11px] font-bold text-primary tabular">{i + 1}</span>
          <span className="leading-5">{s}</span>
        </li>
      ))}
    </ol>
  );
}

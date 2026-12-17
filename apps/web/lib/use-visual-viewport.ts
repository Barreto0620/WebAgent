"use client";
import { useEffect } from "react";

/**
 * Altura real visível da tela (desconta o teclado do celular).
 * Grava --vvh e --vvt no <html> enquanto o componente está montado:
 * no iPhone o teclado não encolhe a página, então o chat em tela cheia usa esses valores
 * para o campo de mensagem ficar sempre logo acima do teclado, como no WhatsApp.
 */
export function useVisualViewportVars(enabled = true) {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!enabled || !vv) return;
    const root = document.documentElement;
    let frame = 0;
    const apply = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        root.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
        root.style.setProperty("--vvt", `${Math.round(vv.offsetTop)}px`);
        // Teclado aberto: tira o respiro da barra inferior do iPhone embaixo do campo de mensagem
        root.dataset.keyboard = window.innerHeight - vv.height > 120 ? "true" : "false";
      });
    };
    apply();
    vv.addEventListener("resize", apply);
    vv.addEventListener("scroll", apply);
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener("resize", apply);
      vv.removeEventListener("scroll", apply);
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--vvt");
      delete root.dataset.keyboard;
    };
  }, [enabled]);
}

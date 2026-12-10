import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";

/** Cookie com os sistemas em que a pessoa ocultou o "Primeiros passos" (escolha explícita dela). */
export const GUIDE_COOKIE = "wa_guide_hidden";

export async function readHiddenGuides(): Promise<string[]> {
  const raw = (await cookies()).get(GUIDE_COOKIE)?.value ?? "";
  return raw.split(",").filter((x) => z.uuid().safeParse(x).success);
}

/** Cookie com as áreas em que a pessoa recolheu o quadro "Como funciona". */
export const HELP_COOKIE = "wa_help_closed";

export async function readClosedHelp(): Promise<string[]> {
  const raw = (await cookies()).get(HELP_COOKIE)?.value ?? "";
  return raw.split(",").filter((x) => /^\/[a-z-]+$/.test(x));
}

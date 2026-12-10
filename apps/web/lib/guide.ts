import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";

/** Cookie com os sistemas em que a pessoa ocultou o "Primeiros passos" (escolha explícita dela). */
export const GUIDE_COOKIE = "wa_guide_hidden";

export async function readHiddenGuides(): Promise<string[]> {
  const raw = (await cookies()).get(GUIDE_COOKIE)?.value ?? "";
  return raw.split(",").filter((x) => z.uuid().safeParse(x).success);
}

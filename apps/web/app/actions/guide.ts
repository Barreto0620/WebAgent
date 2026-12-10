"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { GUIDE_COOKIE, HELP_COOKIE, readClosedHelp, readHiddenGuides } from "@/lib/guide";

/** Oculta ou mostra o "Primeiros passos" do sistema para esta pessoa. */
export async function setGuideHidden(systemId: string, hidden: boolean) {
  if (!z.uuid().safeParse(systemId).success) return;
  const current = new Set(await readHiddenGuides());
  if (hidden) current.add(systemId);
  else current.delete(systemId);
  (await cookies()).set(GUIDE_COOKIE, [...current].slice(-20).join(","), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
  revalidatePath("/dashboard");
}

/** Recolhe ou abre o quadro "Como funciona" de uma área. */
export async function setHelpClosed(area: string, closed: boolean) {
  if (!/^\/[a-z-]+$/.test(area)) return;
  const current = new Set(await readClosedHelp());
  if (closed) current.add(area);
  else current.delete(area);
  (await cookies()).set(HELP_COOKIE, [...current].join(","), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
}

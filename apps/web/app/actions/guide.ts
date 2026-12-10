"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { GUIDE_COOKIE, readHiddenGuides } from "@/lib/guide";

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

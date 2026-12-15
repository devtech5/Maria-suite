"use server";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { themeValide } from "@/lib/theme";

import { lireSession } from "./session";

/**
 * Retient sur le compte le thème que la personne vient de choisir.
 *
 * Une préférence d'affichage, pas une donnée métier : ni trace d'audit, ni
 * journal de réplication. Sans session, rien n'est écrit — le navigateur
 * garde de toute façon sa copie.
 */
export async function enregistrerTheme(valeur: string): Promise<void> {
  const session = await lireSession();
  if (!session) return;
  const theme = themeValide(valeur);
  await db
    .update(users)
    .set({ theme, updatedAt: new Date() })
    .where(eq(users.id, session.userId));
}

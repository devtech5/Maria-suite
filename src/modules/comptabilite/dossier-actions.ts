"use server";

import { revalidatePath } from "next/cache";

import { exigerEntreprise } from "@/lib/auth/dal";
import { refusDroit } from "@/lib/droits/garde";

import { enregistrerNotePour, reprendrePour, transmettrePour } from "./dossier";

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

async function operer(travail: (ctx: Awaited<ReturnType<typeof exigerEntreprise>>) => Promise<string>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("comptabilite.ecriture.enregistrer");
  if (refus) return { ok: false, message: refus.erreur };
  try {
    const message = await travail(session);
    revalidatePath("/comptabilite/dossiers", "layout");
    return { ok: true, message };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible = message && !message.startsWith("Failed query") && message.length < 240;
    if (!lisible) console.error("Dossier mensuel : opération refusée", erreur);
    return { ok: false, message: lisible ? message : "L'opération n'a pas abouti. Réessayez." };
  }
}

export async function enregistrerNote(mois: string, note: string): Promise<Resultat> {
  return operer(async (s) => {
    await enregistrerNotePour(s.organizationId, s.userId, mois, String(note));
    return "Note enregistrée.";
  });
}

export async function transmettre(mois: string, note: string): Promise<Resultat> {
  return operer(async (s) => {
    await transmettrePour(s.organizationId, { userId: s.userId, nom: s.nom }, mois, String(note), new Date().toISOString().slice(0, 10));
    return "Dossier transmis à la direction.";
  });
}

export async function reprendre(mois: string): Promise<Resultat> {
  return operer(async (s) => {
    await reprendrePour(s.organizationId, s.userId, mois);
    return "Dossier repris : relisez-le, puis transmettez-le de nouveau.";
  });
}

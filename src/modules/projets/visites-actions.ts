"use server";

import { revalidatePath } from "next/cache";

import { urlSignee } from "@/lib/stockage";

import { attenduSur } from "@/modules/documents/visas/ecran";
import { ficheRapportVisite } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

import { aujourdhuiLocal } from "./journal";
import { accesVisites } from "./visites-acces";
import { estIdentifiant, type ActeurVisite } from "./visites-regles";
import { cheminsPhotosVisite, recevoirPiecePour, relireVisitePour, supprimerVisitePour, visiteDe } from "./visites";

export type Resultat = { ok: boolean; message: string };

async function sur(id: string, travail: (org: string, acteur: ActeurVisite) => Promise<string>): Promise<Resultat> {
  const a = await accesVisites();
  if (!a.consulter || !estIdentifiant(id)) return { ok: false, message: "Rapport introuvable." };
  try {
    const message = await travail(a.session.organizationId, a.acteur);
    revalidatePath("/projets", "layout");
    return { ok: true, message };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    if (message && !message.startsWith("Failed query") && message.length < 260) return { ok: false, message };
    console.error("Rapport de visite", erreur);
    return { ok: false, message: "L'opération n'a pas abouti. Réessayez." };
  }
}

export async function validerVisite(id: string, mot: string): Promise<Resultat> {
  return sur(id, async (org, acteur) => {
    await relireVisitePour(org, acteur, id, "valide", mot);
    return "Rapport validé.";
  });
}

export async function renvoyerVisite(id: string, motif: string): Promise<Resultat> {
  return sur(id, async (org, acteur) => {
    await relireVisitePour(org, acteur, id, "a_corriger", motif);
    return "Rapport renvoyé à son auteur.";
  });
}

export async function recevoirPiece(id: string, nom: string, recue: boolean): Promise<Resultat> {
  return sur(id, async (org, acteur) => {
    await recevoirPiecePour(org, acteur, id, nom, recue === true, aujourdhuiLocal());
    return recue ? "Pièce reçue." : "Pièce de nouveau attendue.";
  });
}

export async function supprimerVisite(id: string): Promise<Resultat> {
  return sur(id, async (org, acteur) => {
    await supprimerVisitePour(org, acteur, id);
    return "Brouillon supprimé.";
  });
}

/** Adresses signées des photos, demandées à l'affichage, jamais posées dans le HTML. */
export async function signerPhotosVisite(id: string): Promise<Record<string, string>> {
  const a = await accesVisites();
  if (!estIdentifiant(id)) return {};
  const v = await visiteDe(a.session.organizationId, a.acteur, id);
  if (!v || !(a.consulter || (await attenduSur(ficheRapportVisite(await titulairesVisas(a.session.organizationId), v))))) return {};
  const signees = await Promise.all((await cheminsPhotosVisite(a.session.organizationId, id)).map(async (p) => [p.id, await urlSignee(p.chemin, 300)] as const));
  return Object.fromEntries(signees.filter((s): s is readonly [string, string] => s[1] !== null));
}

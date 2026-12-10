"use server";

import { revalidatePath } from "next/cache";

import { exigerEntreprise } from "@/lib/auth/dal";
import { refusDroit } from "@/lib/droits/garde";

import { annulerSituationPour, enregistrerConditionsPour, etablirSituationPour } from "./situations";
import { lirePourcentBp } from "./situations-regles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

async function operer(projetId: string, travail: (ctx: { organizationId: string; userId: string }) => Promise<string>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("projet.situations.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(projetId)) return { ok: false, message: "Projet introuvable." };
  try {
    const message = await travail({ organizationId: session.organizationId, userId: session.userId });
    revalidatePath(`/projets/${projetId}`, "layout");
    return { ok: true, message };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible = message && !message.startsWith("Failed query") && message.length < 240;
    if (!lisible) console.error("Situations de travaux : opération refusée", erreur);
    return { ok: false, message: lisible ? message : "L'opération n'a pas abouti. Réessayez." };
  }
}

const texte = (donnees: FormData, champ: string) => {
  const v = donnees.get(champ);
  return typeof v === "string" ? v.trim() : "";
};

/** Un montant en francs entiers, espaces de milliers tolérés ; NaN sinon. */
const francs = (v: string) => (/^\d+$/.test(v.replace(/[\s  ]/g, "")) ? Number(v.replace(/[\s  ]/g, "")) : Number.NaN);

export async function enregistrerConditions(projetId: string, donnees: FormData): Promise<Resultat> {
  return operer(projetId, async ({ organizationId, userId }) => {
    const pourcent = (champ: string, libelle: string) => {
      const bp = lirePourcentBp(texte(donnees, champ));
      if (bp === null) throw new Error(`${libelle} : un pourcentage, deux décimales au plus.`);
      return bp;
    };
    const avance = texte(donnees, "avanceDemarrage");
    await enregistrerConditionsPour(organizationId, userId, projetId, {
      montantMarcheHt: francs(texte(donnees, "montantMarcheHt")),
      tauxRetenueBp: pourcent("tauxRetenue", "Retenue de garantie"),
      avanceDemarrage: avance === "" ? 0 : francs(avance),
      remboursementDebutBp: pourcent("remboursementDebut", "Début du remboursement de l'avance"),
      remboursementFinBp: pourcent("remboursementFin", "Fin du remboursement de l'avance"),
      tauxTvaBp: pourcent("tauxTva", "TVA"),
    });
    return "Conditions du marché enregistrées.";
  });
}

export async function etablirSituation(projetId: string, donnees: FormData): Promise<Resultat> {
  return operer(projetId, async ({ organizationId, userId }) => {
    const { numero, rang } = await etablirSituationPour(organizationId, userId, {
      projetId,
      cumulTravauxHt: francs(texte(donnees, "cumulTravauxHt")),
      arreteeAu: texte(donnees, "arreteeAu"),
      observations: texte(donnees, "observations"),
    });
    return `Situation n° ${rang} établie : ${numero}.`;
  });
}

export async function annulerSituation(projetId: string, situationId: string, motif: string): Promise<Resultat> {
  return operer(projetId, async ({ organizationId, userId }) => {
    if (!UUID.test(situationId)) throw new Error("Situation introuvable.");
    const { numero } = await annulerSituationPour(organizationId, userId, situationId, motif);
    return `Situation ${numero} annulée.`;
  });
}

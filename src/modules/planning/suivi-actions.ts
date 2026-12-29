"use server";

import { revalidatePath } from "next/cache";

import { accesPlanning } from "./acces";
import type { Resultat } from "./agenda-actions";
import { changerStatutSuiviPour, enregistrerSuiviPour, relancerSuiviPour, supprimerSuiviPour } from "./suivi";
import { prioriteConnue, rubriqueConnue, statutSuiviConnu } from "./suivi-regles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: string): string => {
  if (typeof v !== "string" || !UUID.test(v)) throw new Error("Ligne introuvable.");
  return v;
};

async function operer(travail: (org: string, agenda: Awaited<ReturnType<typeof accesPlanning>>["agenda"]) => Promise<string>): Promise<Resultat> {
  try {
    const { session, agenda } = await accesPlanning();
    const message = await travail(session.organizationId, agenda);
    revalidatePath("/planning", "layout");
    return { ok: true, message };
  } catch (erreur) {
    if (erreur instanceof Error && "digest" in erreur) throw erreur;
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible = message && !message.startsWith("Failed query") && message.length < 300;
    if (!lisible) console.error("Suivi de la Présidente : opération refusée", erreur);
    return { ok: false, message: lisible ? message : "L'opération n'a pas abouti. Réessayez." };
  }
}

export async function enregistrerSuivi(d: FormData): Promise<Resultat> {
  return operer(async (org, agenda) => {
    const texte = (champ: string, max: number) => {
      const v = d.get(champ);
      return typeof v === "string" ? v.trim().slice(0, max) : "";
    };
    const optionnel = (champ: string) => {
      const v = texte(champ, 36);
      return v ? uuid(v) : null;
    };
    const [rubrique, priorite] = [texte("rubrique", 20), texte("priorite", 20)];
    if ((rubrique && !rubriqueConnue(rubrique)) || !prioriteConnue(priorite)) throw new Error("Rubrique ou priorité inconnue.");
    const r = await enregistrerSuiviPour(org, agenda, {
      id: optionnel("id") ?? undefined,
      version: Number(d.get("version")),
      libelle: texte("libelle", 300),
      jour: texte("jour", 10),
      decision: d.get("decision") === "on",
      rubrique: rubrique && rubriqueConnue(rubrique) ? rubrique : null,
      evenementId: optionnel("evenementId"),
      responsableUserId: optionnel("responsableUserId"),
      responsableNom: texte("responsableNom", 120) || null,
      echeance: texte("echeance", 10) || null,
      priorite,
      resultatAttendu: texte("resultatAttendu", 500) || null,
      observation: texte("observation", 1000) || null,
      tache: d.get("tache") === "on",
    });
    return r.tache ? `Enregistré, tâche ${r.tache} confiée.` : "Enregistré.";
  });
}

export async function changerStatutSuivi(id: string, version: number, statut: string): Promise<Resultat> {
  return operer(async (org, agenda) => {
    if (!statutSuiviConnu(statut)) throw new Error("Statut inconnu.");
    await changerStatutSuiviPour(org, agenda, uuid(id), version, statut);
    return "Statut enregistré.";
  });
}

export async function relancerSuivi(id: string, version: number): Promise<Resultat> {
  return operer(async (org, agenda) => {
    await relancerSuiviPour(org, agenda, uuid(id), version);
    return "Responsable relancé.";
  });
}

export async function supprimerSuivi(id: string, version: number): Promise<Resultat> {
  return operer(async (org, agenda) => {
    await supprimerSuiviPour(org, agenda, uuid(id), version);
    return "Ligne supprimée.";
  });
}

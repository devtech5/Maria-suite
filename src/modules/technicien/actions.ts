"use server";

import { revalidatePath } from "next/cache";

import { aujourdhuiPour } from "@/modules/crm/requetes";
import { accesChantier } from "@/modules/projets/journal-acces";

import { MATERIEL, POINTS_CONTROLE, estNature, estResultat, type PointControle } from "./regles";
import { cocherEtapePlanPour, declarerPretPour, enregistrerControlePour, enregistrerHebdoPour, leverReservePour, marquerHebdoVuPour, modifierPlanPour, ouvrirPlanPour } from "./requetes";

export type Resultat = { ok: boolean; message: string };
type Acces = NonNullable<Awaited<ReturnType<typeof accesChantier>>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const texte = (d: FormData, c: string): string => {
  const v = d.get(c);
  return typeof v === "string" ? v.trim() : "";
};

/** `rediger` : l'équipe du chantier. `valider` : le conducteur de travaux, le chef de projet, l'encadrement. */
async function tenter(projetId: string, exige: "rediger" | "valider", travail: (a: Acces, org: string, aujourdhui: string) => Promise<string>): Promise<Resultat> {
  try {
    const a = await accesChantier(projetId);
    if (!a) return { ok: false, message: "Chantier introuvable." };
    if (!a[exige]) return { ok: false, message: exige === "rediger" ? "Seule l'équipe du chantier peut le faire." : "Cela revient au conducteur de travaux ou au chef de projet." };
    const org = a.session.organizationId;
    const message = await travail(a, org, await aujourdhuiPour(org));
    revalidatePath(`/projets/${projetId}`, "layout");
    revalidatePath("/projets/technicien");
    return { ok: true, message };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    if (message && !message.startsWith("Failed query") && message.length < 240) return { ok: false, message };
    console.error("Espace technicien", erreur);
    return { ok: false, message: "L'opération n'a pas abouti. Réessayez." };
  }
}

export const ouvrirPlan = async (projetId: string, d: FormData) =>
  tenter(projetId, "rediger", async (a, org) => `Plan de travail ${await ouvrirPlanPour(org, a.session.userId, projetId, texte(d, "debut"))} ouvert.`);

export const modifierPlan = async (projetId: string, d: FormData) =>
  tenter(projetId, "rediger", async (a, org) => {
    await modifierPlanPour(org, a.session.userId, projetId, {
      debut: texte(d, "debut"),
      objectifs: texte(d, "objectifs"),
      contraintes: texte(d, "contraintes"),
      avis: texte(d, "avis") || null,
      materiel: Object.fromEntries(MATERIEL.map((m) => [m.cle, texte(d, `materiel_${m.cle}`)])),
    });
    return "Préparation enregistrée.";
  });

export const cocherEtapePlan = async (projetId: string, cle: string, fait: boolean) =>
  tenter(projetId, "rediger", async (a, org, aujourdhui) => {
    await cocherEtapePlanPour(org, { userId: a.session.userId, nom: a.session.nom }, projetId, String(cle), fait === true, aujourdhui);
    return "Étape enregistrée.";
  });

export const declarerPret = async (projetId: string, pret: boolean) =>
  tenter(projetId, "valider", async (a, org) => {
    await declarerPretPour(org, a.session.userId, projetId, pret === true);
    return pret ? "Chantier prêt à démarrer." : "Préparation rouverte.";
  });

const hebdo = (projetId: string, lundi: string, d: FormData, transmettre: boolean) =>
  tenter(projetId, "rediger", async (a, org, aujourdhui) => {
    const numero = await enregistrerHebdoPour(
      org,
      a.session.userId,
      projetId,
      String(lundi),
      { bilan: texte(d, "bilan"), difficultes: texte(d, "difficultes"), besoins: texte(d, "besoins"), semaineProchaine: texte(d, "semaineProchaine") },
      { transmettre, aujourdhui, aPrevenir: a.valideurs },
    );
    return numero ? `Rapport ${numero} transmis.` : "Brouillon enregistré.";
  });
export const enregistrerHebdo = async (projetId: string, lundi: string, d: FormData) => hebdo(projetId, lundi, d, false);
export const transmettreHebdo = async (projetId: string, lundi: string, d: FormData) => hebdo(projetId, lundi, d, true);

export const marquerHebdoVu = async (projetId: string, lundi: string, d: FormData) =>
  tenter(projetId, "valider", async (a, org) => {
    await marquerHebdoVuPour(org, a.session.userId, projetId, String(lundi), texte(d, "commentaire"));
    return "Rapport marqué vu.";
  });

export const enregistrerControle = async (projetId: string, d: FormData) =>
  tenter(projetId, "rediger", async (a, org, aujourdhui) => {
    const nature = texte(d, "nature");
    if (!estNature(nature)) throw new Error("Choisissez la nature du contrôle.");
    const points = POINTS_CONTROLE[nature].map((libelle, i): PointControle => {
      const resultat = texte(d, `resultat_${i}`);
      if (!estResultat(resultat)) throw new Error(`« ${libelle} » : répondez à ce point.`);
      return { libelle, resultat, observation: resultat === "non_conforme" ? texte(d, `observation_${i}`) : null };
    });
    const r = await enregistrerControlePour(
      org,
      a.session.userId,
      projetId,
      { nature, jour: texte(d, "jour"), ouvrage: texte(d, "ouvrage"), points, observations: texte(d, "observations"), presents: texte(d, "presents"), chargeDe: texte(d, "chargeDe"), echeance: texte(d, "echeance") },
      aujourdhui,
      a.valideurs,
    );
    return `Contrôle ${r.numero} enregistré${r.reserves ? `, ${r.reserves} réserve${r.reserves > 1 ? "s" : ""} à lever` : ""}.`;
  });

export const leverReserve = async (projetId: string, reserveId: string, d: FormData) =>
  tenter(projetId, "rediger", async (a, org, aujourdhui) => {
    if (!UUID.test(reserveId)) throw new Error("Réserve introuvable.");
    await leverReservePour(org, a.session.userId, projetId, reserveId, texte(d, "note"), aujourdhui);
    return "Réserve levée.";
  });

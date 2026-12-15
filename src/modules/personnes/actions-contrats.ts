"use server";

import { revalidatePath } from "next/cache";

import { exigerEntreprise } from "@/lib/auth/dal";
import { refusDroit } from "@/lib/droits/garde";

import { MODELES_CONTRAT, type ModeleContrat } from "./contrats";
import { annulerContratPour, genererContratPour, marquerContratSignePour } from "./contrats-donnees";

export type EtatContrat = { ok?: boolean; message?: string; id?: string; numero?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;

function texte(donnees: FormData, champ: string): string {
  const v = donnees.get(champ);
  return typeof v === "string" ? v.trim() : "";
}

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Contrat de travail", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

/** Générer un contrat de travail : droit `personnes.dossier.gerer`, celui des RH. */
export async function genererContrat(_precedent: EtatContrat, donnees: FormData): Promise<EtatContrat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("personnes.dossier.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  const employeeId = texte(donnees, "employeeId");
  if (!UUID.test(employeeId)) return { ok: false, message: "Choisissez le collaborateur." };
  const modele = texte(donnees, "modele") as ModeleContrat;
  if (!MODELES_CONTRAT.includes(modele)) return { ok: false, message: "Choisissez le modèle de contrat." };
  const debut = texte(donnees, "debut");
  if (!JOUR.test(debut)) return { ok: false, message: "Indiquez la date d'effet." };
  const fin = texte(donnees, "fin");
  if (fin && !JOUR.test(fin)) return { ok: false, message: "Date de fin invalide." };
  try {
    const cree = await genererContratPour(session.organizationId, session.userId, {
      employeeId,
      modele,
      debut,
      fin: fin || null,
      motifCdd: texte(donnees, "motifCdd") || null,
      essaiMois: Number(texte(donnees, "essaiMois") || "0"),
      dureeHebdo: Number(texte(donnees, "dureeHebdo") || "40"),
      lieuTravail: texte(donnees, "lieuTravail"),
      avantages: texte(donnees, "avantages") || null,
      clausesParticulieres: texte(donnees, "clausesParticulieres") || null,
      signataireNom: texte(donnees, "signataireNom"),
      signataireQualite: texte(donnees, "signataireQualite"),
    });
    revalidatePath("/rh/contrats");
    return { ok: true, message: `Contrat ${cree.numero} généré.`, ...cree };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function marquerContratSigne(id: string, signeLe: string): Promise<{ ok: boolean; message: string }> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("personnes.dossier.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(id)) return { ok: false, message: "Contrat inconnu." };
  if (!JOUR.test(signeLe)) return { ok: false, message: "Date de signature invalide." };
  try {
    await marquerContratSignePour(session.organizationId, session.userId, id, signeLe);
    revalidatePath("/rh/contrats");
    return { ok: true, message: "Contrat marqué signé." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function annulerContrat(id: string, motif: string): Promise<{ ok: boolean; message: string }> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("personnes.dossier.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(id)) return { ok: false, message: "Contrat inconnu." };
  try {
    await annulerContratPour(session.organizationId, session.userId, id, motif);
    revalidatePath("/rh/contrats");
    return { ok: true, message: "Contrat annulé." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { notifier } from "@/modules/communication/notifications";

import { enregistrerEvaluationDans, etablirEvaluationDans, etablirToutesDans, retirerEvaluationDans } from "./evaluations";
import { estJour, formatNote, libellePeriode, lireNote } from "./evaluations-regles";
import { maintenantPour } from "./rapports";

export type Resultat = { ok: true; message: string; id?: string } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Évaluation : opération refusée", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

async function evaluateur() {
  const session = await exigerEntreprise();
  const droits = await droitsActifs();
  return { session, permis: droits.has("taches.evaluer") };
}

const REFUS = "Votre rôle ne permet pas d'évaluer les collaborateurs.";

/** Établit (ou retrouve) l'évaluation d'un collaborateur pour une période. */
export async function etablirEvaluation(employeeId: string, debut: string, fin: string): Promise<Resultat> {
  const { session, permis } = await evaluateur();
  if (!permis) return { ok: false, message: REFUS };
  if (!UUID.test(employeeId)) return { ok: false, message: "Collaborateur introuvable." };
  if (!estJour(debut) || !estJour(fin) || debut > fin) return { ok: false, message: "Période invalide." };
  const org = session.organizationId;
  try {
    const { jour } = await maintenantPour(org);
    const r = await db.transaction((tx) => etablirEvaluationDans(tx, org, { employeeId, debut, fin }, session.userId, jour));
    revalidatePath("/taches/evaluations", "layout");
    return { ok: true, id: r.id, message: r.nouvelle ? `Évaluation ${r.numero} établie.` : `Évaluation ${r.numero} déjà établie pour cette période.` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** Enregistre l'appréciation et le commentaire ; `intention` = `publier` publie et prévient le collaborateur. */
export async function enregistrerEvaluation(id: string, donnees: FormData): Promise<Resultat> {
  const { session, permis } = await evaluateur();
  if (!permis) return { ok: false, message: REFUS };
  if (!UUID.test(id)) return { ok: false, message: "Évaluation introuvable." };
  const appreciation = lireNote(String(donnees.get("appreciation") ?? ""));
  if (appreciation === undefined) return { ok: false, message: "L'appréciation est une note de 0 à 20, au dixième près (ex. 14,5)." };
  const brut = donnees.get("commentaire");
  const commentaire = typeof brut === "string" && brut.trim() ? brut.trim().slice(0, 3000) : null;
  const publier = donnees.get("intention") === "publier";
  const org = session.organizationId;
  try {
    const { jour } = await maintenantPour(org);
    const r = await db.transaction((tx) => enregistrerEvaluationDans(tx, org, id, { appreciation, commentaire, publier }, session.userId, jour));
    revalidatePath("/taches/evaluations", "layout");
    if (publier && r.userId) {
      await notifier(org, [r.userId], {
        categorie: "tache",
        titre: `Votre évaluation (${libellePeriode(r.debut, r.fin)}) est disponible`,
        corps: `${r.numero} · note ${formatNote(r.noteFinale)} / 20`,
        lien: `/taches/evaluations/${id}`,
      });
    }
    return { ok: true, message: publier ? "Évaluation publiée : le collaborateur peut la lire." : "Évaluation enregistrée." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function retirerEvaluation(id: string): Promise<Resultat> {
  const { session, permis } = await evaluateur();
  if (!permis) return { ok: false, message: REFUS };
  if (!UUID.test(id)) return { ok: false, message: "Évaluation introuvable." };
  try {
    await db.transaction((tx) => retirerEvaluationDans(tx, session.organizationId, id, session.userId));
    revalidatePath("/taches/evaluations", "layout");
    return { ok: true, message: "Brouillon retiré." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** Établit la fiche de chaque collaborateur qui a des tâches fixées sur la période. */
export async function etablirToutes(debut: string, fin: string): Promise<Resultat> {
  const { session, permis } = await evaluateur();
  if (!permis) return { ok: false, message: REFUS };
  if (!estJour(debut) || !estJour(fin) || debut > fin) return { ok: false, message: "Période invalide." };
  const org = session.organizationId;
  try {
    const { jour } = await maintenantPour(org);
    const n = await db.transaction((tx) => etablirToutesDans(tx, org, debut, fin, session.userId, jour));
    revalidatePath("/taches/evaluations", "layout");
    return { ok: true, message: n ? `${n} fiche(s) d'évaluation établie(s).` : "Chaque collaborateur a déjà sa fiche pour cette période." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

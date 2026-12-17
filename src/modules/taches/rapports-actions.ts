"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { notifier } from "@/modules/communication/notifications";

import { examinerRapportDans, enregistrerRapportDans, ficheAuteur, maintenantPour, rapportComplet, subordonnesDe } from "./rapports";
import { estJour, lireLignes, peutExaminer } from "./rapports-regles";

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Rapport journalier : opération refusée", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

const texte = (donnees: FormData, champ: string, max: number): string | null => {
  const v = donnees.get(champ);
  return typeof v === "string" && v.trim() !== "" ? v.trim().slice(0, max) : null;
};

function rafraichir() {
  revalidatePath("/taches", "layout");
}

/**
 * Enregistre (brouillon) ou soumet le rapport du jour de l'utilisateur. Les
 * lignes arrivent en JSON dans le champ `lignes`, le bouton choisi dans
 * `intention` (`enregistrer` ou `soumettre`).
 */
export async function enregistrerRapport(donnees: FormData): Promise<Resultat> {
  const session = await exigerEntreprise();
  const droits = await droitsActifs();
  if (!droits.has("taches.executer")) return { ok: false, message: "Votre rôle ne permet pas de rédiger un rapport de tâches." };
  const org = session.organizationId;

  const jour = donnees.get("jour");
  if (!estJour(jour)) return { ok: false, message: "Jour invalide." };
  let brut: unknown;
  try {
    brut = JSON.parse(String(donnees.get("lignes") ?? "[]"));
  } catch {
    return { ok: false, message: "Lignes du rapport illisibles." };
  }
  const lues = lireLignes(brut);
  if (!lues.ok) return { ok: false, message: lues.message };
  const soumettre = donnees.get("intention") === "soumettre";

  try {
    const { jour: aujourdhui } = await maintenantPour(org);
    const resultat = await db.transaction((tx) =>
      enregistrerRapportDans(
        tx,
        org,
        { userId: session.userId, attribue: droits.has("taches.attribuer") },
        { jour, lignes: lues.lignes, difficultes: texte(donnees, "difficultes", 2000), prevuDemain: texte(donnees, "prevuDemain", 2000) },
        soumettre,
        aujourdhui,
      ),
    );
    rafraichir();
    if (!soumettre) return { ok: true, message: "Brouillon enregistré." };
    const fiche = await ficheAuteur(org, session.userId);
    if (fiche.superieurUserId && fiche.superieurUserId !== session.userId) {
      await notifier(org, [fiche.superieurUserId], {
        categorie: "tache",
        titre: `Rapport du jour de ${fiche.nom} à valider`,
        corps: `${resultat.numero} · ${jour.split("-").reverse().join("/")}`,
        lien: `/taches/rapports/${resultat.id}`,
      });
    }
    const suite = resultat.tachesMisesAJour > 0 ? ` ${resultat.tachesMisesAJour} tâche(s) mise(s) à jour.` : "";
    return { ok: true, message: `Rapport ${resultat.numero} soumis à ${fiche.superieurNom ?? "la direction"}.${suite}` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** Valider ou renvoyer un rapport soumis : le supérieur de l'auteur, ou qui suit les rapports. */
export async function examinerRapport(rapportId: string, choix: string, mot: string): Promise<Resultat> {
  const session = await exigerEntreprise();
  if (!UUID.test(rapportId)) return { ok: false, message: "Rapport introuvable." };
  const org = session.organizationId;
  const decision = choix === "renvoyer" ? "renvoyer" : "valider";
  const commentaire = typeof mot === "string" && mot.trim() ? mot.trim().slice(0, 1000) : null;

  const [droits, rapport, subordonnes] = await Promise.all([droitsActifs(), rapportComplet(org, rapportId), subordonnesDe(org, session.userId)]);
  if (!rapport) return { ok: false, message: "Rapport introuvable." };
  if (!peutExaminer(rapport, { userId: session.userId, suivre: droits.has("taches.rapport.suivre"), subordonnes })) {
    return { ok: false, message: "Ce rapport n'est pas à vous de le valider, ou il n'est plus en attente." };
  }

  try {
    const r = await db.transaction((tx) => examinerRapportDans(tx, org, rapportId, session.userId, decision, commentaire));
    rafraichir();
    await notifier(org, [r.userId], {
      categorie: "tache",
      titre: decision === "valider" ? `Votre rapport ${r.numero} est validé` : `Votre rapport ${r.numero} est à reprendre`,
      corps: commentaire,
      lien: decision === "valider" ? `/taches/rapports/${rapportId}` : `/taches/rapport?jour=${r.jour}`,
    });
    return { ok: true, message: decision === "valider" ? "Rapport validé." : "Rapport renvoyé à son auteur." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

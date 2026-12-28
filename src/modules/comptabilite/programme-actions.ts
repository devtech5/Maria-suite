"use server";

import { revalidatePath } from "next/cache";

import { exigerEntreprise } from "@/lib/auth/dal";
import type { Droit } from "@/lib/droits/catalogue";
import { refusDroit } from "@/lib/droits/garde";
import { fmtDateIso } from "@/lib/format";

import { ajouterObligationPour, cocherTachePour, honorerObligationPour, retirerObligationPour } from "./programme";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

async function operer(droit: Droit, travail: (s: Awaited<ReturnType<typeof exigerEntreprise>>) => Promise<string>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit(droit);
  if (refus) return { ok: false, message: refus.erreur };
  try {
    const message = await travail(session);
    revalidatePath("/comptabilite/programme");
    return { ok: true, message };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible = message && !message.startsWith("Failed query") && message.length < 240;
    if (!lisible) console.error("Programme comptable : opération refusée", erreur);
    return { ok: false, message: lisible ? message : "L'opération n'a pas abouti. Réessayez." };
  }
}

export async function ajouterObligation(donnees: FormData): Promise<Resultat> {
  return operer("comptabilite.fiscalite.declarer", async (s) => {
    const texte = (cle: string) => String(donnees.get(cle) ?? "").trim();
    await ajouterObligationPour(s.organizationId, s.userId, {
      libelle: texte("libelle"),
      organisme: texte("organisme") || null,
      periodicite: texte("periodicite"),
      echeance: texte("echeance"),
      notes: texte("notes") || null,
    });
    return "Obligation ajoutée au calendrier.";
  });
}

export async function honorerObligation(id: string, echeance: string): Promise<Resultat> {
  return operer("comptabilite.fiscalite.declarer", async (s) => {
    if (!UUID.test(id)) throw new Error("Obligation introuvable.");
    const { suivante } = await honorerObligationPour(s.organizationId, s.userId, id, echeance);
    return suivante ? `Fait. Prochaine échéance le ${fmtDateIso(suivante)}.` : "Fait.";
  });
}

export async function retirerObligation(id: string): Promise<Resultat> {
  return operer("comptabilite.fiscalite.declarer", async (s) => {
    if (!UUID.test(id)) throw new Error("Obligation introuvable.");
    await retirerObligationPour(s.organizationId, s.userId, id);
    return "Obligation retirée du calendrier.";
  });
}

export async function cocherTache(tache: string, fait: boolean): Promise<Resultat> {
  return operer("comptabilite.ecriture.enregistrer", async (s) => {
    await cocherTachePour(s.organizationId, { userId: s.userId, nom: s.nom }, tache, new Date().toISOString().slice(0, 10), fait);
    return fait ? "Tâche faite." : "Tâche rouverte.";
  });
}

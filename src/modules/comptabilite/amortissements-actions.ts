"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import type { Droit } from "@/lib/droits/catalogue";
import { refusDroit } from "@/lib/droits/garde";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { montantSaisi } from "@/lib/saisie-montant";

import { annulerDotationsDans, enregistrerPlanDans, passerDotationsDans } from "./amortissements";
import { PeriodeVerrouillee } from "./enregistrement";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

async function operer(droit: Droit, travail: (ctx: { organizationId: string; userId: string }) => Promise<string>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit(droit);
  if (refus) return { ok: false, message: refus.erreur };
  try {
    const message = await travail({ organizationId: session.organizationId, userId: session.userId });
    revalidatePath("/comptabilite", "layout");
    return { ok: true, message };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible = erreur instanceof PeriodeVerrouillee || (message && !message.startsWith("Failed query") && message.length < 240);
    if (!lisible) console.error("Immobilisations : opération refusée", erreur);
    return { ok: false, message: lisible ? message : "L'opération n'a pas abouti. Réessayez." };
  }
}

export async function enregistrerPlan(actifId: string, donnees: FormData): Promise<Resultat> {
  return operer("comptabilite.ecriture.enregistrer", async ({ organizationId, userId }) => {
    if (!UUID.test(actifId)) throw new Error("Actif introuvable.");
    const texte = (cle: string) => String(donnees.get(cle) ?? "").trim();
    const { code } = await db.transaction((tx) =>
      enregistrerPlanDans(
        tx,
        organizationId,
        actifId,
        texte("categorie"),
        {
          valeur: montantSaisi(texte("valeur")) ?? 0,
          valeurResiduelle: montantSaisi(texte("valeurResiduelle")) ?? 0,
          miseEnService: texte("miseEnService"),
          dureeMois: Math.round(Number(texte("dureeAnnees").replace(",", ".")) * 12),
          repriseExercice: texte("repriseExercice") || null,
          cumulAnterieur: montantSaisi(texte("cumulAnterieur")) ?? 0,
          sortieLe: texte("sortieLe") || null,
        },
        userId,
      ),
    );
    return `Plan de ${code} enregistré.`;
  });
}

export async function passerDotations(exercice: string): Promise<Resultat> {
  return operer("comptabilite.exercice.cloturer", async ({ organizationId, userId }) => {
    const r = await db.transaction((tx) => passerDotationsDans(tx, organizationId, exercice, new Date().toISOString().slice(0, 10), userId));
    return `Dotations de ${exercice} passées : ${fmt(r.montant)} ${symboleCourt()}, écriture ${r.ecriture}.`;
  });
}

export async function annulerDotations(exercice: string): Promise<Resultat> {
  return operer("comptabilite.exercice.cloturer", async ({ organizationId, userId }) => {
    const r = await db.transaction((tx) => annulerDotationsDans(tx, organizationId, exercice, userId));
    return `Dotations de ${exercice} annulées : écriture ${r.annulation} de contre-passation.`;
  });
}

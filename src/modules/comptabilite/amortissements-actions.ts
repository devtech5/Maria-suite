"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import type { Droit } from "@/lib/droits/catalogue";
import { refusDroit } from "@/lib/droits/garde";
import { fmt } from "@/lib/format";
import { nomTaxe } from "@/lib/pays";
import { symboleCourt } from "@/lib/reglages";
import { montantSaisi } from "@/lib/saisie-montant";

import { annulerDotationsDans, enregistrerPlanDans, passerDotationsDans } from "./amortissements";
import { annulerSortieDans, encaisserVenteDans, sortirBienDans } from "./cessions";
import { etatBienConnu, motifSortieConnu, taxeVente, type SaisieSortie } from "./cessions-regles";
import { PeriodeVerrouillee } from "./enregistrement";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

async function operer(droit: Droit, travail: (ctx: { organizationId: string; userId: string }) => Promise<string>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit(droit);
  if (refus) return { ok: false, message: refus.erreur };
  try {
    const message = await travail({ organizationId: session.organizationId, userId: session.userId });
    for (const chemin of ["/comptabilite", "/tresorerie", "/actifs", "/parc-auto", "/parc-informatique"]) revalidatePath(chemin, "layout");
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

const aujourdhui = () => new Date().toISOString().slice(0, 10);

/** Vend un bien, ou le sort sans vente (rebut, perte). */
export async function sortirBien(planId: string, donnees: FormData): Promise<Resultat> {
  return operer("comptabilite.ecriture.enregistrer", async ({ organizationId, userId }) => {
    if (!UUID.test(planId)) throw new Error("Immobilisation introuvable.");
    const texte = (cle: string) => String(donnees.get(cle) ?? "").trim();
    const motif = texte("motif");
    const etat = texte("etat");
    if (!motifSortieConnu(motif) || !etatBienConnu(etat)) throw new Error("Choisissez le motif et l'état du bien.");
    const vente = motif === "vente";
    const avecTaxe = texte("avecTaxe");
    if (vente && avecTaxe !== "oui" && avecTaxe !== "non") throw new Error(`Dites si cette vente porte la ${nomTaxe()}.`);
    const prixHt = vente ? (montantSaisi(texte("prixHt")) ?? 0) : 0;
    const saisie: SaisieSortie = {
      motif,
      etat,
      sortieLe: texte("sortieLe"),
      acquereur: vente ? texte("acquereur").slice(0, 160) || null : null,
      precision: texte("precision").slice(0, 500) || null,
      prixHt,
      taxe: vente && avecTaxe === "oui" ? taxeVente(prixHt) : 0,
    };
    const compte = texte("compteTresorerieId");
    if (vente && compte && !UUID.test(compte)) throw new Error("Compte de trésorerie introuvable.");
    const r = await db.transaction((tx) => sortirBienDans(tx, organizationId, planId, saisie, vente && compte ? { compteTresorerieId: compte } : null, aujourdhui(), userId));
    const bilan = r.resultat === 0 ? "sans gain ni perte" : `${r.resultat > 0 ? "gain" : "perte"} de ${fmt(Math.abs(r.resultat))} ${symboleCourt()}`;
    return `${r.code} sorti, ${r.numero} : ${bilan}.`;
  });
}

export async function encaisserVente(id: string, donnees: FormData): Promise<Resultat> {
  return operer("comptabilite.ecriture.enregistrer", async ({ organizationId, userId }) => {
    const compteTresorerieId = String(donnees.get("compteTresorerieId") ?? "");
    if (!UUID.test(id) || !UUID.test(compteTresorerieId)) throw new Error("Choisissez le compte qui reçoit l'argent.");
    const r = await db.transaction((tx) => encaisserVenteDans(tx, organizationId, id, { compteTresorerieId, date: String(donnees.get("date") ?? "") }, aujourdhui(), userId));
    return `${r.numero} encaissée : ${fmt(r.montant)} ${symboleCourt()}.`;
  });
}

export async function annulerSortie(id: string, motif: string): Promise<Resultat> {
  return operer("comptabilite.ecriture.enregistrer", async ({ organizationId, userId }) => {
    if (!UUID.test(id)) throw new Error("Sortie introuvable.");
    const r = await db.transaction((tx) => annulerSortieDans(tx, organizationId, id, motif, userId));
    return `${r.numero} annulée : le bien revient au parc.`;
  });
}

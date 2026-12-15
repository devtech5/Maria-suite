import "server-only";

import { and, asc, eq, isNull, max, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";
import { enregistrerBrouillonDans } from "@/modules/facturation/creation";
import { jourLocal } from "@/modules/presences/calcul";

import {
  LOTS,
  UNITES,
  chiffrerDqe,
  estLot,
  lireCollage,
  refusOuvrage,
  refusPoste,
  type DqeChiffre,
  type Lot,
  type Poste,
  type SaisieOuvrage,
  type Unite,
} from "./dqe-regles";
import { ouvrages, postesDqe, type Ouvrage } from "./dqe-schema";
import { projets } from "./schema";
import { conditionsSituations } from "./situations-schema";

/** TVA d'un DQE quand le marché n'a pas encore ses conditions : 18 % en Côte d'Ivoire. */
export const TVA_DQE_DEFAUT_BP = 1_800;

async function journaliser(tx: Transaction, organizationId: string, userId: string, action: string, entityType: string, entityId: string, apres: Record<string, unknown>) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType, entityId, after: apres });
}

// ------------------------------------------------------------------ ouvrages

export async function listerOuvrages(organizationId: string, options: { actifsSeulement?: boolean } = {}): Promise<Ouvrage[]> {
  return db
    .select()
    .from(ouvrages)
    .where(
      and(
        eq(ouvrages.organizationId, organizationId),
        isNull(ouvrages.deletedAt),
        options.actifsSeulement ? eq(ouvrages.actif, true) : undefined,
      ),
    )
    .orderBy(asc(ouvrages.lot), asc(ouvrages.code));
}

/** Crée un ouvrage (id absent) ou le corrige. Le code reste unique dans l'entreprise. */
export async function enregistrerOuvragePour(organizationId: string, userId: string, id: string | null, saisie: SaisieOuvrage): Promise<{ id: string }> {
  const refus = refusOuvrage(saisie);
  if (refus) throw new Error(refus);
  const valeurs = {
    code: saisie.code.trim().toUpperCase(),
    lot: saisie.lot,
    designation: saisie.designation.trim(),
    unite: saisie.unite,
    materiaux: saisie.materiaux,
    mainOeuvre: saisie.mainOeuvre,
    materiel: saisie.materiel,
    coefficientBp: saisie.coefficientBp,
    prixUnitaire: saisie.prixUnitaire,
    description: saisie.description?.trim() || null,
  };
  return db.transaction(async (tx) => {
    const [doublon] = await tx
      .select({ id: ouvrages.id })
      .from(ouvrages)
      .where(and(eq(ouvrages.organizationId, organizationId), eq(ouvrages.code, valeurs.code), isNull(ouvrages.deletedAt)));
    if (doublon && doublon.id !== id) throw new Error(`Le code ${valeurs.code} est déjà pris par un autre ouvrage.`);
    if (id) {
      const [maj] = await tx
        .update(ouvrages)
        .set({ ...valeurs, updatedAt: new Date(), version: sql`${ouvrages.version} + 1` })
        .where(and(eq(ouvrages.id, id), eq(ouvrages.organizationId, organizationId), isNull(ouvrages.deletedAt)))
        .returning({ id: ouvrages.id });
      if (!maj) throw new Error("Ouvrage introuvable.");
      await journaliser(tx, organizationId, userId, "ouvrage.modifier", "ouvrage", id, valeurs);
      return { id };
    }
    const nouveau = newId();
    await tx.insert(ouvrages).values({ id: nouveau, organizationId, ...valeurs });
    await journaliser(tx, organizationId, userId, "ouvrage.creer", "ouvrage", nouveau, valeurs);
    return { id: nouveau };
  });
}

/** Désactive un ouvrage (il ne se propose plus aux DQE) ou le réactive. */
export async function basculerOuvragePour(organizationId: string, userId: string, id: string, actif: boolean): Promise<void> {
  await db.transaction(async (tx) => {
    const [maj] = await tx
      .update(ouvrages)
      .set({ actif, updatedAt: new Date(), version: sql`${ouvrages.version} + 1` })
      .where(and(eq(ouvrages.id, id), eq(ouvrages.organizationId, organizationId), isNull(ouvrages.deletedAt)))
      .returning({ code: ouvrages.code });
    if (!maj) throw new Error("Ouvrage introuvable.");
    await journaliser(tx, organizationId, userId, actif ? "ouvrage.reactiver" : "ouvrage.desactiver", "ouvrage", id, { code: maj.code });
  });
}

// ----------------------------------------------------------------------- DQE

export interface ProjetDqe {
  id: string;
  code: string;
  nom: string;
  statut: string;
  clientId: string | null;
}

async function projetModifiable(tx: Transaction | typeof db, organizationId: string, projetId: string): Promise<ProjetDqe> {
  const [p] = await tx
    .select({ id: projets.id, code: projets.code, nom: projets.nom, statut: projets.statut, clientId: projets.clientId })
    .from(projets)
    .where(and(eq(projets.id, projetId), eq(projets.organizationId, organizationId), isNull(projets.deletedAt)));
  if (!p) throw new Error("Projet introuvable.");
  if (p.statut === "annule") throw new Error(`Le projet ${p.code} est annulé : son DQE ne change plus.`);
  return p;
}

const postesActifs = (organizationId: string, projetId: string) =>
  and(eq(postesDqe.organizationId, organizationId), eq(postesDqe.projetId, projetId), isNull(postesDqe.deletedAt));

function versPoste(l: typeof postesDqe.$inferSelect): Poste {
  return {
    id: l.id,
    lot: l.lot as Lot,
    rang: l.rang,
    code: l.code,
    designation: l.designation,
    unite: l.unite as Unite,
    quantiteMilliemes: l.quantiteMilliemes,
    prixUnitaire: l.prixUnitaire,
    debourseUnitaire: l.debourseUnitaire,
  };
}

/** La TVA du DQE : celle des conditions du marché si elles sont fixées, sinon 18 %. */
async function tauxTvaDe(organizationId: string, projetId: string): Promise<number> {
  const [c] = await db
    .select({ taux: conditionsSituations.tauxTvaBp })
    .from(conditionsSituations)
    .where(and(eq(conditionsSituations.organizationId, organizationId), eq(conditionsSituations.projetId, projetId), isNull(conditionsSituations.deletedAt)));
  return c?.taux ?? TVA_DQE_DEFAUT_BP;
}

export interface Dqe extends DqeChiffre {
  postes: Poste[];
}

/** Le DQE d'un projet, chiffré : lots dans l'ordre du chantier, sous-totaux, TVA, déboursé et marge. */
export async function dqeDe(organizationId: string, projetId: string): Promise<Dqe> {
  const [lignes, taux] = await Promise.all([
    db.select().from(postesDqe).where(postesActifs(organizationId, projetId)).orderBy(asc(postesDqe.lot), asc(postesDqe.rang)),
    tauxTvaDe(organizationId, projetId),
  ]);
  const postes = lignes.map(versPoste);
  return { postes, ...chiffrerDqe(postes, taux) };
}

async function rangSuivant(tx: Transaction, organizationId: string, projetId: string, lot: Lot): Promise<number> {
  const [r] = await tx
    .select({ m: max(postesDqe.rang) })
    .from(postesDqe)
    .where(and(postesActifs(organizationId, projetId), eq(postesDqe.lot, lot)));
  return (r?.m ?? 0) + 1;
}

export type AjoutPoste =
  | { source: "ouvrage"; ouvrageId: string; quantiteMilliemes: number }
  | { source: "libre"; lot: string; designation: string; unite: string; quantiteMilliemes: number; prixUnitaire: number };

/** Ajoute un poste au DQE : repris d'un ouvrage (désignation, unité, prix et déboursé copiés) ou saisi librement. */
export async function ajouterPostePour(organizationId: string, userId: string, projetId: string, ajout: AjoutPoste): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    const projet = await projetModifiable(tx, organizationId, projetId);
    let valeurs: { lot: Lot; ouvrageId: string | null; code: string | null; designation: string; unite: Unite; prixUnitaire: number; debourseUnitaire: number };
    if (ajout.source === "ouvrage") {
      const [o] = await tx
        .select()
        .from(ouvrages)
        .where(and(eq(ouvrages.id, ajout.ouvrageId), eq(ouvrages.organizationId, organizationId), isNull(ouvrages.deletedAt), eq(ouvrages.actif, true)));
      if (!o) throw new Error("Ouvrage introuvable ou désactivé.");
      valeurs = {
        lot: o.lot as Lot,
        ouvrageId: o.id,
        code: o.code,
        designation: o.designation,
        unite: o.unite as Unite,
        prixUnitaire: o.prixUnitaire,
        debourseUnitaire: o.materiaux + o.mainOeuvre + o.materiel,
      };
    } else {
      valeurs = {
        lot: ajout.lot as Lot,
        ouvrageId: null,
        code: null,
        designation: ajout.designation.trim(),
        unite: ajout.unite as Unite,
        prixUnitaire: ajout.prixUnitaire,
        debourseUnitaire: 0,
      };
    }
    const refus = refusPoste({ ...valeurs, quantiteMilliemes: ajout.quantiteMilliemes });
    if (refus) throw new Error(refus);
    const id = newId();
    await tx.insert(postesDqe).values({
      id,
      organizationId,
      projetId,
      rang: await rangSuivant(tx, organizationId, projetId, valeurs.lot),
      quantiteMilliemes: ajout.quantiteMilliemes,
      creeParUserId: userId,
      ...valeurs,
    });
    await journaliser(tx, organizationId, userId, "dqe.poste.ajouter", "projet", projetId, { projet: projet.code, designation: valeurs.designation });
    return { id };
  });
}

export interface CorrectionPoste {
  lot: string;
  designation: string;
  unite: string;
  quantiteMilliemes: number;
  prixUnitaire: number;
  debourseUnitaire: number;
}

/** Corrige un poste. Changer de lot le place en fin du nouveau lot. */
export async function modifierPostePour(organizationId: string, userId: string, posteId: string, c: CorrectionPoste): Promise<{ projetId: string }> {
  const refus = refusPoste(c);
  if (refus) throw new Error(refus);
  return db.transaction(async (tx) => {
    const [p] = await tx
      .select()
      .from(postesDqe)
      .where(and(eq(postesDqe.id, posteId), eq(postesDqe.organizationId, organizationId), isNull(postesDqe.deletedAt)))
      .for("update");
    if (!p) throw new Error("Poste introuvable.");
    const projet = await projetModifiable(tx, organizationId, p.projetId);
    const lot = c.lot as Lot;
    const rang = lot === p.lot ? p.rang : await rangSuivant(tx, organizationId, p.projetId, lot);
    await tx
      .update(postesDqe)
      .set({
        lot,
        rang,
        designation: c.designation.trim(),
        unite: c.unite,
        quantiteMilliemes: c.quantiteMilliemes,
        prixUnitaire: c.prixUnitaire,
        debourseUnitaire: c.debourseUnitaire,
        updatedAt: new Date(),
        version: sql`${postesDqe.version} + 1`,
      })
      .where(eq(postesDqe.id, posteId));
    await journaliser(tx, organizationId, userId, "dqe.poste.modifier", "projet", p.projetId, {
      projet: projet.code,
      designation: c.designation.trim(),
      avant: { quantite: p.quantiteMilliemes, prix: p.prixUnitaire },
      apres: { quantite: c.quantiteMilliemes, prix: c.prixUnitaire },
    });
    return { projetId: p.projetId };
  });
}

/** Retire un poste du DQE (suppression logique). */
export async function supprimerPostePour(organizationId: string, userId: string, posteId: string): Promise<{ projetId: string }> {
  return db.transaction(async (tx) => {
    const [p] = await tx
      .select()
      .from(postesDqe)
      .where(and(eq(postesDqe.id, posteId), eq(postesDqe.organizationId, organizationId), isNull(postesDqe.deletedAt)))
      .for("update");
    if (!p) throw new Error("Poste introuvable.");
    const projet = await projetModifiable(tx, organizationId, p.projetId);
    await tx
      .update(postesDqe)
      .set({ deletedAt: new Date(), updatedAt: new Date(), version: sql`${postesDqe.version} + 1` })
      .where(eq(postesDqe.id, posteId));
    await journaliser(tx, organizationId, userId, "dqe.poste.supprimer", "projet", p.projetId, { projet: projet.code, designation: p.designation });
    return { projetId: p.projetId };
  });
}

/**
 * Colle un DQE depuis un tableur dans un lot. Tout ou rien : si une seule
 * ligne porte une quantité ou un prix illisible, rien n'est ajouté et le
 * refus dit laquelle — un DQE à moitié collé se repère mal.
 */
export async function collerPostesPour(organizationId: string, userId: string, projetId: string, lot: string, texte: string): Promise<{ ajoutes: number }> {
  if (!estLot(lot)) throw new Error("Choisissez le lot où coller les postes.");
  const lecture = lireCollage(texte);
  if (lecture.refus.length > 0) {
    const premiers = lecture.refus.slice(0, 3).map((r) => `ligne ${r.ligne} : ${r.motif}`);
    throw new Error(`Rien n'a été ajouté. Corrigez ${premiers.join(" ; ")}${lecture.refus.length > 3 ? ` (et ${lecture.refus.length - 3} autres)` : ""}, ou retirez ces lignes.`);
  }
  if (lecture.lignes.length === 0) throw new Error("Aucune ligne à coller.");
  if (lecture.lignes.length > 500) throw new Error("500 postes au plus par collage.");
  return db.transaction(async (tx) => {
    const projet = await projetModifiable(tx, organizationId, projetId);
    let rang = await rangSuivant(tx, organizationId, projetId, lot);
    await tx.insert(postesDqe).values(
      lecture.lignes.map((l) => ({
        id: newId(),
        organizationId,
        projetId,
        lot,
        rang: rang++,
        designation: l.designation,
        unite: l.unite,
        quantiteMilliemes: l.quantiteMilliemes,
        prixUnitaire: l.prixUnitaire,
        debourseUnitaire: 0,
        creeParUserId: userId,
      })),
    );
    await journaliser(tx, organizationId, userId, "dqe.coller", "projet", projetId, { projet: projet.code, lot, postes: lecture.lignes.length });
    return { ajoutes: lecture.lignes.length };
  });
}

/**
 * Prépare le devis client du DQE, en brouillon dans la facturation : une
 * ligne par poste (« 2.3 Béton armé pour poteaux (m³) »), à la quantité et au
 * prix du DQE. Le client est celui du projet.
 */
export async function preparerDevisDepuisDqePour(organizationId: string, userId: string, projetId: string): Promise<{ id: string }> {
  const dqe = await dqeDe(organizationId, projetId);
  const postes = dqe.lots.flatMap((l) => l.postes).filter((p) => p.quantiteMilliemes > 0);
  if (postes.length === 0) throw new Error("Le DQE n'a aucun poste chiffré.");
  return db.transaction(async (tx) => {
    const projet = await projetModifiable(tx, organizationId, projetId);
    if (!projet.clientId) throw new Error(`Rattachez d'abord un client au projet ${projet.code}.`);
    const devis = await enregistrerBrouillonDans(
      tx,
      organizationId,
      {
        nature: "devis",
        clientId: projet.clientId,
        projetId,
        datePiece: jourLocal(new Date()),
        notes: `DQE du projet ${projet.code} — ${projet.nom}`,
        lignes: postes.map((p) => ({
          articleId: null,
          designation: `${p.numero} ${p.designation} (${UNITES[p.unite]})`.slice(0, 300),
          quantite: p.quantiteMilliemes,
          prixUnitaireHt: p.prixUnitaire,
        })),
      },
      userId,
    );
    await journaliser(tx, organizationId, userId, "dqe.devis", "projet", projetId, { projet: projet.code, devis: devis.id, postes: postes.length });
    return devis;
  });
}

export const LIBELLES_LOTS = LOTS;

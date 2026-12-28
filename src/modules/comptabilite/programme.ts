import "server-only";

import { after } from "next/server";
import { and, asc, eq, inArray, isNull, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { tracerPour } from "@/lib/audit";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { fmtDateIso } from "@/lib/format";
import { newId } from "@/lib/ids";
import { moduleOuvert } from "@/lib/modules/garde";
import { notifier } from "@/modules/communication/notifications";
import { calendrierTva } from "@/modules/fiscalite/creation";
import { fractionsImpot } from "@/modules/fiscalite/schema";
import { echeanceDeclarations, libelleMois } from "@/modules/paie/calcul";
import { listerPeriodes } from "@/modules/paie/requetes";

import { decaler, echeanceSuivante, periodeDeTache, periodiciteConnue, rappelDu, TACHES, type Periodicite } from "./programme-regles";
import { obligationsFiscales, programmeComptable, rappelsFiscaux } from "./programme-schema";

export interface EcheanceFiscale {
  /** Stable d'un jour à l'autre : `tva:2027-01`, `obligation:<id>:2027-05-30`. */
  cle: string;
  libelle: string;
  organisme: string | null;
  echeance: string;
  montant: number | null;
  /** Montant calculé d'après les écritures, pas encore déclaré. */
  estime: boolean;
  lien: string;
  /** Obligation saisie : elle se coche ici. Les autres se règlent sur leur écran. */
  obligation: { id: string; periodicite: Periodicite; notes: string | null } | null;
}

/** Ce qui reste à déclarer ou à payer, de l'échéance la plus ancienne à la plus lointaine (un an). */
export async function echeancesFiscales(organizationId: string, aujourdhui: string): Promise<EcheanceFiscale[]> {
  const [tva, periodes, fractions, obligations] = await Promise.all([
    calendrierTva(db, organizationId, aujourdhui),
    listerPeriodes(organizationId),
    db
      .select()
      .from(fractionsImpot)
      .where(and(eq(fractionsImpot.organizationId, organizationId), isNull(fractionsImpot.payeeLe), isNull(fractionsImpot.deletedAt))),
    db
      .select()
      .from(obligationsFiscales)
      .where(and(eq(obligationsFiscales.organizationId, organizationId), isNull(obligationsFiscales.deletedAt), lte(obligationsFiscales.echeance, decaler(aujourdhui, 366))))
      .orderBy(asc(obligationsFiscales.echeance)),
  ]);
  const liste: EcheanceFiscale[] = [];
  for (const o of tva) {
    if (o.statut === "payee" || o.statut === "credit" || o.statut === "neant") continue;
    liste.push({
      cle: `tva:${o.mois}`,
      libelle: `TVA de ${libelleMois(o.mois)}`,
      organisme: "DGI",
      echeance: o.echeance,
      montant: o.liquidation.aPayer,
      estime: !o.declaree,
      lien: "/comptabilite/fiscalite",
      obligation: null,
    });
  }
  for (const p of periodes) {
    if (p.statut !== "validee") continue;
    const commun = { echeance: echeanceDeclarations(p.mois), estime: false, lien: `/paie?mois=${p.mois}`, obligation: null };
    if (!p.cnpsVerseeLe && p.totalCnps > 0) liste.push({ ...commun, cle: `cnps:${p.mois}`, libelle: `Cotisations sociales de ${libelleMois(p.mois)}`, organisme: "CNPS", montant: p.totalCnps });
    if (!p.impotVerseLe && p.totalImpot > 0) liste.push({ ...commun, cle: `its:${p.mois}`, libelle: `Impôt sur salaires de ${libelleMois(p.mois)}`, organisme: "DGI", montant: p.totalImpot });
  }
  for (const f of fractions) {
    liste.push({
      cle: `impot:${f.exercice}:${f.rang}`,
      libelle: `Impôt sur les bénéfices ${f.exercice}, fraction ${f.rang}`,
      organisme: "DGI",
      echeance: f.echeance,
      montant: f.montant,
      estime: false,
      lien: "/comptabilite/fiscalite",
      obligation: null,
    });
  }
  for (const o of obligations) {
    if (!periodiciteConnue(o.periodicite)) continue;
    liste.push({
      cle: `obligation:${o.id}:${o.echeance}`,
      libelle: o.libelle,
      organisme: o.organisme,
      echeance: o.echeance,
      montant: null,
      estime: false,
      lien: "/comptabilite/programme",
      obligation: { id: o.id, periodicite: o.periodicite, notes: o.notes },
    });
  }
  return liste.sort((a, b) => a.echeance.localeCompare(b.echeance) || a.libelle.localeCompare(b.libelle));
}

export interface SaisieObligation {
  libelle: string;
  organisme: string | null;
  periodicite: string;
  echeance: string;
  notes: string | null;
}

export async function ajouterObligationPour(organizationId: string, userId: string, o: SaisieObligation): Promise<string> {
  if (o.libelle.trim().length < 3) throw new Error("Nommez l'obligation.");
  if (!periodiciteConnue(o.periodicite)) throw new Error("Choisissez la périodicité.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.echeance)) throw new Error("Indiquez la prochaine échéance.");
  const id = newId();
  await db.insert(obligationsFiscales).values({
    id,
    organizationId,
    libelle: o.libelle.trim().slice(0, 160),
    organisme: o.organisme?.trim().slice(0, 60) || null,
    periodicite: o.periodicite,
    echeance: o.echeance,
    jourDuMois: Number(o.echeance.slice(8, 10)),
    notes: o.notes?.trim().slice(0, 500) || null,
  });
  await tracerPour(organizationId, userId, { action: "obligation.ajouter", entite: "obligation", entiteId: id, apres: { ...o } });
  return id;
}

const lireObligation = async (organizationId: string, id: string) => {
  const [o] = await db.select().from(obligationsFiscales).where(and(eq(obligationsFiscales.id, id), eq(obligationsFiscales.organizationId, organizationId), isNull(obligationsFiscales.deletedAt)));
  if (!o) throw new Error("Obligation introuvable.");
  return o;
};

/** Marque l'échéance honorée et passe à la suivante. `echeance` évite qu'un double appui en saute une. */
export async function honorerObligationPour(organizationId: string, userId: string, id: string, echeance: string): Promise<{ suivante: string | null }> {
  const o = await lireObligation(organizationId, id);
  if (o.echeance !== echeance || !periodiciteConnue(o.periodicite)) throw new Error("Cette échéance vient d'être cochée.");
  const suivante = echeanceSuivante(o.echeance, o.periodicite, o.jourDuMois);
  const faites = await db
    .update(obligationsFiscales)
    .set({ derniereFaite: echeance, ...(suivante ? { echeance: suivante } : { deletedAt: new Date() }), updatedAt: new Date(), version: sql`${obligationsFiscales.version} + 1` })
    .where(and(eq(obligationsFiscales.id, id), eq(obligationsFiscales.echeance, echeance), isNull(obligationsFiscales.deletedAt)))
    .returning({ id: obligationsFiscales.id });
  if (faites.length === 0) throw new Error("Cette échéance vient d'être cochée.");
  await tracerPour(organizationId, userId, { action: "obligation.honorer", entite: "obligation", entiteId: id, apres: { libelle: o.libelle, echeance, suivante } });
  return { suivante };
}

export async function retirerObligationPour(organizationId: string, userId: string, id: string): Promise<void> {
  const o = await lireObligation(organizationId, id);
  await db.update(obligationsFiscales).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(obligationsFiscales.id, o.id));
  await tracerPour(organizationId, userId, { action: "obligation.retirer", entite: "obligation", entiteId: id, avant: { libelle: o.libelle, echeance: o.echeance } });
}

// ----------------------------------------------------------- programme

/** Tâches cochées pour la période du jour donné : clé de tâche → qui l'a faite. */
export async function programmeDu(organizationId: string, jour: string): Promise<Map<string, string | null>> {
  const periodes = [...new Set(TACHES.map((t) => periodeDeTache(t.cle, jour)!))];
  const lignes = await db
    .select({ tache: programmeComptable.tache, periode: programmeComptable.periode, nom: programmeComptable.faitParNom })
    .from(programmeComptable)
    .where(and(eq(programmeComptable.organizationId, organizationId), inArray(programmeComptable.periode, periodes)));
  // Un lundi est à la fois un jour et une semaine : la tâche tranche.
  return new Map(lignes.filter((l) => periodeDeTache(l.tache, jour) === l.periode).map((l) => [l.tache, l.nom]));
}

export async function cocherTachePour(organizationId: string, auteur: { userId: string; nom: string }, tache: string, jour: string, fait: boolean): Promise<void> {
  const periode = periodeDeTache(tache, jour);
  if (!periode) throw new Error("Tâche inconnue.");
  if (!fait) {
    await db.delete(programmeComptable).where(and(eq(programmeComptable.organizationId, organizationId), eq(programmeComptable.tache, tache), eq(programmeComptable.periode, periode)));
    return;
  }
  await db.insert(programmeComptable).values({ id: newId(), organizationId, tache, periode, faitParUserId: auteur.userId, faitParNom: auteur.nom }).onConflictDoNothing();
}

// ------------------------------------------------------------- rappels

/**
 * Prévient, en une seule notification, des échéances à moins de sept jours et
 * de celles qui viennent d'être dépassées. Chaque échéance se rappelle une
 * fois avant et une fois après : la contrainte d'unicité y veille.
 */
export async function rappelerEcheancesPour(organizationId: string, aujourdhui: string): Promise<number> {
  const dues = (await echeancesFiscales(organizationId, aujourdhui)).flatMap((e) => {
    const genre = rappelDu(e.echeance, aujourdhui);
    return genre ? [{ e, genre }] : [];
  });
  if (dues.length === 0) return 0;
  const poses = await db
    .insert(rappelsFiscaux)
    .values(dues.map(({ e, genre }) => ({ id: newId(), organizationId, echeance: e.cle, genre })))
    .onConflictDoNothing()
    .returning({ echeance: rappelsFiscaux.echeance, genre: rappelsFiscaux.genre });
  if (poses.length === 0) return 0;
  const nouvelles = dues.filter(({ e, genre }) => poses.some((p) => p.echeance === e.cle && p.genre === genre));
  const enRetard = nouvelles.filter((n) => n.genre === "retard").length;
  const n = nouvelles.length;
  await notifier(organizationId, await utilisateursAyantDroit(organizationId, "comptabilite.fiscalite.declarer"), {
    categorie: "comptabilite",
    titre: enRetard > 0 ? `Échéances fiscales : ${enRetard} en retard` : n === 1 ? `Échéance le ${fmtDateIso(nouvelles[0].e.echeance)}` : `${n} échéances fiscales cette semaine`,
    corps: nouvelles.map(({ e }) => `${e.libelle} (${fmtDateIso(e.echeance)})`).join(" · "),
    lien: "/comptabilite/programme",
  });
  return n;
}

const PAS_MS = 60 * 60_000;
const verifiees = new Map<string, number>();

/** Rappels APRÈS la réponse, au plus une vérification par heure et par processus. */
export function rappelerEcheancesApresReponse(organizationId: string | null): void {
  if (!organizationId || !moduleOuvert("comptabilite")) return;
  const maintenant = Date.now();
  if (maintenant - (verifiees.get(organizationId) ?? 0) < PAS_MS) return;
  verifiees.set(organizationId, maintenant);
  after(() =>
    rappelerEcheancesPour(organizationId, new Date().toISOString().slice(0, 10)).then(
      () => undefined,
      (erreur) => console.error("Rappel des échéances fiscales", erreur),
    ),
  );
}

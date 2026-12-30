import "server-only";

import { and, asc, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { newId } from "@/lib/ids";
import { prochainNumero, type Transaction } from "@/lib/sequences";
import { contrepasser, type Ecriture } from "@/lib/comptabilite/ecritures";
import { enregistrerEcritureDans } from "@/modules/comptabilite/enregistrement";
import { ecritures, lignesEcriture } from "@/modules/comptabilite/schema";
import { employees } from "@/modules/personnes/schema";
import { feriesEntre, reglagesDe } from "@/modules/presences/creation";
import { soldesConges } from "@/modules/presences/requetes";
import { conges } from "@/modules/presences/schema";
import { exigerProvision } from "@/modules/tresorerie/creation";
import { comptesTresorerie } from "@/modules/tresorerie/schema";

import {
  BAREME_PAR_DEFAUT,
  absencesDuMois,
  bornesMois,
  calculerBulletinPaie,
  colonnesCalculees,
  partsFiscalesDe,
  refusLignes,
  sommesLignes,
  type LigneVariable,
  type ModeSalaire,
  dateCorrectionPaie,
  ecriturePaie,
  ecriturePaiementSalaire,
  ecritureVersement,
  finDeMois,
  moisValide,
  rappelRetroactif,
  refusAnnulationBulletin,
  refusBareme,
  retenueAbsence,
  salaireBaseDe,
  totaliser,
  totauxDuBulletin,
  type BaremePaie,
  type ContexteAbsences,
  type ElementsVariables,
} from "./calcul";
import { bulletinsPaie, parametresPaie, periodesPaie } from "./schema";

async function journaliser(tx: Transaction, organizationId: string, userId: string, action: string, entiteId: string, apres: Record<string, unknown>, avant?: Record<string, unknown>) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: action.split(".")[0], entityId: entiteId, after: apres, before: avant });
}

// -------------------------------------------------------------------- barème

export async function baremeDe(organizationId: string): Promise<{ bareme: BaremePaie; verifie: boolean; verifieLe: Date | null; verifieParUserId: string | null }> {
  const [p] = await db.select().from(parametresPaie).where(eq(parametresPaie.organizationId, organizationId));
  if (!p) return { bareme: BAREME_PAR_DEFAUT, verifie: false, verifieLe: null, verifieParUserId: null };
  return { bareme: p.bareme, verifie: Boolean(p.verifieLe), verifieLe: p.verifieLe, verifieParUserId: p.verifieParUserId };
}

/**
 * Enregistre le barème. Le modifier efface l'attestation de vérification,
 * sauf si celui qui le modifie l'atteste à nouveau : un taux changé n'a été
 * vérifié par personne.
 */
export async function enregistrerBaremeDans(tx: Transaction, organizationId: string, bareme: BaremePaie, atteste: boolean, userId: string): Promise<void> {
  const refus = refusBareme(bareme);
  if (refus) throw new Error(refus);
  const triees = { ...bareme, tranchesImpot: [...bareme.tranchesImpot].sort((a, b) => a.seuil - b.seuil) };
  const verification = atteste ? { verifieParUserId: userId, verifieLe: new Date() } : { verifieParUserId: null, verifieLe: null };
  const [existant] = await tx.select({ id: parametresPaie.id }).from(parametresPaie).where(eq(parametresPaie.organizationId, organizationId));
  if (existant) {
    await tx
      .update(parametresPaie)
      .set({ bareme: triees, ...verification, updatedAt: new Date(), version: sql`${parametresPaie.version} + 1` })
      .where(eq(parametresPaie.id, existant.id));
  } else {
    await tx.insert(parametresPaie).values({ id: newId(), organizationId, bareme: triees, ...verification });
  }
  await journaliser(tx, organizationId, userId, "bareme_paie.modifier", organizationId, { bareme: triees, atteste });
  await recalerBrutsDans(tx, organizationId, triees, userId);
}

// -------------------------------------------------------------- rémunération

/**
 * Remet le brut des fiches d'accord avec leur net convenu, après un changement
 * de barème, ou de situation familiale pour un seul collaborateur. Les
 * salaires convenus en brut, et ceux des sortis, ne bougent pas.
 */
export async function recalerBrutsDans(tx: Transaction, organizationId: string, bareme: BaremePaie, userId: string, employeId?: string): Promise<number> {
  const fiches = await tx
    .select()
    .from(employees)
    .where(
      and(
        eq(employees.organizationId, organizationId),
        eq(employees.actif, true),
        isNotNull(employees.netConvenu),
        isNull(employees.deletedAt),
        ...(employeId ? [eq(employees.id, employeId)] : []),
      ),
    )
    .for("update");
  let changes = 0;
  for (const f of fiches) {
    const salaireBase = salaireBaseDe(f, bareme, partsFiscalesDe(f.situationFamiliale, f.enfantsACharge));
    if (salaireBase === f.salaireBase) continue;
    await tx.update(employees).set({ salaireBase, updatedAt: new Date(), version: sql`${employees.version} + 1` }).where(eq(employees.id, f.id));
    await journaliser(tx, organizationId, userId, "salarie.brut_recale", f.id, { salarie: f.nom, salaireBase, netConvenu: f.netConvenu }, { salaireBase: f.salaireBase });
    changes++;
  }
  return changes;
}

/**
 * Change le salaire convenu avec un collaborateur : un brut, ou un net dont le
 * brut se déduit. Vaut pour la prochaine paie préparée ; un bulletin déjà
 * validé ne bouge pas.
 */
export async function modifierRemunerationDans(
  tx: Transaction,
  organizationId: string,
  employeId: string,
  saisie: { mode: ModeSalaire; montant: number },
  bareme: BaremePaie,
  userId: string,
): Promise<{ nom: string; salaireBase: number; netConvenu: number | null }> {
  if (!Number.isInteger(saisie.montant) || saisie.montant < 0) throw new Error("Salaire illisible : des chiffres seulement.");
  const [f] = await tx.select().from(employees).where(and(eq(employees.id, employeId), eq(employees.organizationId, organizationId), isNull(employees.deletedAt))).for("update");
  if (!f) throw new Error("Collaborateur introuvable.");
  const netConvenu = saisie.mode === "net" ? saisie.montant : null;
  const salaireBase = salaireBaseDe({ salaireBase: saisie.montant, netConvenu }, bareme, partsFiscalesDe(f.situationFamiliale, f.enfantsACharge));
  await tx.update(employees).set({ salaireBase, netConvenu, updatedAt: new Date(), version: sql`${employees.version} + 1` }).where(eq(employees.id, f.id));
  await journaliser(tx, organizationId, userId, "salarie.remuneration", f.id, { salarie: f.nom, salaireBase, netConvenu }, { salaireBase: f.salaireBase, netConvenu: f.netConvenu });
  return { nom: f.nom, salaireBase, netConvenu };
}

// ------------------------------------------------------------------ absences

/**
 * Ce que Présences sait du mois : décompte des jours, congés accordés, soldes
 * en fin de mois. Lu AVANT la transaction de paie, qui le reçoit tout fait.
 */
export async function contexteAbsences(organizationId: string, mois: string): Promise<ContexteAbsences> {
  const { debut, fin } = bornesMois(mois);
  const [reglages, feries, accordes] = await Promise.all([
    reglagesDe(organizationId),
    feriesEntre(organizationId, debut, fin),
    db
      .select({ employeeId: conges.employeeId, nature: conges.nature, debut: conges.debut, fin: conges.fin, debutDemi: conges.debutDemi, finDemi: conges.finDemi })
      .from(conges)
      .where(
        and(
          eq(conges.organizationId, organizationId),
          eq(conges.statut, "approuve"),
          inArray(conges.nature, ["paye", "sans_solde"]),
          lte(conges.debut, fin),
          gte(conges.fin, debut),
          isNull(conges.deletedAt),
        ),
      ),
  ]);
  const soldes = await soldesConges(organizationId, reglages, fin);
  return {
    options: { decompte: reglages.decompte, joursTravailles: reglages.joursTravailles, feries: new Set(feries.keys()) },
    conges: accordes.map((c) => ({ ...c, nature: c.nature as "paye" | "sans_solde" })),
    soldes: new Map(soldes.map((s) => [s.salarie.id, s.solde])),
  };
}

// ------------------------------------------------------------------ périodes

async function periodeVerrouillee(tx: Transaction, organizationId: string, id: string) {
  const [p] = await tx.select().from(periodesPaie).where(and(eq(periodesPaie.id, id), eq(periodesPaie.organizationId, organizationId), isNull(periodesPaie.deletedAt))).for("update");
  if (!p) throw new Error("Période de paie introuvable.");
  return p;
}

/**
 * Prépare la paie d'un mois : un bulletin par collaborateur sous contrat pendant le
 * mois, calculé sur son salaire de base moins les jours non dus (entrée ou
 * sortie en cours de mois, congé sans solde). Relancée, elle ajoute les
 * nouveaux collaborateurs et recalcule les bulletins déjà là avec le barème et les
 * congés du jour, sans toucher aux éléments variables saisis.
 */
export async function preparerPeriodeDans(
  tx: Transaction,
  organizationId: string,
  mois: string,
  bareme: BaremePaie,
  absences: ContexteAbsences,
  userId: string,
): Promise<{ id: string; bulletins: number }> {
  if (!moisValide(mois)) throw new Error("Mois invalide.");
  let [periode] = await tx.select().from(periodesPaie).where(and(eq(periodesPaie.organizationId, organizationId), eq(periodesPaie.mois, mois))).for("update");
  if (periode?.statut === "validee") throw new Error(`La paie de ce mois est déjà validée.`);
  if (!periode) {
    const id = newId();
    await tx.insert(periodesPaie).values({ id, organizationId, mois });
    [periode] = await tx.select().from(periodesPaie).where(eq(periodesPaie.id, id));
  }

  const bornes = bornesMois(mois);
  const salaries = await tx
    .select()
    .from(employees)
    .where(
      and(
        eq(employees.organizationId, organizationId),
        eq(employees.actif, true),
        isNull(employees.deletedAt),
        lte(employees.debut, bornes.fin),
        or(isNull(employees.fin), gte(employees.fin, bornes.debut)),
      ),
    )
    .orderBy(asc(employees.matricule));
  const existants = await tx.select().from(bulletinsPaie).where(eq(bulletinsPaie.periodeId, periode.id));
  const parSalarie = new Map(existants.map((b) => [b.employeId, b]));

  let prepares = 0;
  for (const s of salaries) {
    const deja = parSalarie.get(s.id);
    // Retiré de la paie du mois : il le reste, la préparation ne le rétablit pas.
    if (deja?.deletedAt) continue;
    prepares++;
    const a = absencesDuMois(mois, s, absences);
    const joursAbsenceSaisis = Math.min(deja?.joursAbsenceSaisis ?? 0, a.joursMois - a.joursHorsContrat - a.joursSansSolde);
    const partsFiscales = deja?.partsFiscalesSaisies ? deja.partsFiscales : partsFiscalesDe(s.situationFamiliale, s.enfantsACharge);
    const salaireBase = salaireBaseDe(s, bareme, partsFiscales);
    const elements: ElementsVariables = {
      salaireBase,
      retenueAbsence: retenueAbsence(salaireBase, a.joursHorsContrat + a.joursSansSolde + joursAbsenceSaisis, a.joursMois),
      primesImposables: deja?.primesImposables ?? 0,
      indemnitesNonImposables: deja?.indemnitesNonImposables ?? 0,
      retenuesDiverses: deja?.retenuesDiverses ?? 0,
      rappel: deja?.rappel ?? 0,
      partsFiscales,
    };
    const c = calculerBulletinPaie(elements, bareme);
    const valeurs = {
      matricule: s.matricule,
      nom: s.nom,
      poste: s.poste,
      numeroCnps: s.numeroCnps,
      ...elements,
      netConvenu: s.netConvenu,
      joursMois: a.joursMois,
      joursHorsContrat: a.joursHorsContrat,
      joursSansSolde: a.joursSansSolde,
      rappelLibelle: deja?.rappelLibelle ?? null,
      joursAbsenceSaisis,
      congesPris: a.congesPris,
      soldeConges: a.soldeConges,
      ...colonnesCalculees(c),
    };
    if (deja) {
      await tx.update(bulletinsPaie).set({ ...valeurs, updatedAt: new Date(), version: sql`${bulletinsPaie.version} + 1` }).where(eq(bulletinsPaie.id, deja.id));
    } else {
      await tx.insert(bulletinsPaie).values({ id: newId(), organizationId, periodeId: periode.id, employeId: s.id, ...valeurs });
    }
  }
  await journaliser(tx, organizationId, userId, "paie.preparer", periode.id, { mois, salaries: prepares });
  return { id: periode.id, bulletins: prepares };
}

/** Ce qui se saisit sur un bulletin en préparation. */
export interface SaisieElements {
  primesImposables: number;
  indemnitesNonImposables: number;
  retenuesDiverses: number;
  /** Absences non rémunérées constatées, en centièmes de jour. */
  joursAbsenceSaisis: number;
  /** Rappel de salaire, signé, et ce qu'il rattrape. */
  rappel: number;
  rappelLibelle: string | null;
  /** Lignes libres : quand elles sont données, les trois sommes en sont tirées. */
  lignes?: LigneVariable[];
  /** Parts fiscales saisies, en dixièmes ; absentes, elles ne changent pas. */
  partsFiscales?: number;
}

/** Lignes et parts d'une saisie, contrôlées, et les sommes qu'en lit le calcul. */
function lireSaisieLignes(saisie: SaisieElements) {
  const { lignes, partsFiscales, ...reste } = saisie;
  if (partsFiscales !== undefined && (!Number.isInteger(partsFiscales) || partsFiscales < 10 || partsFiscales > 50 || partsFiscales % 5 !== 0)) {
    throw new Error("Les parts fiscales vont de 1 à 5, par demi-part.");
  }
  if (!lignes) return { reste, lignes: undefined, partsFiscales };
  const refus = refusLignes(lignes);
  if (refus) throw new Error(refus);
  const propres = lignes.map((l) => ({ libelle: l.libelle.trim(), montant: l.montant, nature: l.nature }));
  return { reste: { ...reste, ...sommesLignes(propres) }, lignes: propres, partsFiscales };
}

/** Éléments variables d'un bulletin en préparation : primes, indemnités, retenues, absences. */
export async function modifierElementsDans(
  tx: Transaction,
  organizationId: string,
  bulletinId: string,
  saisie: SaisieElements,
  bareme: BaremePaie,
  userId: string,
): Promise<{ nom: string; net: number }> {
  const [b] = await tx.select().from(bulletinsPaie).where(and(eq(bulletinsPaie.id, bulletinId), eq(bulletinsPaie.organizationId, organizationId), isNull(bulletinsPaie.deletedAt))).for("update");
  if (!b) throw new Error("Bulletin introuvable.");
  const periode = await periodeVerrouillee(tx, organizationId, b.periodeId);
  if (periode.statut === "validee") throw new Error("La paie de ce mois est validée : ses bulletins ne se modifient plus.");
  const lu = lireSaisieLignes(saisie);
  const { joursAbsenceSaisis, rappelLibelle: libelle, ...montants } = lu.reste;
  const rappelLibelle = montants.rappel ? libelle?.trim() || null : null;
  if (montants.rappel && !rappelLibelle) throw new Error("Dites ce que le rappel rattrape : « Rappel de salaire de mars 2026 ».");
  if (!Number.isInteger(joursAbsenceSaisis) || joursAbsenceSaisis < 0 || joursAbsenceSaisis % 50 !== 0) throw new Error("Les absences se comptent en jours ou demi-journées.");
  const parts = lu.partsFiscales !== undefined ? { partsFiscales: lu.partsFiscales, partsFiscalesSaisies: true } : {};
  if (joursAbsenceSaisis > 0 && b.joursMois === 0) throw new Error("Recalculez d'abord la paie du mois : ce bulletin ne connaît pas encore ses jours.");
  const nonPayes = b.joursHorsContrat + b.joursSansSolde + joursAbsenceSaisis;
  if (nonPayes > b.joursMois) throw new Error("Plus de jours d'absence que de jours dans le mois.");
  // Un net convenu tient quand les parts changent : c'est le brut qui bouge.
  const partsFiscales = lu.partsFiscales ?? b.partsFiscales;
  const salaireBase = salaireBaseDe(b, bareme, partsFiscales);
  const elements = { ...montants, salaireBase, retenueAbsence: retenueAbsence(salaireBase, nonPayes, b.joursMois) };
  const c = calculerBulletinPaie({ partsFiscales, ...elements }, bareme);
  await tx
    .update(bulletinsPaie)
    .set({
      ...elements,
      ...parts,
      ...(lu.lignes ? { lignes: lu.lignes } : {}),
      joursAbsenceSaisis,
      rappelLibelle,
      ...colonnesCalculees(c),
      updatedAt: new Date(),
      version: sql`${bulletinsPaie.version} + 1`,
    })
    .where(eq(bulletinsPaie.id, b.id));
  await journaliser(tx, organizationId, userId, "paie.elements", b.id, { salarie: b.nom, ...elements, joursAbsenceSaisis, net: c.net });
  return { nom: b.nom, net: c.net };
}

/**
 * Rappel proposé pour un bulletin en préparation : relit les bulletins validés
 * du collaborateur depuis `depuis`, avant le mois de ce bulletin, et chiffre l'écart
 * avec `nouveauSalaire`. Ne modifie rien : la saisie reste à faire.
 */
export async function proposerRappel(
  organizationId: string,
  bulletinId: string,
  depuis: string,
  nouveauSalaire: number,
): Promise<{ montant: number; mois: string[]; libelle: string }> {
  if (!moisValide(depuis)) throw new Error("Mois de départ invalide.");
  const [b] = await db
    .select({ employeId: bulletinsPaie.employeId, mois: periodesPaie.mois })
    .from(bulletinsPaie)
    .innerJoin(periodesPaie, eq(periodesPaie.id, bulletinsPaie.periodeId))
    .where(and(eq(bulletinsPaie.id, bulletinId), eq(bulletinsPaie.organizationId, organizationId), isNull(bulletinsPaie.deletedAt)));
  if (!b) throw new Error("Bulletin introuvable.");
  if (depuis >= b.mois) throw new Error("Le rappel porte sur des mois déjà payés, avant celui-ci.");
  const passes = await db
    .select({ mois: periodesPaie.mois, salaireBase: bulletinsPaie.salaireBase, retenueAbsence: bulletinsPaie.retenueAbsence })
    .from(bulletinsPaie)
    .innerJoin(periodesPaie, eq(periodesPaie.id, bulletinsPaie.periodeId))
    .where(
      and(
        eq(bulletinsPaie.organizationId, organizationId),
        eq(bulletinsPaie.employeId, b.employeId),
        eq(periodesPaie.statut, "validee"),
        gte(periodesPaie.mois, depuis),
        lt(periodesPaie.mois, b.mois),
        isNull(bulletinsPaie.annuleLe),
        isNull(bulletinsPaie.deletedAt),
        isNull(periodesPaie.deletedAt),
      ),
    );
  return rappelRetroactif(passes, nouveauSalaire);
}

/**
 * Retire un collaborateur de la paie du mois en préparation (absent tout le
 * mois, sorti avant le début) : suppression logique, qui tient à la
 * préparation suivante. La console des données le rétablit. Un bulletin
 * validé ne se retire pas : il s'annule.
 */
export async function retirerBulletinDans(tx: Transaction, organizationId: string, bulletinId: string, userId: string): Promise<{ nom: string }> {
  const [b] = await tx.select().from(bulletinsPaie).where(and(eq(bulletinsPaie.id, bulletinId), eq(bulletinsPaie.organizationId, organizationId), isNull(bulletinsPaie.deletedAt))).for("update");
  if (!b) throw new Error("Bulletin introuvable.");
  const periode = await periodeVerrouillee(tx, organizationId, b.periodeId);
  if (periode.statut === "validee") throw new Error("La paie de ce mois est validée : un bulletin validé ne se retire pas, il s'annule.");
  await tx
    .update(bulletinsPaie)
    .set({ deletedAt: new Date(), updatedAt: new Date(), version: sql`${bulletinsPaie.version} + 1` })
    .where(eq(bulletinsPaie.id, b.id));
  await journaliser(tx, organizationId, userId, "paie.retirer", b.id, { salarie: b.nom, mois: periode.mois });
  return { nom: b.nom };
}

/**
 * Valide la paie du mois : barème vérifié exigé, bulletins recalculés une
 * dernière fois, numérotés, figés, et l'écriture de paie passée au journal
 * des opérations diverses. Irréversible : une erreur se corrige le mois suivant
 * par un rappel, comme sur un bulletin papier.
 */
export async function validerPeriodeDans(tx: Transaction, organizationId: string, periodeId: string, bareme: BaremePaie, userId: string): Promise<{ mois: string; ecriture: string; bulletins: number }> {
  const periode = await periodeVerrouillee(tx, organizationId, periodeId);
  if (periode.statut === "validee") throw new Error("Cette paie est déjà validée.");
  const bulletins = await tx.select().from(bulletinsPaie).where(and(eq(bulletinsPaie.periodeId, periodeId), isNull(bulletinsPaie.deletedAt))).orderBy(asc(bulletinsPaie.matricule));
  if (bulletins.length === 0) throw new Error("Aucun bulletin dans cette paie.");

  const calcules = bulletins.map((b) => {
    // Le barème a pu changer depuis la préparation : un net convenu redonne son brut.
    const salaireBase = salaireBaseDe(b, bareme, b.partsFiscales);
    const base =
      salaireBase === b.salaireBase
        ? { salaireBase, retenueAbsence: b.retenueAbsence }
        : { salaireBase, retenueAbsence: retenueAbsence(salaireBase, b.joursHorsContrat + b.joursSansSolde + b.joursAbsenceSaisis, b.joursMois) };
    return { b, base, c: calculerBulletinPaie({ ...b, ...base }, bareme) };
  });
  const totaux = totaliser(calcules.map(({ b, c }) => ({ ...c, indemnitesNonImposables: b.indemnitesNonImposables, retenuesDiverses: b.retenuesDiverses })));
  const date = finDeMois(periode.mois);
  const ecriture = await enregistrerEcritureDans(tx, ecriturePaie({ mois: periode.mois, date, totaux, salaries: bulletins.length }), {
    organizationId,
    userId,
    origine: "paie",
    pieceId: periodeId,
    exercice: date.slice(0, 4),
    dateIso: date,
  });

  const [annee, m] = periode.mois.split("-");
  for (const { b, base, c } of calcules) {
    const numero = await prochainNumero(tx, organizationId, { cle: "bulletin", prefix: `BUL-${annee}-${m}-`, padding: 4, periode: periode.mois });
    await tx
      .update(bulletinsPaie)
      .set({
        numero,
        ...base,
        ...colonnesCalculees(c),
        updatedAt: new Date(),
        version: sql`${bulletinsPaie.version} + 1`,
      })
      .where(eq(bulletinsPaie.id, b.id));
  }
  await tx
    .update(periodesPaie)
    .set({
      statut: "validee",
      baremeApplique: bareme,
      totalBrut: totaux.brut,
      totalNet: totaux.net,
      totalCnps: totaux.totalCnps,
      totalImpot: totaux.impot + totaux.taxesEmployeur,
      totalPatronal: totaux.chargesPatronales + totaux.taxesEmployeur,
      ecriture,
      valideeLe: new Date(),
      valideeParUserId: userId,
      updatedAt: new Date(),
      version: sql`${periodesPaie.version} + 1`,
    })
    .where(eq(periodesPaie.id, periodeId));
  await journaliser(tx, organizationId, userId, "paie.valider", periodeId, { mois: periode.mois, ecriture, bulletins: bulletins.length, net: totaux.net });
  return { mois: periode.mois, ecriture, bulletins: bulletins.length };
}

async function compteTresorerie(tx: Transaction, organizationId: string, id: string) {
  const [c] = await tx.select().from(comptesTresorerie).where(and(eq(comptesTresorerie.id, id), eq(comptesTresorerie.organizationId, organizationId), isNull(comptesTresorerie.deletedAt))).for("update");
  if (!c || !c.actif) throw new Error("Compte de trésorerie introuvable ou fermé.");
  return { ref: { numero: c.compte, libelle: c.nom, nature: c.nature, nom: c.nom }, journal: (c.nature === "banque" ? "BQ" : "CA") as "BQ" | "CA", id: c.id };
}

/**
 * Paie les salaires d'une paie validée : une écriture par collaborateur, depuis le
 * compte choisi. Les bulletins déjà payés sont laissés de côté.
 */
export async function payerSalairesDans(
  tx: Transaction,
  organizationId: string,
  periodeId: string,
  v: { compteTresorerieId: string; date: string; bulletinIds?: string[] | null },
  userId: string,
): Promise<{ payes: number; montant: number }> {
  const periode = await periodeVerrouillee(tx, organizationId, periodeId);
  if (periode.statut !== "validee") throw new Error("Validez la paie avant de payer les salaires.");
  const compte = await compteTresorerie(tx, organizationId, v.compteTresorerieId);
  const tous = await tx
    .select()
    .from(bulletinsPaie)
    .where(and(eq(bulletinsPaie.periodeId, periodeId), isNull(bulletinsPaie.payeLe), isNull(bulletinsPaie.annuleLe), isNull(bulletinsPaie.deletedAt)))
    .for("update");
  const choisis = v.bulletinIds?.length ? tous.filter((b) => v.bulletinIds!.includes(b.id)) : tous;
  const aPayer = choisis.filter((b) => b.net > 0);
  if (aPayer.length === 0) throw new Error("Aucun salaire à payer.");
  const montant = aPayer.reduce((s, b) => s + b.net, 0);
  await exigerProvision(tx, organizationId, compte.ref, montant);

  for (const b of aPayer) {
    const ecriture = await enregistrerEcritureDans(
      tx,
      ecriturePaiementSalaire({ piece: `${b.numero}-P`, date: v.date, salarie: `${b.nom} (${b.matricule})`, montant: b.net, tresorerie: { ...compte.ref, journal: compte.journal } }),
      { organizationId, userId, origine: "paie", pieceId: b.id, exercice: v.date.slice(0, 4), dateIso: v.date },
    );
    await tx
      .update(bulletinsPaie)
      .set({ payeLe: v.date, paiementEcriture: ecriture, compteTresorerieId: compte.id, updatedAt: new Date(), version: sql`${bulletinsPaie.version} + 1` })
      .where(eq(bulletinsPaie.id, b.id));
  }
  await journaliser(tx, organizationId, userId, "paie.payer", periodeId, { mois: periode.mois, salaries: aPayer.length, montant, compte: compte.ref.nom });
  return { payes: aPayer.length, montant };
}

/** Verse à la CNPS ou au Trésor ce que la paie du mois leur doit. */
export async function verserDans(
  tx: Transaction,
  organizationId: string,
  periodeId: string,
  organisme: "cnps" | "impot",
  v: { compteTresorerieId: string; date: string },
  userId: string,
): Promise<{ montant: number; ecriture: string }> {
  const periode = await periodeVerrouillee(tx, organizationId, periodeId);
  if (periode.statut !== "validee") throw new Error("Validez la paie avant de la déclarer.");
  if (organisme === "cnps" ? periode.cnpsVerseeLe : periode.impotVerseLe) throw new Error("Ce versement est déjà enregistré.");
  const montant = organisme === "cnps" ? periode.totalCnps : periode.totalImpot;
  const compte = await compteTresorerie(tx, organizationId, v.compteTresorerieId);
  await exigerProvision(tx, organizationId, compte.ref, montant);
  const ecriture = await enregistrerEcritureDans(
    tx,
    ecritureVersement({ organisme, piece: `${organisme === "cnps" ? "CNPS" : "ITS"}-${periode.mois}`, date: v.date, mois: periode.mois, montant, tresorerie: { ...compte.ref, journal: compte.journal } }),
    { organizationId, userId, origine: "paie", pieceId: periodeId, exercice: v.date.slice(0, 4), dateIso: v.date },
  );
  await tx
    .update(periodesPaie)
    .set(
      organisme === "cnps"
        ? { cnpsVerseeLe: v.date, cnpsEcriture: ecriture, updatedAt: new Date() }
        : { impotVerseLe: v.date, impotEcriture: ecriture, updatedAt: new Date() },
    )
    .where(eq(periodesPaie.id, periodeId));
  await journaliser(tx, organizationId, userId, organisme === "cnps" ? "paie.verser_cnps" : "paie.verser_impot", periodeId, { mois: periode.mois, montant, ecriture });
  return { montant, ecriture };
}


// ------------------------------------------------- annulation et réédition

/** Relit une écriture passée, pour la contrepasser telle qu'elle a été écrite. */
async function lireEcriture(tx: Transaction, organizationId: string, numero: string, pieceId: string): Promise<Ecriture> {
  const [e] = await tx
    .select({ id: ecritures.id, journal: ecritures.journal, date: ecritures.dateEcriture, piece: ecritures.pieceNumero, libelle: ecritures.libelle })
    .from(ecritures)
    .where(and(eq(ecritures.organizationId, organizationId), eq(ecritures.numero, numero), eq(ecritures.pieceId, pieceId)));
  if (!e) throw new Error(`L'écriture ${numero} est introuvable.`);
  const lignes = await tx
    .select({ compte: lignesEcriture.compte, libelleCompte: lignesEcriture.libelleCompte, auxiliaire: lignesEcriture.auxiliaire, debit: lignesEcriture.debit, credit: lignesEcriture.credit })
    .from(lignesEcriture)
    .where(and(eq(lignesEcriture.ecritureId, e.id), eq(lignesEcriture.organizationId, organizationId)))
    .orderBy(asc(lignesEcriture.ordre));
  return {
    journal: e.journal,
    date: String(e.date).slice(0, 10),
    piece: e.piece,
    libelle: e.libelle,
    lignes: lignes.map((l) => ({ compte: l.compte, libelleCompte: l.libelleCompte, ...(l.auxiliaire ? { auxiliaire: l.auxiliaire } : {}), debit: Number(l.debit), credit: Number(l.credit) })),
  };
}

async function passerPaie(tx: Transaction, organizationId: string, userId: string, pieceId: string, ecriture: Ecriture): Promise<string> {
  return enregistrerEcritureDans(tx, ecriture, { organizationId, userId, origine: "paie", pieceId, exercice: ecriture.date.slice(0, 4), dateIso: ecriture.date });
}

/** Ajoute (signe +1) ou retire (signe −1) la part d'un bulletin aux totaux du mois. */
async function ajusterTotauxPeriode(tx: Transaction, periodeId: string, b: Parameters<typeof totauxDuBulletin>[0], signe: 1 | -1) {
  const t = totauxDuBulletin(b);
  await tx
    .update(periodesPaie)
    .set({
      totalBrut: sql`${periodesPaie.totalBrut} + ${signe * t.brut}`,
      totalNet: sql`${periodesPaie.totalNet} + ${signe * t.net}`,
      totalCnps: sql`${periodesPaie.totalCnps} + ${signe * t.totalCnps}`,
      totalImpot: sql`${periodesPaie.totalImpot} + ${signe * (t.impot + t.taxesEmployeur)}`,
      totalPatronal: sql`${periodesPaie.totalPatronal} + ${signe * (t.chargesPatronales + t.taxesEmployeur)}`,
      updatedAt: new Date(),
      version: sql`${periodesPaie.version} + 1`,
    })
    .where(eq(periodesPaie.id, periodeId));
}

const resumeBulletin = (b: typeof bulletinsPaie.$inferSelect) => ({
  numero: b.numero,
  salarie: b.nom,
  salaireBase: b.salaireBase,
  primesImposables: b.primesImposables,
  indemnitesNonImposables: b.indemnitesNonImposables,
  retenuesDiverses: b.retenuesDiverses,
  joursAbsenceSaisis: b.joursAbsenceSaisis,
  rappel: b.rappel,
  brut: b.brut,
  net: b.net,
  payeLe: b.payeLe,
});

export interface BulletinAnnule {
  numero: string;
  nom: string;
  employeId: string;
  mois: string;
  /** Contre-passation de sa part de l'écriture de paie. */
  ecriture: string;
  /** Contre-passation du paiement, s'il était payé : l'argent revient au compte. */
  ecriturePaiement: string | null;
}

/**
 * Annule un bulletin validé : il garde son numéro et reste lisible, barré.
 * Sa part de l'écriture de paie est contrepassée, et son paiement s'il était
 * payé — l'argent revient au compte qui l'avait versé. Les totaux du mois
 * baissent d'autant. Refusé une fois la CNPS ou l'impôt du mois versés.
 * Réservé à qui administre les bulletins : l'action le vérifie.
 */
export async function annulerBulletinDans(
  tx: Transaction,
  organizationId: string,
  bulletinId: string,
  motif: string,
  userId: string,
  aujourdhui: string,
): Promise<BulletinAnnule> {
  const [b] = await tx.select().from(bulletinsPaie).where(and(eq(bulletinsPaie.id, bulletinId), eq(bulletinsPaie.organizationId, organizationId), isNull(bulletinsPaie.deletedAt))).for("update");
  if (!b) throw new Error("Bulletin introuvable.");
  const periode = await periodeVerrouillee(tx, organizationId, b.periodeId);
  const refus = refusAnnulationBulletin(b, periode, motif);
  if (refus) throw new Error(refus);
  const numero = b.numero!;
  const date = dateCorrectionPaie(periode.mois, aujourdhui);

  // Sa part de l'écriture du mois — ou sa propre écriture, s'il a été réédité.
  const part = b.ecriture
    ? await lireEcriture(tx, organizationId, b.ecriture, b.id)
    : ecriturePaie({ mois: periode.mois, date, totaux: totauxDuBulletin(b), salaries: 1 });
  const ecriture = await passerPaie(tx, organizationId, userId, b.id, contrepasser(part, `${numero}-AN`, `Annulation du bulletin ${numero} — ${b.nom}`, date));

  let ecriturePaiement: string | null = null;
  if (b.paiementEcriture) {
    const paiement = await lireEcriture(tx, organizationId, b.paiementEcriture, b.id);
    ecriturePaiement = await passerPaie(tx, organizationId, userId, b.id, contrepasser(paiement, `${numero}-AP`, `Annulation du paiement du bulletin ${numero} — ${b.nom}`, date));
  }

  await tx
    .update(bulletinsPaie)
    .set({
      annuleLe: new Date(),
      annuleParUserId: userId,
      motifAnnulation: motif.trim().slice(0, 300),
      annulationEcriture: ecriture,
      annulationPaiementEcriture: ecriturePaiement,
      updatedAt: new Date(),
      version: sql`${bulletinsPaie.version} + 1`,
    })
    .where(eq(bulletinsPaie.id, b.id));
  await ajusterTotauxPeriode(tx, periode.id, b, -1);
  await journaliser(tx, organizationId, userId, "paie.annuler_bulletin", b.id, { numero, motif: motif.trim(), ecriture, ecriturePaiement }, resumeBulletin(b));
  return { numero, nom: b.nom, employeId: b.employeId, mois: periode.mois, ecriture, ecriturePaiement };
}

/** Ce que l'on corrige en rééditant : le salaire de base du bulletin et ses éléments variables. */
export interface SaisieReedition extends SaisieElements {
  salaireBase: number;
}

/**
 * Réédite un bulletin annulé : nouveau bulletin du même mois et du même
 * collaborateur, calculé sur le barème appliqué ce mois-là, sous le numéro
 * suivant du mois. Il passe sa propre écriture de paie ; il reste à payer.
 * Les totaux du mois montent d'autant.
 */
export async function reediterBulletinDans(
  tx: Transaction,
  organizationId: string,
  annuleId: string,
  saisie: SaisieReedition,
  userId: string,
  aujourdhui: string,
): Promise<{ id: string; numero: string; nom: string; net: number; ecriture: string }> {
  const [a] = await tx.select().from(bulletinsPaie).where(and(eq(bulletinsPaie.id, annuleId), eq(bulletinsPaie.organizationId, organizationId), isNull(bulletinsPaie.deletedAt))).for("update");
  if (!a) throw new Error("Bulletin introuvable.");
  if (!a.annuleLe) throw new Error("Seul un bulletin annulé se réédite.");
  const periode = await periodeVerrouillee(tx, organizationId, a.periodeId);
  if (periode.cnpsVerseeLe || periode.impotVerseLe) throw new Error("La CNPS ou l'impôt de ce mois sont déjà versés : corrigez par un rappel sur la paie du mois suivant.");
  if (!periode.baremeApplique) throw new Error("Le barème de ce mois est introuvable.");
  const [enVigueur] = await tx
    .select({ numero: bulletinsPaie.numero })
    .from(bulletinsPaie)
    .where(and(eq(bulletinsPaie.periodeId, a.periodeId), eq(bulletinsPaie.employeId, a.employeId), isNull(bulletinsPaie.annuleLe), isNull(bulletinsPaie.deletedAt)));
  if (enVigueur) throw new Error(`${a.nom} a déjà un bulletin en vigueur ce mois-ci : ${enVigueur.numero}.`);

  if (!Number.isInteger(saisie.salaireBase) || saisie.salaireBase < 0) throw new Error("Salaire de base illisible.");
  const { salaireBase: baseSaisie, ...saisieElements } = saisie;
  const lu = lireSaisieLignes(saisieElements);
  const { joursAbsenceSaisis, rappelLibelle: libelle, ...montants } = lu.reste;
  const rappelLibelle = montants.rappel ? libelle?.trim() || null : null;
  if (montants.rappel && !rappelLibelle) throw new Error("Dites ce que le rappel rattrape : « Rappel de salaire de mars 2026 ».");
  if (!Number.isInteger(joursAbsenceSaisis) || joursAbsenceSaisis < 0 || joursAbsenceSaisis % 50 !== 0) throw new Error("Les absences se comptent en jours ou demi-journées.");
  const nonPayes = a.joursHorsContrat + a.joursSansSolde + joursAbsenceSaisis;
  if (nonPayes > a.joursMois) throw new Error("Plus de jours d'absence que de jours dans le mois.");
  // Salaire de base laissé tel quel : le net convenu continue de le donner. Changé à la main : le brut saisi fait foi.
  const partsFiscales = lu.partsFiscales ?? a.partsFiscales;
  const netConvenu = baseSaisie === a.salaireBase ? a.netConvenu : null;
  const salaireBase = salaireBaseDe({ salaireBase: baseSaisie, netConvenu }, periode.baremeApplique, partsFiscales);
  const elements = { ...montants, salaireBase, partsFiscales, retenueAbsence: retenueAbsence(salaireBase, nonPayes, a.joursMois) };
  const c = calculerBulletinPaie(elements, periode.baremeApplique);

  const [annee, m] = periode.mois.split("-");
  const numero = await prochainNumero(tx, organizationId, { cle: "bulletin", prefix: `BUL-${annee}-${m}-`, padding: 4, periode: periode.mois });
  const id = newId();
  const date = dateCorrectionPaie(periode.mois, aujourdhui);
  const totaux = totaliser([{ ...c, indemnitesNonImposables: elements.indemnitesNonImposables, retenuesDiverses: elements.retenuesDiverses }]);
  const ecriture = await passerPaie(tx, organizationId, userId, id, {
    ...ecriturePaie({ mois: periode.mois, date, totaux, salaries: 1 }),
    piece: numero,
    libelle: `Bulletin ${numero} — ${a.nom}, réédition de ${a.numero}`,
  });

  const nouveau = {
    id,
    organizationId,
    periodeId: a.periodeId,
    employeId: a.employeId,
    numero,
    matricule: a.matricule,
    nom: a.nom,
    poste: a.poste,
    numeroCnps: a.numeroCnps,
    ...elements,
    netConvenu,
    joursMois: a.joursMois,
    joursHorsContrat: a.joursHorsContrat,
    joursSansSolde: a.joursSansSolde,
    joursAbsenceSaisis,
    congesPris: a.congesPris,
    soldeConges: a.soldeConges,
    rappelLibelle,
    partsFiscalesSaisies: lu.partsFiscales !== undefined || a.partsFiscalesSaisies,
    lignes: lu.lignes ?? a.lignes,
    ...colonnesCalculees(c),
    remplaceId: a.id,
    ecriture,
  };
  await tx.insert(bulletinsPaie).values(nouveau);
  await ajusterTotauxPeriode(tx, periode.id, nouveau, 1);
  await journaliser(tx, organizationId, userId, "paie.reediter_bulletin", id, { numero, remplace: a.numero, ecriture, ...elements, joursAbsenceSaisis, net: c.net });
  return { id, numero, nom: a.nom, net: c.net, ecriture };
}

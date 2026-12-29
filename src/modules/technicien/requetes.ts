import "server-only";

import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { newId } from "@/lib/ids";
import { prochainNumero } from "@/lib/sequences";
import { estLundi, finSemaine, lundiDe } from "@/modules/activite-commerciale/regles";
import { notifier } from "@/modules/communication/notifications";
import { chantierOuvert, executeAvant } from "@/modules/projets/journal";
import { journauxChantier } from "@/modules/projets/journal-schema";
import { projets } from "@/modules/projets/schema";
import { projetDuTerrain } from "@/modules/projets/terrain";
import { estJour } from "@/modules/taches/rapports-regles";

import {
  ETAPES,
  LIBELLE_NATURE,
  MATERIEL,
  chiffresDesFiches,
  estAvis,
  estEtatMateriel,
  estNature,
  manquesAuDemarrage,
  nonConformes,
  refusPoints,
  type ChiffresHebdo,
  type EtatMateriel,
  type PointControle,
} from "./regles";
import { controlesChantier, plansTravail, rapportsHebdoChantier, reservesChantier, type ControleChantier, type PlanTravail, type RapportHebdo, type ReserveChantier } from "./schema";

const propre = (v: string | null | undefined, max: number): string | null => {
  const t = (v ?? "").trim();
  return t ? t.slice(0, max) : null;
};
const nomDe = (colonne: typeof plansTravail.pretParUserId | typeof rapportsHebdoChantier.redigeParUserId | typeof rapportsHebdoChantier.vuParUserId | typeof controlesChantier.controleParUserId | typeof reservesChantier.leveeParUserId) =>
  sql<string | null>`(select u.full_name from ${users} u where u.id = ${colonne})`;

async function exigerChantier(organizationId: string, projetId: string) {
  const p = await projetDuTerrain(organizationId, projetId);
  if (!p) throw new Error("Chantier introuvable.");
  if (!chantierOuvert(p.statut)) throw new Error("Ce chantier est clos.");
  return p;
}

// -------------------------------------------------------------- préparation

export type PlanVu = PlanTravail & { pretPar: string | null };

export async function planDe(organizationId: string, projetId: string): Promise<PlanVu | null> {
  const [l] = await db
    .select({ p: plansTravail, pretPar: nomDe(plansTravail.pretParUserId) })
    .from(plansTravail)
    .where(and(eq(plansTravail.organizationId, organizationId), eq(plansTravail.projetId, projetId), isNull(plansTravail.deletedAt)));
  return l ? { ...l.p, pretPar: l.pretPar } : null;
}

export async function ouvrirPlanPour(organizationId: string, userId: string, projetId: string, debut: string): Promise<string> {
  if (!estJour(debut)) throw new Error("Indiquez le premier jour des études.");
  await exigerChantier(organizationId, projetId);
  if (await planDe(organizationId, projetId)) throw new Error("Ce chantier a déjà son plan de travail.");
  const id = newId();
  const annee = debut.slice(0, 4);
  const numero = await db.transaction(async (tx) => {
    const num = await prochainNumero(tx, organizationId, { cle: "plan_travail", prefix: `PT-${annee}-`, padding: 5, periode: annee });
    await tx.insert(plansTravail).values({ id, organizationId, projetId, numero: num, debut, creePar: userId });
    return num;
  });
  await tracerPour(organizationId, userId, { action: "technicien.plan.ouvrir", entite: "plan_travail", entiteId: id, apres: { numero, debut } });
  return numero;
}

/** Écrit sur le plan. Déclaré prêt, le chantier garde son avis, ses contraintes et son matériel ; les étapes, elles, continuent. */
async function changerPlan(organizationId: string, userId: string, projetId: string, action: string, calculer: (p: PlanVu) => Partial<typeof plansTravail.$inferInsert>): Promise<void> {
  await exigerChantier(organizationId, projetId);
  const p = await planDe(organizationId, projetId);
  if (!p) throw new Error("Ouvrez d'abord le plan de travail.");
  const valeurs = calculer(p);
  const [fait] = await db
    .update(plansTravail)
    .set({ ...valeurs, updatedAt: new Date(), version: p.version + 1 })
    .where(and(eq(plansTravail.id, p.id), eq(plansTravail.version, p.version)))
    .returning({ id: plansTravail.id });
  if (!fait) throw new Error("Le plan a changé entre-temps : rechargez la page.");
  await tracerPour(organizationId, userId, { action: `technicien.plan.${action}`, entite: "plan_travail", entiteId: p.id, apres: valeurs });
}

export async function modifierPlanPour(
  organizationId: string,
  userId: string,
  projetId: string,
  n: { debut: string; objectifs: string | null; contraintes: string | null; avis: string | null; materiel: Record<string, string> },
): Promise<void> {
  if (!estJour(n.debut)) throw new Error("Indiquez le premier jour des études.");
  if (n.avis && !estAvis(n.avis)) throw new Error("Avis inconnu.");
  if (n.avis && n.avis !== "favorable" && !propre(n.contraintes, 4000)) throw new Error("Dites quelles contraintes motivent cet avis.");
  const materiel: Record<string, EtatMateriel> = {};
  for (const { cle } of MATERIEL) {
    const etat = n.materiel[cle];
    if (estEtatMateriel(etat)) materiel[cle] = etat;
  }
  await changerPlan(organizationId, userId, projetId, "modifier", (p) => {
    if (p.pretLe) throw new Error("Le chantier est déclaré prêt : rouvrez la préparation pour la modifier.");
    return { debut: n.debut, objectifs: propre(n.objectifs, 4000), contraintes: propre(n.contraintes, 4000), avis: estAvis(n.avis) ? n.avis : null, materiel };
  });
}

export async function cocherEtapePlanPour(organizationId: string, acteur: { userId: string; nom: string }, projetId: string, cle: string, fait: boolean, aujourdhui: string): Promise<void> {
  const etape = ETAPES.find((e) => e.cle === cle);
  if (!etape) throw new Error("Étape inconnue.");
  await changerPlan(organizationId, acteur.userId, projetId, "etape", (p) => {
    if (p.pretLe && (etape.phase === "etudes" || etape.phase === "planification")) throw new Error("Le chantier est déclaré prêt : rouvrez la préparation pour la modifier.");
    if (!p.pretLe && etape.phase === "reception" && fait) throw new Error("Le chantier n'est pas encore déclaré prêt à démarrer.");
    const autres = p.etapes.filter((e) => e.cle !== cle);
    return { etapes: fait ? [...autres, { cle, faiteLe: aujourdhui, par: acteur.nom }] : autres };
  });
}

/** Le conducteur de travaux déclare le chantier prêt, ou rouvre la préparation. */
export async function declarerPretPour(organizationId: string, userId: string, projetId: string, pret: boolean): Promise<void> {
  await changerPlan(organizationId, userId, projetId, pret ? "pret" : "rouvrir", (p) => {
    if (Boolean(p.pretLe) === pret) throw new Error(pret ? "Ce chantier est déjà déclaré prêt." : "La préparation est déjà ouverte.");
    const manques = pret ? manquesAuDemarrage(p) : [];
    if (manques.length) throw new Error(`Il manque ${manques.join(" ; ")}.`.slice(0, 235));
    return { pretLe: pret ? new Date() : null, pretParUserId: pret ? userId : null };
  });
}

// ------------------------------------------------------------- rapport hebdo

/** Les chiffres d'une semaine de chantier, lus dans ses fiches journalières et ses contrôles. */
export async function chiffresHebdo(organizationId: string, projetId: string, lundi: string, aujourdhui: string): Promise<ChiffresHebdo> {
  const fin = finSemaine(lundi);
  const duProjet = and(eq(controlesChantier.organizationId, organizationId), eq(controlesChantier.projetId, projetId), isNull(controlesChantier.deletedAt));
  const [fiches, anterieurs, controles, reserves] = await Promise.all([
    db
      .select()
      .from(journauxChantier)
      .where(and(eq(journauxChantier.organizationId, organizationId), eq(journauxChantier.projetId, projetId), gte(journauxChantier.jour, lundi), lte(journauxChantier.jour, fin), isNull(journauxChantier.deletedAt))),
    executeAvant(organizationId, projetId, lundi),
    db.select({ points: controlesChantier.points }).from(controlesChantier).where(and(duProjet, gte(controlesChantier.jour, lundi), lte(controlesChantier.jour, fin))),
    db
      .select({
        ouvertes: sql<number>`count(*) filter (where ${reservesChantier.leveeLe} is null or ${reservesChantier.leveeLe} > ${fin})`.mapWith(Number),
        levees: sql<number>`count(*) filter (where ${reservesChantier.leveeLe} between ${lundi} and ${fin})`.mapWith(Number),
      })
      .from(reservesChantier)
      .innerJoin(controlesChantier, eq(controlesChantier.id, reservesChantier.controleId))
      .where(and(duProjet, lte(controlesChantier.jour, fin), isNull(reservesChantier.deletedAt))),
  ]);
  return {
    ...chiffresDesFiches(
      lundi,
      aujourdhui,
      fiches.map((f) => ({ ...f, materiels: f.materiels ?? [] })),
      anterieurs,
    ),
    controles: controles.length,
    nonConformites: controles.reduce((s, c) => s + nonConformes(c.points).length, 0),
    reservesOuvertes: reserves[0]?.ouvertes ?? 0,
    reservesLevees: reserves[0]?.levees ?? 0,
  };
}

export type HebdoVu = RapportHebdo & { redacteur: string | null; vuPar: string | null };

async function hebdos(organizationId: string, projetId: string, ...conditions: ReturnType<typeof eq>[]): Promise<HebdoVu[]> {
  const lignes = await db
    .select({ r: rapportsHebdoChantier, redacteur: nomDe(rapportsHebdoChantier.redigeParUserId), vuPar: nomDe(rapportsHebdoChantier.vuParUserId) })
    .from(rapportsHebdoChantier)
    .where(and(eq(rapportsHebdoChantier.organizationId, organizationId), eq(rapportsHebdoChantier.projetId, projetId), isNull(rapportsHebdoChantier.deletedAt), ...conditions))
    .orderBy(desc(rapportsHebdoChantier.semaine));
  return lignes.map(({ r, ...noms }) => ({ ...r, ...noms }));
}
export const hebdosDuProjet = (organizationId: string, projetId: string) => hebdos(organizationId, projetId);
export const hebdoDeLaSemaine = async (organizationId: string, projetId: string, lundi: string) => (await hebdos(organizationId, projetId, eq(rapportsHebdoChantier.semaine, lundi)))[0] ?? null;

export interface TextesHebdo {
  bilan: string | null;
  difficultes: string | null;
  besoins: string | null;
  semaineProchaine: string | null;
}

/** Enregistre le brouillon, ou transmet : les chiffres se figent et le conducteur de travaux est prévenu. */
export async function enregistrerHebdoPour(organizationId: string, userId: string, projetId: string, lundi: string, textes: TextesHebdo, options: { transmettre: boolean; aujourdhui: string; aPrevenir: readonly string[] }): Promise<string | null> {
  if (!estLundi(lundi)) throw new Error("Semaine invalide.");
  if (lundi > options.aujourdhui) throw new Error("Cette semaine n'a pas commencé.");
  const projet = await exigerChantier(organizationId, projetId);
  const valeurs = { bilan: propre(textes.bilan, 4000), difficultes: propre(textes.difficultes, 4000), besoins: propre(textes.besoins, 4000), semaineProchaine: propre(textes.semaineProchaine, 4000), redigeParUserId: userId };
  if (options.transmettre && !valeurs.bilan) throw new Error("Rédigez le bilan de la semaine avant de transmettre.");
  await db.insert(rapportsHebdoChantier).values({ id: newId(), organizationId, projetId, semaine: lundi }).onConflictDoNothing();
  const avant = await hebdoDeLaSemaine(organizationId, projetId, lundi);
  if (!avant) throw new Error("Rapport introuvable.");
  if (avant.statut === "vu") throw new Error("Ce rapport a été vu : il ne se modifie plus.");
  if (!options.transmettre && avant.statut === "transmis") throw new Error("Ce rapport est déjà transmis : transmettez-le de nouveau pour le corriger.");
  const chiffres = options.transmettre ? await chiffresHebdo(organizationId, projetId, lundi, options.aujourdhui) : null;
  const numero = await db.transaction(async (tx) => {
    const annee = lundi.slice(0, 4);
    const num = chiffres ? (avant.numero ?? (await prochainNumero(tx, organizationId, { cle: "rapport_hebdo_chantier", prefix: `RHC-${annee}-`, padding: 5, periode: annee }))) : avant.numero;
    const [fait] = await tx
      .update(rapportsHebdoChantier)
      .set({ ...valeurs, ...(chiffres ? { numero: num, statut: "transmis" as const, chiffres, transmisLe: new Date() } : {}), updatedAt: new Date(), version: avant.version + 1 })
      .where(and(eq(rapportsHebdoChantier.id, avant.id), eq(rapportsHebdoChantier.version, avant.version)))
      .returning({ id: rapportsHebdoChantier.id });
    if (!fait) throw new Error("Le rapport a changé entre-temps : rechargez la page.");
    return num;
  });
  if (!chiffres) return null;
  await tracerPour(organizationId, userId, { action: "technicien.hebdo.transmettre", entite: "rapport_hebdo_chantier", entiteId: avant.id, apres: { numero, semaine: lundi } });
  await notifier(
    organizationId,
    options.aPrevenir.filter((u) => u !== userId),
    { categorie: "projet", titre: `🏗️ ${projet.nom} : rapport de la semaine`, corps: `${chiffres.joursTenus} jours tenus, ${chiffres.journeesHomme} journées d'ouvrier, ${chiffres.reservesOuvertes} réserves ouvertes.`, lien: `/projets/${projetId}/hebdo?semaine=${lundi}` },
  );
  return numero;
}

export async function marquerHebdoVuPour(organizationId: string, userId: string, projetId: string, lundi: string, commentaire: string | null): Promise<void> {
  const r = await hebdoDeLaSemaine(organizationId, projetId, lundi);
  if (!r) throw new Error("Rapport introuvable.");
  if (r.statut !== "transmis") throw new Error(r.statut === "vu" ? "Ce rapport est déjà vu." : "Ce rapport n'est pas encore transmis.");
  if (r.redigeParUserId === userId) throw new Error("Vous avez rédigé ce rapport : un autre responsable le vise.");
  const mot = propre(commentaire, 2000);
  const [fait] = await db
    .update(rapportsHebdoChantier)
    .set({ statut: "vu", vuLe: new Date(), vuParUserId: userId, commentaire: mot, updatedAt: new Date(), version: r.version + 1 })
    .where(and(eq(rapportsHebdoChantier.id, r.id), eq(rapportsHebdoChantier.version, r.version)))
    .returning({ id: rapportsHebdoChantier.id });
  if (!fait) throw new Error("Le rapport a changé entre-temps : rechargez la page.");
  await tracerPour(organizationId, userId, { action: "technicien.hebdo.vu", entite: "rapport_hebdo_chantier", entiteId: r.id, apres: { commentaire: mot } });
  if (r.redigeParUserId) await notifier(organizationId, [r.redigeParUserId], { categorie: "projet", titre: `👁️ Rapport ${r.numero} vu`, corps: mot ?? undefined, lien: `/projets/${projetId}/hebdo?semaine=${lundi}` });
}

// ----------------------------------------------------------------- contrôles

export type ControleVu = ControleChantier & { controleur: string | null; reserves: (ReserveChantier & { leveePar: string | null })[] };

export async function controlesDuProjet(organizationId: string, projetId: string): Promise<ControleVu[]> {
  const [controles, reserves] = await Promise.all([
    db
      .select({ c: controlesChantier, controleur: nomDe(controlesChantier.controleParUserId) })
      .from(controlesChantier)
      .where(and(eq(controlesChantier.organizationId, organizationId), eq(controlesChantier.projetId, projetId), isNull(controlesChantier.deletedAt)))
      .orderBy(desc(controlesChantier.jour), desc(controlesChantier.createdAt)),
    db
      .select({ r: reservesChantier, leveePar: nomDe(reservesChantier.leveeParUserId) })
      .from(reservesChantier)
      .where(and(eq(reservesChantier.organizationId, organizationId), eq(reservesChantier.projetId, projetId), isNull(reservesChantier.deletedAt)))
      .orderBy(asc(reservesChantier.createdAt)),
  ]);
  return controles.map(({ c, controleur }) => ({ ...c, controleur, reserves: reserves.filter((r) => r.r.controleId === c.id).map(({ r, leveePar }) => ({ ...r, leveePar })) }));
}

export interface SaisieControle {
  nature: string;
  jour: string;
  ouvrage: string;
  points: PointControle[];
  observations: string | null;
  presents: string | null;
  chargeDe: string | null;
  echeance: string | null;
}

/** Enregistre un contrôle : chaque point non conforme ouvre sa réserve. */
export async function enregistrerControlePour(organizationId: string, userId: string, projetId: string, n: SaisieControle, aujourdhui: string, aPrevenir: readonly string[]): Promise<{ id: string; numero: string; reserves: number }> {
  const projet = await exigerChantier(organizationId, projetId);
  if (!estNature(n.nature)) throw new Error("Choisissez la nature du contrôle.");
  const nature = n.nature;
  if (!estJour(n.jour) || n.jour > aujourdhui) throw new Error("La date du contrôle est aujourd'hui ou un jour passé.");
  const ouvrage = propre(n.ouvrage, 200);
  if (!ouvrage) throw new Error("Dites quel ouvrage ou quelle zone vous contrôlez.");
  const points = n.points.map((p) => ({ ...p, observation: propre(p.observation, 500) }));
  const refus = refusPoints(nature, points);
  if (refus) throw new Error(refus);
  const defauts = nonConformes(points);
  const echeance = propre(n.echeance, 10);
  if (defauts.length && (!echeance || !estJour(echeance) || echeance < n.jour)) throw new Error("Fixez la date à laquelle les réserves doivent être levées.");

  const id = newId();
  const annee = n.jour.slice(0, 4);
  const numero = await db.transaction(async (tx) => {
    const num = await prochainNumero(tx, organizationId, { cle: "controle_chantier", prefix: `CTL-${annee}-`, padding: 5, periode: annee });
    await tx.insert(controlesChantier).values({ id, organizationId, projetId, numero: num, nature, jour: n.jour, ouvrage, points, observations: propre(n.observations, 4000), presents: propre(n.presents, 500), controleParUserId: userId });
    if (defauts.length)
      await tx.insert(reservesChantier).values(defauts.map((p) => ({ id: newId(), organizationId, projetId, controleId: id, point: p.libelle, description: p.observation as string, chargeDe: propre(n.chargeDe, 160), echeance })));
    return num;
  });
  await tracerPour(organizationId, userId, { action: "technicien.controle.enregistrer", entite: "controle_chantier", entiteId: id, apres: { numero, nature, reserves: defauts.length } });
  if (defauts.length) {
    await notifier(
      organizationId,
      aPrevenir.filter((u) => u !== userId),
      { categorie: "projet", titre: `⚠️ ${projet.nom} : ${defauts.length} réserve${defauts.length > 1 ? "s" : ""} à lever`, corps: `${LIBELLE_NATURE[nature]}, ${ouvrage} : ${defauts.map((p) => p.libelle).join(", ")}`.slice(0, 300), lien: `/projets/${projetId}/controles` },
    );
  }
  return { id, numero, reserves: defauts.length };
}

export async function leverReservePour(organizationId: string, userId: string, projetId: string, reserveId: string, note: string, aujourdhui: string): Promise<void> {
  const texte = propre(note, 1000);
  if (!texte) throw new Error("Dites ce qui a été corrigé et vérifié.");
  const [fait] = await db
    .update(reservesChantier)
    .set({ leveeLe: aujourdhui, leveeParUserId: userId, leveeNote: texte, updatedAt: new Date() })
    .where(and(eq(reservesChantier.organizationId, organizationId), eq(reservesChantier.projetId, projetId), eq(reservesChantier.id, reserveId), isNull(reservesChantier.leveeLe), isNull(reservesChantier.deletedAt)))
    .returning({ id: reservesChantier.id });
  if (!fait) throw new Error("Cette réserve est déjà levée.");
  await tracerPour(organizationId, userId, { action: "technicien.reserve.lever", entite: "reserve_chantier", entiteId: reserveId, apres: { note: texte } });
}

// ------------------------------------------------------------ vue d'ensemble

export interface ChantierTechnicien {
  id: string;
  code: string;
  nom: string;
  plan: PlanTravail | null;
  hebdo: RapportHebdo["statut"] | null;
  reservesOuvertes: number;
  reservesEnRetard: number;
}

/** Les chantiers ouverts et ce que le technicien y doit : préparation, rapport de la semaine, réserves. */
export async function chantiersDuTechnicien(organizationId: string, aujourdhui: string): Promise<ChantierTechnicien[]> {
  const chantiers = await db
    .select({ id: projets.id, code: projets.code, nom: projets.nom })
    .from(projets)
    .where(and(eq(projets.organizationId, organizationId), inArray(projets.statut, ["preparation", "en_cours", "suspendu"]), isNull(projets.deletedAt)))
    .orderBy(asc(projets.code));
  if (chantiers.length === 0) return [];
  const ids = chantiers.map((c) => c.id);
  const [plans, rapports, reserves] = await Promise.all([
    db.select().from(plansTravail).where(and(inArray(plansTravail.projetId, ids), isNull(plansTravail.deletedAt))),
    db
      .select({ projetId: rapportsHebdoChantier.projetId, statut: rapportsHebdoChantier.statut })
      .from(rapportsHebdoChantier)
      .where(and(inArray(rapportsHebdoChantier.projetId, ids), eq(rapportsHebdoChantier.semaine, lundiDe(aujourdhui)), isNull(rapportsHebdoChantier.deletedAt))),
    db
      .select({
        projetId: reservesChantier.projetId,
        ouvertes: sql<number>`count(*)`.mapWith(Number),
        retard: sql<number>`count(*) filter (where ${reservesChantier.echeance} < ${aujourdhui})`.mapWith(Number),
      })
      .from(reservesChantier)
      .where(and(inArray(reservesChantier.projetId, ids), isNull(reservesChantier.leveeLe), isNull(reservesChantier.deletedAt)))
      .groupBy(reservesChantier.projetId),
  ]);
  return chantiers.map((c) => {
    const r = reserves.find((x) => x.projetId === c.id);
    return { ...c, plan: plans.find((p) => p.projetId === c.id) ?? null, hebdo: rapports.find((x) => x.projetId === c.id)?.statut ?? null, reservesOuvertes: r?.ouvertes ?? 0, reservesEnRetard: r?.retard ?? 0 };
  });
}

import "server-only";

import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs, organizations } from "@/db/schema";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";
import { jourLocal } from "@/modules/presences/calcul";
import { feriesEntre } from "@/modules/presences/creation";

import { dqeDe } from "./dqe";
import { LOTS } from "./dqe-regles";
import type { PlanningImporte } from "./planificateur-mspdi";
import {
  CHARGE_MAX,
  Calendrier,
  DECALAGE_MAX,
  JOURS_OUVRES_DEFAUT,
  LIGNES_MAX,
  PROFONDEUR_MAX,
  brancheDe,
  calculerPlanning,
  completerAvancement,
  estJour,
  estTypeLien,
  faitUneBoucle,
  lireJoursOuvres,
  refusLigne,
  type Affectation,
  type LienPlanning,
  type LignePlanning,
  type PlanningCalcule,
  type SaisieAvancement,
  type SaisieLigne,
  type TypeLien,
} from "./planificateur-regles";
import { affectationsPlanning, liensPlanning, lignesPlanning, planificateurs, relevesPlanning } from "./planificateur-schema";
import { projets } from "./schema";
import { equipeDuProjet, type MembreVue } from "./terrain";

type Lecteur = Transaction | typeof db;

export interface LigneVue extends LignePlanning {
  notes: string | null;
}

export interface PlanningProjet {
  debut: string;
  joursOuvres: number[];
  feries: Map<string, string>;
  referenceLe: Date | null;
  calendrier: Calendrier;
  calcul: PlanningCalcule<LigneVue>;
  liens: LienPlanning[];
  affectations: Affectation[];
  releves: { jour: string; avancementBp: number }[];
  aujourdhui: string;
}

export async function aujourdhuiDe(organizationId: string): Promise<string> {
  const [o] = await db.select({ fuseau: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId));
  return jourLocal(new Date(), o?.fuseau);
}

const duProjet = (organizationId: string, projetId: string) =>
  and(eq(lignesPlanning.organizationId, organizationId), eq(lignesPlanning.projetId, projetId), isNull(lignesPlanning.deletedAt));

async function lireLignes(l: Lecteur, organizationId: string, projetId: string): Promise<LigneVue[]> {
  const lignes = await l.select().from(lignesPlanning).where(duProjet(organizationId, projetId)).orderBy(asc(lignesPlanning.rang));
  return lignes.map((x) => ({
    id: x.id,
    parentId: x.parentId,
    rang: x.rang,
    titre: x.titre,
    jalon: x.jalon,
    duree: x.duree,
    pasAvant: x.pasAvant,
    avancement: x.avancement,
    debutReel: x.debutReel,
    finReelle: x.finReelle,
    cout: x.cout,
    refDebut: x.refDebut,
    refFin: x.refFin,
    notes: x.notes,
  }));
}

async function lireLiens(l: Lecteur, organizationId: string, projetId: string): Promise<LienPlanning[]> {
  const liens = await l
    .select()
    .from(liensPlanning)
    .where(and(eq(liensPlanning.organizationId, organizationId), eq(liensPlanning.projetId, projetId)));
  return liens.map((x) => ({ predecesseurId: x.predecesseurId, successeurId: x.successeurId, type: x.type as TypeLien, decalage: x.decalage }));
}

/** Tous les fériés de l'entreprise (registre des présences) : un projet peut s'étendre sur des années. */
const feriesDe = (organizationId: string) => feriesEntre(organizationId, "1990-01-01", "2199-12-31");

/** Le planning calculé d'un projet, ou null s'il n'en a pas encore. */
export async function planningDe(organizationId: string, projetId: string, aujourdhui: string): Promise<PlanningProjet | null> {
  const [p] = await db
    .select()
    .from(planificateurs)
    .where(and(eq(planificateurs.organizationId, organizationId), eq(planificateurs.projetId, projetId)));
  if (!p) return null;
  const joursOuvres = lireJoursOuvres(p.joursOuvres) ?? JOURS_OUVRES_DEFAUT;
  const [feries, lignes, liens, lesAffectations, equipe, releves] = await Promise.all([
    feriesDe(organizationId),
    lireLignes(db, organizationId, projetId),
    lireLiens(db, organizationId, projetId),
    db
      .select()
      .from(affectationsPlanning)
      .where(and(eq(affectationsPlanning.organizationId, organizationId), eq(affectationsPlanning.projetId, projetId)))
      .orderBy(asc(affectationsPlanning.createdAt), asc(affectationsPlanning.id)),
    equipeDuProjet(organizationId, projetId, true),
    db
      .select({ jour: relevesPlanning.jour, avancementBp: relevesPlanning.avancementBp })
      .from(relevesPlanning)
      .where(and(eq(relevesPlanning.organizationId, organizationId), eq(relevesPlanning.projetId, projetId)))
      .orderBy(asc(relevesPlanning.jour)),
  ]);
  const noms = new Map(equipe.map((m) => [m.id, m.nom]));
  const calendrier = new Calendrier(p.debut, joursOuvres, new Set(feries.keys()));
  const vivantes = new Set(lignes.map((l) => l.id));
  return {
    debut: p.debut,
    joursOuvres,
    feries,
    referenceLe: p.referenceLe,
    calendrier,
    calcul: calculerPlanning(lignes, liens, calendrier, aujourdhui),
    liens,
    affectations: lesAffectations
      .filter((a) => vivantes.has(a.ligneId))
      .map((a) => ({ ligneId: a.ligneId, membreId: a.membreId, nom: a.membreId ? (noms.get(a.membreId) ?? "—") : a.nom!, charge: a.charge })),
    releves,
    aujourdhui,
  };
}

// ----------------------------------------------------------------- écriture

interface Contexte {
  tx: Transaction;
  organizationId: string;
  userId: string;
  projetId: string;
  aujourdhui: string;
  debut: string;
  joursOuvres: number[];
  /** Lus AVANT la transaction : ces lectures passent par une autre connexion. */
  feries: ReadonlySet<string>;
  equipe: MembreVue[];
}

/**
 * Ouvre le planning du projet en écriture : il naît au premier geste, et sa
 * ligne reste verrouillée le temps de la transaction. Deux personnes qui
 * relient des tâches en même temps ne peuvent donc pas fermer une boucle.
 */
async function modifier<R>(organizationId: string, userId: string, projetId: string, travail: (c: Contexte) => Promise<R>): Promise<R> {
  const [aujourdhui, feries, equipe] = await Promise.all([aujourdhuiDe(organizationId), feriesDe(organizationId), equipeDuProjet(organizationId, projetId, true)]);
  return db.transaction(async (tx) => {
    const [projet] = await tx
      .select({ code: projets.code, statut: projets.statut, debut: projets.debut })
      .from(projets)
      .where(and(eq(projets.id, projetId), eq(projets.organizationId, organizationId), isNull(projets.deletedAt)));
    if (!projet) throw new Error("Projet introuvable.");
    if (projet.statut === "annule") throw new Error(`Le projet ${projet.code} est annulé : son planning ne change plus.`);
    await tx.insert(planificateurs).values({ id: newId(), organizationId, projetId, debut: projet.debut ?? aujourdhui }).onConflictDoNothing({ target: planificateurs.projetId });
    const [p] = await tx.select().from(planificateurs).where(eq(planificateurs.projetId, projetId)).for("update");
    const c: Contexte = { tx, organizationId, userId, projetId, aujourdhui, debut: p.debut, joursOuvres: lireJoursOuvres(p.joursOuvres) ?? JOURS_OUVRES_DEFAUT, feries: new Set(feries.keys()), equipe };
    const r = await travail(c);
    await releverAvancement(c);
    return r;
  });
}

async function calculer(c: Contexte) {
  const [lignes, liens] = [await lireLignes(c.tx, c.organizationId, c.projetId), await lireLiens(c.tx, c.organizationId, c.projetId)];
  return calculerPlanning(lignes, liens, new Calendrier(c.debut, c.joursOuvres, c.feries), c.aujourdhui);
}

/** Note l'avancement global du jour, dès que le projet a commencé d'avancer. */
async function releverAvancement(c: Contexte): Promise<void> {
  const { avancement } = await calculer(c);
  const valeurs = { avancementBp: avancement * 100, updatedAt: new Date() };
  if (avancement === 0) {
    // Rien d'avancé : on ne note ce zéro que s'il corrige un relevé précédent.
    const [precedent] = await c.tx.select({ id: relevesPlanning.id }).from(relevesPlanning).where(eq(relevesPlanning.projetId, c.projetId)).limit(1);
    if (!precedent) return;
  }
  await c.tx
    .insert(relevesPlanning)
    .values({ id: newId(), organizationId: c.organizationId, projetId: c.projetId, jour: c.aujourdhui, avancementBp: avancement * 100 })
    .onConflictDoUpdate({ target: [relevesPlanning.projetId, relevesPlanning.jour], set: valeurs });
}

async function journaliser(c: Contexte, action: string, entityId: string, apres: Record<string, unknown>): Promise<void> {
  await c.tx.insert(auditLogs).values({ id: newId(), organizationId: c.organizationId, userId: c.userId, action, entityType: "planning_projet", entityId, after: { projetId: c.projetId, ...apres } });
}

export interface SaisieComplete extends SaisieLigne {
  /** Phase où ranger une NOUVELLE ligne ; ignorée d'une correction. */
  parentId: string | null;
  predecesseurs: { id: string; type: string; decalage: number }[];
  affectations: { membreId: string | null; nom: string; charge: number }[];
}

/** Une tâche reliée ou confiée à quelqu'un ne peut pas devenir une phase sans qu'on le décide. */
async function verifierPhase(c: Contexte, lignes: LigneVue[], parentId: string): Promise<void> {
  const parent = lignes.find((l) => l.id === parentId);
  if (!parent) throw new Error("La phase choisie n'existe plus.");
  if (parent.jalon) throw new Error(`« ${parent.titre} » est un jalon : il ne contient pas de tâches.`);
  if (lignes.some((l) => l.parentId === parentId)) return;
  const liens = await lireLiens(c.tx, c.organizationId, c.projetId);
  const [affectee] = await c.tx.select({ id: affectationsPlanning.id }).from(affectationsPlanning).where(eq(affectationsPlanning.ligneId, parentId)).limit(1);
  if (affectee || parent.avancement > 0 || liens.some((l) => l.predecesseurId === parentId || l.successeurId === parentId))
    throw new Error(`« ${parent.titre} » a déjà des dépendances, des responsables ou un avancement : retirez-les avant d'en faire une phase.`);
}

const profondeur = (id: string | null, lignes: LigneVue[]): number => {
  let n = 0;
  for (let p = id; p !== null; p = lignes.find((l) => l.id === p)?.parentId ?? null) n++;
  return n;
};

/** Niveaux occupés par la ligne et ce qu'elle contient : 1 pour une tâche seule. */
const hauteur = (id: string, lignes: LigneVue[]): number => 1 + Math.max(0, ...lignes.filter((l) => l.parentId === id).map((l) => hauteur(l.id, lignes)));

/** Crée une ligne (id nul) ou la corrige, avec ses prédécesseurs et ses responsables. */
export async function enregistrerLignePour(organizationId: string, userId: string, projetId: string, id: string | null, s: SaisieComplete): Promise<{ id: string }> {
  const refus = refusLigne(s);
  if (refus) throw new Error(refus);
  return modifier(organizationId, userId, projetId, async (c) => {
    const lignes = await lireLignes(c.tx, organizationId, projetId);
    const actuelle = id ? lignes.find((l) => l.id === id) : null;
    if (id && !actuelle) throw new Error("Cette ligne n'existe plus.");
    const phase = id !== null && lignes.some((l) => l.parentId === id);
    if (phase && s.jalon) throw new Error("Une phase qui contient des tâches ne peut pas être un jalon.");
    if (!id && lignes.length >= LIGNES_MAX) throw new Error(`Un planning compte ${LIGNES_MAX} lignes au plus.`);
    const valeurs = {
      titre: s.titre.trim(),
      jalon: s.jalon,
      duree: s.jalon ? 1 : s.duree,
      pasAvant: s.pasAvant,
      cout: s.jalon ? null : s.cout,
      notes: s.notes.trim() || null,
    };
    const ligneId = id ?? newId();
    if (id) {
      // Une phase ne garde que son nom et ses notes : le reste vient de ses tâches.
      const set = phase ? { titre: valeurs.titre, notes: valeurs.notes } : valeurs;
      // Une tâche entamée devenue jalon n'a plus d'avancement partiel.
      const partiel = !phase && s.jalon && actuelle!.avancement < 100 ? { avancement: 0, debutReel: null, finReelle: null } : {};
      await c.tx
        .update(lignesPlanning)
        .set({ ...set, ...partiel, updatedAt: new Date(), version: sql`${lignesPlanning.version} + 1` })
        .where(eq(lignesPlanning.id, id));
    } else {
      if (s.parentId) {
        await verifierPhase(c, lignes, s.parentId);
        if (profondeur(s.parentId, lignes) >= PROFONDEUR_MAX) throw new Error(`Un planning a ${PROFONDEUR_MAX} niveaux au plus.`);
      }
      const rang = Math.max(0, ...lignes.filter((l) => l.parentId === s.parentId).map((l) => l.rang)) + 1;
      await c.tx.insert(lignesPlanning).values({ id: ligneId, organizationId, projetId, parentId: s.parentId, rang, ...valeurs, creeParUserId: userId });
    }
    if (!phase) {
      await poserLiens(c, lignes, ligneId, s.predecesseurs);
      await poserAffectations(c, ligneId, s.affectations);
    }
    await journaliser(c, id ? "planning_projet.modifier" : "planning_projet.ajouter", ligneId, { ...valeurs, predecesseurs: phase ? undefined : s.predecesseurs.length });
    return { id: ligneId };
  });
}

async function poserLiens(c: Contexte, lignes: LigneVue[], ligneId: string, predecesseurs: SaisieComplete["predecesseurs"]): Promise<void> {
  const phases = new Set(lignes.map((l) => l.parentId));
  const vus = new Set<string>();
  const nouveaux: LienPlanning[] = predecesseurs.map((p) => {
    const cible = lignes.find((l) => l.id === p.id);
    if (!cible) throw new Error("Un prédécesseur choisi n'existe plus.");
    if (p.id === ligneId) throw new Error("Une tâche ne peut pas s'attendre elle-même.");
    if (phases.has(p.id)) throw new Error(`« ${cible.titre} » est une phase : reliez une de ses tâches.`);
    if (vus.has(p.id)) throw new Error(`« ${cible.titre} » est choisi deux fois comme prédécesseur.`);
    if (!estTypeLien(p.type)) throw new Error("Type de dépendance inconnu.");
    if (!Number.isInteger(p.decalage) || Math.abs(p.decalage) > DECALAGE_MAX) throw new Error(`Décalage : un nombre entier de jours, ${DECALAGE_MAX} au plus.`);
    vus.add(p.id);
    return { predecesseurId: p.id, successeurId: ligneId, type: p.type, decalage: p.decalage };
  });
  const autres = (await lireLiens(c.tx, c.organizationId, c.projetId)).filter((l) => l.successeurId !== ligneId);
  if (faitUneBoucle([...autres, ...nouveaux])) throw new Error("Ces dépendances tournent en rond : une tâche finirait par s'attendre elle-même.");
  await c.tx.delete(liensPlanning).where(eq(liensPlanning.successeurId, ligneId));
  if (nouveaux.length) await c.tx.insert(liensPlanning).values(nouveaux.map((l) => ({ id: newId(), organizationId: c.organizationId, projetId: c.projetId, ...l })));
}

async function poserAffectations(c: Contexte, ligneId: string, affectations: SaisieComplete["affectations"]): Promise<void> {
  const equipe = new Set(c.equipe.map((m) => m.id));
  const vues = new Set<string>();
  const valeurs = affectations.map((a) => {
    const nom = a.nom.trim().replace(/\s+/g, " ");
    if (a.membreId ? !equipe.has(a.membreId) : nom.length < 2 || nom.length > 120) throw new Error("Choisissez un membre de l'équipe du projet, ou écrivez un nom de 2 à 120 caractères.");
    if (!Number.isInteger(a.charge) || a.charge < 1 || a.charge > CHARGE_MAX) throw new Error(`Charge : un pourcentage entier, de 1 à ${CHARGE_MAX}.`);
    const cle = a.membreId ?? nom.toLowerCase();
    if (vues.has(cle)) throw new Error("La même personne est choisie deux fois sur cette tâche.");
    vues.add(cle);
    return { id: newId(), organizationId: c.organizationId, projetId: c.projetId, ligneId, membreId: a.membreId, nom: a.membreId ? null : nom, charge: a.charge };
  });
  await c.tx.delete(affectationsPlanning).where(eq(affectationsPlanning.ligneId, ligneId));
  if (valeurs.length) await c.tx.insert(affectationsPlanning).values(valeurs);
}

/** Relève l'avancement d'une tâche, avec ses dates réelles. */
export async function avancerLignePour(organizationId: string, userId: string, projetId: string, id: string, saisie: SaisieAvancement): Promise<void> {
  await modifier(organizationId, userId, projetId, async (c) => {
    const l = (await calculer(c)).lignes.find((x) => x.ligne.id === id);
    if (!l) throw new Error("Cette ligne n'existe plus.");
    if (l.phase) throw new Error("L'avancement d'une phase se calcule de ses tâches.");
    if (l.ligne.jalon && saisie.avancement !== 0 && saisie.avancement !== 100) throw new Error("Un jalon est atteint (100 %) ou ne l'est pas (0 %).");
    const complet = completerAvancement(saisie, l.debut, c.aujourdhui);
    if (l.ligne.jalon) complet.debutReel = complet.finReelle;
    await c.tx
      .update(lignesPlanning)
      .set({ ...complet, updatedAt: new Date(), version: sql`${lignesPlanning.version} + 1` })
      .where(eq(lignesPlanning.id, id));
    await journaliser(c, "planning_projet.avancer", id, { titre: l.ligne.titre, avant: l.ligne.avancement, ...complet });
  });
}

export const SENS_DEPLACEMENT = ["haut", "bas", "droite", "gauche"] as const;
export type SensDeplacement = (typeof SENS_DEPLACEMENT)[number];

/** Monte ou descend une ligne parmi ses sœurs, ou change son niveau (droite : dans la ligne du dessus ; gauche : hors de sa phase). */
export async function deplacerLignePour(organizationId: string, userId: string, projetId: string, id: string, sens: SensDeplacement): Promise<void> {
  await modifier(organizationId, userId, projetId, async (c) => {
    const lignes = await lireLignes(c.tx, organizationId, projetId);
    const ligne = lignes.find((l) => l.id === id);
    if (!ligne) throw new Error("Cette ligne n'existe plus.");
    const soeursDe = (parentId: string | null) => lignes.filter((l) => l.parentId === parentId).sort((a, b) => a.rang - b.rang || (a.id < b.id ? -1 : 1));
    const soeurs = soeursDe(ligne.parentId);
    const place = soeurs.indexOf(ligne);
    let parentId = ligne.parentId;
    let ordre: LigneVue[];
    if (sens === "haut" || sens === "bas") {
      const cible = sens === "haut" ? place - 1 : place + 1;
      if (cible < 0 || cible >= soeurs.length) throw new Error(sens === "haut" ? "Cette ligne est déjà la première." : "Cette ligne est déjà la dernière.");
      ordre = soeurs.filter((l) => l !== ligne);
      ordre.splice(cible, 0, ligne);
    } else if (sens === "droite") {
      if (place === 0) throw new Error("Il faut une ligne au-dessus, au même niveau, pour y ranger celle-ci.");
      parentId = soeurs[place - 1].id;
      await verifierPhase(c, lignes, parentId);
      if (profondeur(parentId, lignes) + hauteur(id, lignes) > PROFONDEUR_MAX) throw new Error(`Un planning a ${PROFONDEUR_MAX} niveaux au plus.`);
      ordre = [...soeursDe(parentId), ligne];
    } else {
      const parent = lignes.find((l) => l.id === ligne.parentId);
      if (!parent) throw new Error("Cette ligne est déjà au premier niveau.");
      parentId = parent.parentId;
      ordre = soeursDe(parentId);
      ordre.splice(ordre.indexOf(parent) + 1, 0, ligne);
    }
    for (const [i, l] of ordre.entries()) {
      if (l.rang === i + 1 && l !== ligne) continue;
      await c.tx
        .update(lignesPlanning)
        .set({ rang: i + 1, ...(l === ligne ? { parentId } : {}), updatedAt: new Date(), version: sql`${lignesPlanning.version} + 1` })
        .where(eq(lignesPlanning.id, l.id));
    }
    await journaliser(c, "planning_projet.deplacer", id, { titre: ligne.titre, sens });
  });
}

/** Retire une ligne, et avec elle tout ce qu'elle contient. */
export async function supprimerLignePour(organizationId: string, userId: string, projetId: string, id: string): Promise<{ retirees: number }> {
  return modifier(organizationId, userId, projetId, async (c) => {
    const lignes = await lireLignes(c.tx, organizationId, projetId);
    const ligne = lignes.find((l) => l.id === id);
    if (!ligne) throw new Error("Cette ligne n'existe plus.");
    const branche = [...brancheDe(id, lignes)];
    await retirer(c, branche);
    await journaliser(c, "planning_projet.supprimer", id, { titre: ligne.titre, lignes: branche.length });
    return { retirees: branche.length };
  });
}

async function retirer(c: Contexte, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await c.tx.delete(liensPlanning).where(and(eq(liensPlanning.projetId, c.projetId), sql`(${inArray(liensPlanning.predecesseurId, ids)} OR ${inArray(liensPlanning.successeurId, ids)})`));
  await c.tx.delete(affectationsPlanning).where(inArray(affectationsPlanning.ligneId, ids));
  await c.tx.update(lignesPlanning).set({ deletedAt: new Date(), updatedAt: new Date() }).where(inArray(lignesPlanning.id, ids));
}

/** Date de départ et jours travaillés du projet. */
export async function reglerPlanningPour(organizationId: string, userId: string, projetId: string, debut: string, joursOuvres: number[]): Promise<void> {
  if (!estJour(debut)) throw new Error("Début du projet : une date valide.");
  const texte = [...joursOuvres].sort((a, b) => a - b).join(",");
  if (!lireJoursOuvres(texte)) throw new Error("Cochez au moins un jour travaillé.");
  await modifier(organizationId, userId, projetId, async (c) => {
    await c.tx.update(planificateurs).set({ debut, joursOuvres: texte, updatedAt: new Date(), version: sql`${planificateurs.version} + 1` }).where(eq(planificateurs.projetId, projetId));
    c.debut = debut;
    c.joursOuvres = lireJoursOuvres(texte)!;
    await journaliser(c, "planning_projet.regler", projetId, { debut, joursOuvres: texte });
  });
}

/** Fige les dates calculées d'aujourd'hui : c'est à elles que la suite se comparera. */
export async function figerReferencePour(organizationId: string, userId: string, projetId: string): Promise<{ lignes: number }> {
  return modifier(organizationId, userId, projetId, async (c) => {
    const { lignes } = await calculer(c);
    if (lignes.length === 0) throw new Error("Le planning est vide : rien à figer.");
    for (const l of lignes) await c.tx.update(lignesPlanning).set({ refDebut: l.debut, refFin: l.fin }).where(eq(lignesPlanning.id, l.ligne.id));
    await c.tx.update(planificateurs).set({ referenceLe: new Date(), referenceParUserId: userId, updatedAt: new Date() }).where(eq(planificateurs.projetId, projetId));
    await journaliser(c, "planning_projet.reference", projetId, { lignes: lignes.length, fin: lignes.reduce((m, l) => (l.fin > m ? l.fin : m), lignes[0].fin) });
    return { lignes: lignes.length };
  });
}

/** Vrai quand le planning a déjà des lignes : les remplacer demande une confirmation. */
async function exigerVide(c: Contexte, remplacer: boolean): Promise<void> {
  const lignes = await lireLignes(c.tx, c.organizationId, c.projetId);
  if (lignes.length === 0) return;
  if (!remplacer) throw new Error(`Le planning a déjà ${lignes.length} ligne${lignes.length > 1 ? "s" : ""} : cochez « Remplacer le planning actuel » pour continuer.`);
  await retirer(
    c,
    lignes.map((l) => l.id),
  );
  await c.tx.update(planificateurs).set({ referenceLe: null, referenceParUserId: null }).where(eq(planificateurs.projetId, c.projetId));
}

/**
 * Bâtit un planning de départ depuis le DQE : une phase par lot, une tâche
 * par poste avec son montant HT, les lots l'un après l'autre. Durée d'une
 * semaine par tâche : le DQE ne dit pas les durées, on les ajuste ensuite.
 */
export async function genererDepuisDqePour(organizationId: string, userId: string, projetId: string, remplacer: boolean): Promise<{ taches: number }> {
  const dqe = await dqeDe(organizationId, projetId);
  if (dqe.postes.length === 0) throw new Error("Le DQE de ce projet est vide.");
  return modifier(organizationId, userId, projetId, async (c) => {
    await exigerVide(c, remplacer);
    const lots = dqe.lots.filter((l) => l.postes.length > 0);
    const lignes: (typeof lignesPlanning.$inferInsert)[] = [];
    const liens: (typeof liensPlanning.$inferInsert)[] = [];
    let precedente: string | null = null;
    lots.forEach((lot, i) => {
      const phaseId = newId();
      lignes.push({ id: phaseId, organizationId, projetId, parentId: null, rang: i + 1, titre: LOTS[lot.lot], creeParUserId: userId });
      lot.postes.forEach((p, n) => {
        const id = newId();
        lignes.push({ id, organizationId, projetId, parentId: phaseId, rang: n + 1, titre: p.designation.slice(0, 200), duree: c.joursOuvres.length, cout: p.montant, posteId: p.id, creeParUserId: userId });
        if (precedente) liens.push({ id: newId(), organizationId, projetId, predecesseurId: precedente, successeurId: id });
        precedente = id;
      });
    });
    if (lignes.length > LIGNES_MAX) throw new Error(`Un planning compte ${LIGNES_MAX} lignes au plus.`);
    await c.tx.insert(lignesPlanning).values(lignes);
    if (liens.length) await c.tx.insert(liensPlanning).values(liens);
    await journaliser(c, "planning_projet.generer", projetId, { taches: dqe.postes.length, remplacer });
    return { taches: dqe.postes.length };
  });
}

/** Verse un planning lu d'un fichier MS Project. Tout ou rien. */
export async function importerPlanningPour(organizationId: string, userId: string, projetId: string, importe: PlanningImporte, remplacer: boolean): Promise<{ lignes: number }> {
  return modifier(organizationId, userId, projetId, async (c) => {
    await exigerVide(c, remplacer);
    c.debut = importe.debut;
    if (importe.joursOuvres) c.joursOuvres = importe.joursOuvres;
    const reference = importe.lignes.some((l) => l.refFin !== null);
    await c.tx
      .update(planificateurs)
      .set({ debut: c.debut, joursOuvres: c.joursOuvres.join(","), referenceLe: reference ? new Date() : null, referenceParUserId: reference ? userId : null, updatedAt: new Date(), version: sql`${planificateurs.version} + 1` })
      .where(eq(planificateurs.projetId, projetId));
    const ids = new Map(importe.lignes.map((l) => [l.uid, newId()]));
    // Une ressource du même nom qu'un membre de l'équipe EST ce membre.
    const equipe = new Map(c.equipe.filter((m) => m.actif).map((m) => [m.nom.trim().toLowerCase(), m.id]));
    const base = { organizationId, projetId };
    const lignes = importe.lignes.map((l, i) => ({
      ...base,
      id: ids.get(l.uid)!,
      parentId: l.parentUid === null ? null : ids.get(l.parentUid)!,
      rang: i + 1,
      titre: l.titre,
      jalon: l.jalon,
      duree: l.duree,
      pasAvant: l.pasAvant,
      avancement: l.avancement,
      debutReel: l.debutReel,
      finReelle: l.finReelle,
      cout: l.cout,
      refDebut: l.refDebut,
      refFin: l.refFin,
      notes: l.notes || null,
      creeParUserId: userId,
    }));
    const liens = importe.liens.map((l) => ({ ...base, id: newId(), predecesseurId: ids.get(l.predecesseurId)!, successeurId: ids.get(l.successeurId)!, type: l.type, decalage: l.decalage }));
    const affectations = importe.affectations.map((a) => {
      const membreId = equipe.get(a.nom.trim().toLowerCase()) ?? null;
      return { ...base, id: newId(), ligneId: ids.get(a.uid)!, membreId, nom: membreId ? null : a.nom, charge: a.charge };
    });
    // Par paquets : PostgreSQL borne le nombre de paramètres d'une requête.
    const PAQUET = 500;
    for (let i = 0; i < lignes.length; i += PAQUET) await c.tx.insert(lignesPlanning).values(lignes.slice(i, i + PAQUET));
    for (let i = 0; i < liens.length; i += PAQUET) await c.tx.insert(liensPlanning).values(liens.slice(i, i + PAQUET));
    for (let i = 0; i < affectations.length; i += PAQUET) await c.tx.insert(affectationsPlanning).values(affectations.slice(i, i + PAQUET));
    await journaliser(c, "planning_projet.importer", projetId, { lignes: lignes.length, liens: liens.length, remplacer });
    return { lignes: lignes.length };
  });
}

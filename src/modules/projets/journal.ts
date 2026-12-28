import "server-only";

import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { newId } from "@/lib/ids";
import { cheminDe, deposer, supprimer } from "@/lib/stockage";
import { notifier } from "@/modules/communication/notifications";
import { enregistrerBonPaiementDans, enregistrerPointageDans } from "@/modules/personnes/creation";
import { bonsPaiement, pointages, workers } from "@/modules/personnes/schema";
import { instantLocal, jourLocal } from "@/modules/presences/calcul";

import { avecCumuls, effectifFiche, executeParOuvrage, ficheDeDepart, type FicheJournal } from "./journal-fiche";
import {
  FICHES,
  bilanChantier,
  estFraction,
  estMeteo,
  journalModifiable,
  refusDecisionJournal,
  type BilanIntervenant,
  type LigneMateriel,
  type ModeleFiche,
  type MouvementIntervenant,
  type StatutJournal,
} from "./journal-regles";
import { journauxChantier, photosJournalChantier, presencesChantier } from "./journal-schema";
import { projets } from "./schema";
import { projetDuTerrain } from "./terrain";

const propre = (v: string | null | undefined, max: number): string | null => {
  const t = (v ?? "").trim();
  return t ? t.slice(0, max) : null;
};

/** On ne tient plus le journal ni le pointage d'un chantier terminé ou annulé. */
export const chantierOuvert = (statut: string): boolean => statut !== "termine" && statut !== "annule";

export const aujourdhuiLocal = (): string => jourLocal(new Date());

// =================================================================== journal

export interface ResumeJournal {
  id: string;
  jour: string;
  statut: StatutJournal;
  meteo: string | null;
  arretIntemperies: boolean;
  effectif: number;
  avancement: number | null;
  incidents: boolean;
  redacteur: string | null;
}

/** Les pages du journal d'un chantier, la plus récente d'abord. */
export async function journauxDuProjet(organizationId: string, projetId: string, limite = 60, modele: ModeleFiche = "journal"): Promise<ResumeJournal[]> {
  const lignes = await db
    .select({ j: journauxChantier, redacteur: users.fullName })
    .from(journauxChantier)
    .leftJoin(users, eq(users.id, journauxChantier.redigeParUserId))
    .where(and(eq(journauxChantier.organizationId, organizationId), eq(journauxChantier.projetId, projetId), eq(journauxChantier.modele, modele), isNull(journauxChantier.deletedAt)))
    .orderBy(desc(journauxChantier.jour))
    .limit(limite);
  return lignes.map(({ j, redacteur }) => ({
    id: j.id,
    jour: j.jour,
    statut: j.statut as StatutJournal,
    meteo: j.meteo,
    arretIntemperies: j.arretIntemperies,
    // Le tableau du personnel, quand il est tenu, remplace les trois totaux.
    effectif: j.fiche?.personnel.length ? effectifFiche(j.fiche.personnel).total : j.effectifOuvriers + j.effectifEncadrement + j.effectifSousTraitants,
    avancement: j.avancement,
    incidents: Boolean(j.incidents),
    redacteur,
  }));
}

export interface PageJournal {
  id: string;
  jour: string;
  statut: StatutJournal;
  meteo: string | null;
  arretIntemperies: boolean;
  effectifOuvriers: number;
  effectifEncadrement: number;
  effectifSousTraitants: number;
  travauxRealises: string | null;
  avancement: number | null;
  epiConformes: boolean | null;
  securite: string | null;
  materiels: LigneMateriel[];
  incidents: string | null;
  decisions: string | null;
  observations: string | null;
  /** Fiche journalière, cumuls des travaux posés. */
  fiche: FicheJournal | null;
  redigeParUserId: string | null;
  redacteur: string | null;
  soumisLe: Date | null;
  valideur: string | null;
  valideLe: Date | null;
  commentaire: string | null;
  photos: { id: string; nomFichier: string; typeMime: string; legende: string | null; depose: Date }[];
}

/** Quantités exécutées par ouvrage sur les fiches de suivi d'avant ce jour. */
export async function executeAvant(organizationId: string, projetId: string, jour: string): Promise<Map<string, number>> {
  const lignes = await db
    .select({ fiche: journauxChantier.fiche })
    .from(journauxChantier)
    .where(and(eq(journauxChantier.organizationId, organizationId), eq(journauxChantier.projetId, projetId), eq(journauxChantier.modele, "suivi"), lt(journauxChantier.jour, jour), isNotNull(journauxChantier.fiche), isNull(journauxChantier.deletedAt)));
  return executeParOuvrage(lignes.flatMap((l) => l.fiche?.travaux ?? []));
}

/** La fiche proposée pour un jour sans fiche : reprise de la dernière tenue avant lui. */
export async function fichePreparee(organizationId: string, projetId: string, jour: string, executantParDefaut: string | null, modele: ModeleFiche): Promise<FicheJournal> {
  const [derniere] = await db
    .select({ fiche: journauxChantier.fiche })
    .from(journauxChantier)
    .where(and(eq(journauxChantier.organizationId, organizationId), eq(journauxChantier.projetId, projetId), eq(journauxChantier.modele, modele), lt(journauxChantier.jour, jour), isNotNull(journauxChantier.fiche), isNull(journauxChantier.deletedAt)))
    .orderBy(desc(journauxChantier.jour))
    .limit(1);
  if (!derniere?.fiche) return ficheDeDepart(null, executantParDefaut);
  const execute = await executeAvant(organizationId, projetId, jour);
  // Le cumul à jour, pas celui figé ce jour-là : une page plus ancienne a pu être complétée depuis.
  const travaux = avecCumuls(derniere.fiche.travaux.map((l) => ({ ...l, executee: 0, cumul: undefined })), execute);
  return ficheDeDepart({ ...derniere.fiche, travaux }, executantParDefaut);
}

export interface ChantierJournal {
  id: string;
  code: string;
  nom: string;
  /** Dernière page tenue. */
  dernierJour: string | null;
  statutDernier: StatutJournal | null;
  aValider: number;
}

/** Les chantiers ouverts, avec leur dernière page du modèle demandé. */
export async function chantiersAvecFiche(organizationId: string, modele: ModeleFiche): Promise<ChantierJournal[]> {
  const [chantiers, pages] = await Promise.all([
    db
      .select({ id: projets.id, code: projets.code, nom: projets.nom })
      .from(projets)
      .where(and(eq(projets.organizationId, organizationId), inArray(projets.statut, ["preparation", "en_cours", "suspendu"]), isNull(projets.deletedAt)))
      .orderBy(asc(projets.code)),
    db
      .select({ projetId: journauxChantier.projetId, jour: journauxChantier.jour, statut: journauxChantier.statut })
      .from(journauxChantier)
      .where(and(eq(journauxChantier.organizationId, organizationId), eq(journauxChantier.modele, modele), isNull(journauxChantier.deletedAt)))
      .orderBy(desc(journauxChantier.jour)),
  ]);
  return chantiers.map((c) => {
    const siennes = pages.filter((p) => p.projetId === c.id);
    return { ...c, dernierJour: siennes[0]?.jour ?? null, statutDernier: (siennes[0]?.statut as StatutJournal | undefined) ?? null, aValider: siennes.filter((p) => p.statut === "soumis").length };
  });
}

/** La page d'un jour, ou `null` si personne ne l'a encore ouverte. */
export async function pageDuJour(organizationId: string, projetId: string, jour: string, modele: ModeleFiche = "journal"): Promise<PageJournal | null> {
  const [l] = await db
    .select({ j: journauxChantier })
    .from(journauxChantier)
    .where(and(eq(journauxChantier.organizationId, organizationId), eq(journauxChantier.projetId, projetId), eq(journauxChantier.jour, jour), eq(journauxChantier.modele, modele), isNull(journauxChantier.deletedAt)));
  if (!l) return null;
  const j = l.j;
  const ids = [j.redigeParUserId, j.valideParUserId].filter((u): u is string => Boolean(u));
  const noms = ids.length ? await db.select({ id: users.id, nom: users.fullName }).from(users).where(inArray(users.id, ids)) : [];
  const nom = (id: string | null) => (id ? (noms.find((n) => n.id === id)?.nom ?? null) : null);
  const fiche = j.fiche && { ...j.fiche, travaux: avecCumuls(j.fiche.travaux, await executeAvant(organizationId, projetId, jour)) };
  const photos = await db
    .select()
    .from(photosJournalChantier)
    .where(and(eq(photosJournalChantier.organizationId, organizationId), eq(photosJournalChantier.journalId, j.id), isNull(photosJournalChantier.deletedAt)))
    .orderBy(asc(photosJournalChantier.createdAt));
  return {
    id: j.id,
    jour: j.jour,
    statut: j.statut as StatutJournal,
    meteo: j.meteo,
    arretIntemperies: j.arretIntemperies,
    effectifOuvriers: j.effectifOuvriers,
    effectifEncadrement: j.effectifEncadrement,
    effectifSousTraitants: j.effectifSousTraitants,
    travauxRealises: j.travauxRealises,
    avancement: j.avancement,
    epiConformes: j.epiConformes,
    securite: j.securite,
    materiels: j.materiels ?? [],
    incidents: j.incidents,
    decisions: j.decisions,
    observations: j.observations,
    fiche,
    redigeParUserId: j.redigeParUserId,
    redacteur: nom(j.redigeParUserId),
    soumisLe: j.soumisLe,
    valideur: nom(j.valideParUserId),
    valideLe: j.valideLe,
    commentaire: j.commentaire,
    photos: photos.map((p) => ({ id: p.id, nomFichier: p.nomFichier, typeMime: p.typeMime, legende: p.legende, depose: p.createdAt })),
  };
}

export interface SaisieJournal {
  meteo: string | null;
  arretIntemperies: boolean;
  effectifOuvriers: number;
  effectifEncadrement: number;
  effectifSousTraitants: number;
  travauxRealises: string | null;
  avancement: number | null;
  epiConformes: boolean | null;
  securite: string | null;
  materiels: LigneMateriel[];
  incidents: string | null;
  decisions: string | null;
  observations: string | null;
  /** Absente (saisie hors ligne) : la fiche en base reste telle quelle. */
  fiche?: FicheJournal;
}

/**
 * Écrit la page du jour (la crée au premier enregistrement). `soumettre`
 * l'envoie au conducteur de travaux, prévenu dans la cloche. Une page validée
 * ne se réécrit pas.
 */
export async function enregistrerJournalPour(
  organizationId: string,
  userId: string,
  projetId: string,
  jour: string,
  s: SaisieJournal,
  soumettre: boolean,
  aPrevenir: readonly string[],
  modele: ModeleFiche = "journal",
): Promise<{ id: string }> {
  const projet = await projetDuTerrain(organizationId, projetId);
  if (!projet) throw new Error("Projet introuvable.");
  if (!chantierOuvert(projet.statut)) throw new Error("Ce chantier est clos : son journal ne se tient plus.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) throw new Error("Jour illisible.");
  if (jour > aujourdhuiLocal()) throw new Error("On ne tient pas le journal d'un jour à venir.");
  if (s.meteo !== null && !estMeteo(s.meteo)) throw new Error("Météo inconnue.");
  if (s.avancement !== null && (!Number.isInteger(s.avancement) || s.avancement < 0 || s.avancement > 100)) throw new Error("L'avancement est un pourcentage entier, de 0 à 100.");
  if (soumettre && modele === "suivi" && !s.fiche?.travaux.length) throw new Error("Remplissez au moins une ligne de travaux exécutés avant de soumettre la fiche.");
  if (soumettre && modele === "journal" && !s.travauxRealises) throw new Error("Décrivez les travaux réalisés avant de soumettre la page.");

  const valeurs = {
    meteo: s.meteo,
    arretIntemperies: s.arretIntemperies,
    effectifOuvriers: s.effectifOuvriers,
    effectifEncadrement: s.effectifEncadrement,
    effectifSousTraitants: s.effectifSousTraitants,
    travauxRealises: propre(s.travauxRealises, 4000),
    avancement: s.avancement,
    epiConformes: s.epiConformes,
    securite: propre(s.securite, 2000),
    materiels: s.materiels,
    incidents: propre(s.incidents, 2000),
    decisions: propre(s.decisions, 2000),
    observations: propre(s.observations, 2000),
    ...(s.fiche ? { fiche: s.fiche } : {}),
  };

  const id = await db.transaction(async (tx) => {
    const [existant] = await tx
      .select({ id: journauxChantier.id, statut: journauxChantier.statut })
      .from(journauxChantier)
      .where(and(eq(journauxChantier.organizationId, organizationId), eq(journauxChantier.projetId, projetId), eq(journauxChantier.jour, jour), eq(journauxChantier.modele, modele), isNull(journauxChantier.deletedAt)))
      .for("update");
    const statut = soumettre ? "soumis" : undefined;
    if (existant) {
      if (!journalModifiable(existant.statut as StatutJournal)) throw new Error("Cette page est validée : elle ne se modifie plus.");
      await tx
        .update(journauxChantier)
        .set({
          ...valeurs,
          ...(statut ? { statut, soumisLe: new Date(), commentaire: null } : {}),
          redigeParUserId: userId,
          updatedAt: new Date(),
          version: sql`${journauxChantier.version} + 1`,
        })
        .where(eq(journauxChantier.id, existant.id));
      return existant.id;
    }
    const nouveau = newId();
    await tx.insert(journauxChantier).values({
      id: nouveau,
      organizationId,
      projetId,
      jour,
      modele,
      ...valeurs,
      statut: statut ?? "brouillon",
      soumisLe: statut ? new Date() : null,
      redigeParUserId: userId,
    });
    return nouveau;
  });

  await tracerPour(organizationId, userId, { action: soumettre ? "projet.journal.soumettre" : "projet.journal.enregistrer", entite: "projet", entiteId: projetId, apres: { journal: id, jour, modele } });
  if (soumettre) {
    await notifier(
      organizationId,
      aPrevenir.filter((u) => u !== userId),
      { categorie: "projet", titre: `${projet.code} · ${FICHES[modele].titre} du ${jour.split("-").reverse().join("/")} à valider`, corps: valeurs.travauxRealises ?? s.fiche?.travaux.map((l) => l.designation).join(", ").slice(0, 300), lien: `/projets/${projetId}/${FICHES[modele].segment}?jour=${jour}` },
    );
  }
  return { id };
}

/** Valide la page, ou la renvoie au rédacteur avec ce qu'il faut reprendre. */
export async function deciderJournalPour(organizationId: string, userId: string, projetId: string, journalId: string, decision: string, commentaire: string): Promise<void> {
  const [j] = await db
    .select({ id: journauxChantier.id, statut: journauxChantier.statut, jour: journauxChantier.jour, redigeParUserId: journauxChantier.redigeParUserId, modele: journauxChantier.modele, fiche: journauxChantier.fiche })
    .from(journauxChantier)
    .where(and(eq(journauxChantier.organizationId, organizationId), eq(journauxChantier.projetId, projetId), eq(journauxChantier.id, journalId), isNull(journauxChantier.deletedAt)));
  if (!j) throw new Error("Page introuvable.");
  const { titre, segment } = FICHES[j.modele as ModeleFiche];
  const refus = refusDecisionJournal(j.statut as StatutJournal, decision, commentaire);
  if (refus) throw new Error(refus);
  const mot = propre(commentaire, 1000);
  // La page validée est une pièce : ses cumuls se figent, même si une page plus ancienne change ensuite.
  const fiche = decision === "valide" && j.fiche ? { ...j.fiche, travaux: avecCumuls(j.fiche.travaux, await executeAvant(organizationId, projetId, j.jour)) } : null;
  await db
    .update(journauxChantier)
    .set(
      decision === "valide"
        ? { statut: "valide", valideParUserId: userId, valideLe: new Date(), commentaire: mot, ...(fiche ? { fiche } : {}), updatedAt: new Date(), version: sql`${journauxChantier.version} + 1` }
        : { statut: "a_reprendre", commentaire: mot, updatedAt: new Date(), version: sql`${journauxChantier.version} + 1` },
    )
    .where(and(eq(journauxChantier.id, journalId), eq(journauxChantier.statut, j.statut)));
  await tracerPour(organizationId, userId, { action: "projet.journal.decider", entite: "projet", entiteId: projetId, apres: { journal: journalId, decision } });
  if (j.redigeParUserId && j.redigeParUserId !== userId) {
    await notifier(organizationId, [j.redigeParUserId], {
      categorie: "projet",
      titre: decision === "valide" ? `${titre} du ${j.jour.split("-").reverse().join("/")} : validé` : `${titre} du ${j.jour.split("-").reverse().join("/")} : à reprendre`,
      corps: mot ?? undefined,
      lien: `/projets/${projetId}/${segment}?jour=${j.jour}`,
    });
  }
}

export interface FichierPhoto {
  nom: string;
  typeMime: string;
  contenu: ArrayBuffer;
}

export const PHOTOS_JOURNAL_MAX = 20;

/** Ajoute des photos à la page du jour (créée vide au besoin). Les fichiers partent avant la fiche. */
export async function ajouterPhotosJournalPour(organizationId: string, userId: string, projetId: string, jour: string, fichiers: readonly FichierPhoto[], legende: string | null): Promise<number> {
  const projet = await projetDuTerrain(organizationId, projetId);
  if (!projet) throw new Error("Projet introuvable.");
  if (!chantierOuvert(projet.statut)) throw new Error("Ce chantier est clos.");
  if (jour > aujourdhuiLocal()) throw new Error("On ne tient pas le journal d'un jour à venir.");
  let page = await pageDuJour(organizationId, projetId, jour);
  if (page && !journalModifiable(page.statut)) throw new Error("Cette page est validée : on n'y ajoute plus de photo.");
  if ((page?.photos.length ?? 0) + fichiers.length > PHOTOS_JOURNAL_MAX) throw new Error(`${PHOTOS_JOURNAL_MAX} photos au plus par journée.`);
  if (!page) {
    await db
      .insert(journauxChantier)
      .values({ id: newId(), organizationId, projetId, jour, redigeParUserId: userId })
      .onConflictDoNothing();
    page = await pageDuJour(organizationId, projetId, jour);
    if (!page) throw new Error("La page du jour n'a pas pu être ouverte.");
  }
  const deposes: string[] = [];
  try {
    const lignes = [];
    for (const f of fichiers) {
      const pid = newId();
      const extension = f.nom.includes(".") ? f.nom.split(".").pop()! : "jpg";
      const chemin = cheminDe(organizationId, pid, extension);
      const depot = await deposer({ chemin, contenu: f.contenu, typeMime: f.typeMime });
      if (!depot.ok) throw new Error(depot.raison);
      deposes.push(chemin);
      lignes.push({ id: pid, organizationId, journalId: page.id, chemin, nomFichier: f.nom.slice(0, 200), typeMime: f.typeMime, tailleOctets: f.contenu.byteLength, legende: propre(legende, 200), deposeParUserId: userId });
    }
    if (lignes.length) await db.insert(photosJournalChantier).values(lignes);
  } catch (erreur) {
    await Promise.all(deposes.map((c) => supprimer(c)));
    throw erreur;
  }
  await tracerPour(organizationId, userId, { action: "projet.journal.photos", entite: "projet", entiteId: projetId, apres: { journal: page.id, photos: fichiers.length } });
  return fichiers.length;
}

/** Retire une photo d'une page encore modifiable (suppression logique : le fichier reste au dépôt). */
export async function retirerPhotoJournalPour(organizationId: string, userId: string, projetId: string, photoId: string): Promise<void> {
  const [p] = await db
    .select({ id: photosJournalChantier.id, statut: journauxChantier.statut })
    .from(photosJournalChantier)
    .innerJoin(journauxChantier, eq(journauxChantier.id, photosJournalChantier.journalId))
    .where(and(eq(photosJournalChantier.organizationId, organizationId), eq(photosJournalChantier.id, photoId), eq(journauxChantier.projetId, projetId), isNull(photosJournalChantier.deletedAt)));
  if (!p) throw new Error("Photo introuvable.");
  if (!journalModifiable(p.statut as StatutJournal)) throw new Error("Cette page est validée : ses photos restent.");
  await db.update(photosJournalChantier).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(photosJournalChantier.id, photoId));
  await tracerPour(organizationId, userId, { action: "projet.journal.photo.retirer", entite: "projet", entiteId: projetId, apres: { photo: photoId } });
}

/** Chemins des photos d'un chantier, pour les signer au clic. */
export async function cheminsPhotosJournal(organizationId: string, projetId: string, ids: readonly string[]) {
  if (ids.length === 0) return [];
  return db
    .select({ id: photosJournalChantier.id, chemin: photosJournalChantier.chemin })
    .from(photosJournalChantier)
    .innerJoin(journauxChantier, eq(journauxChantier.id, photosJournalChantier.journalId))
    .where(and(eq(photosJournalChantier.organizationId, organizationId), eq(journauxChantier.projetId, projetId), inArray(photosJournalChantier.id, [...ids]), isNull(photosJournalChantier.deletedAt)));
}

// ================================================================== pointage

/** Les chantiers où l'on peut encore pointer : pour rattacher un pointage du Personnel. */
export async function chantiersOuverts(organizationId: string): Promise<{ id: string; libelle: string }[]> {
  const lignes = await db
    .select({ id: projets.id, code: projets.code, nom: projets.nom })
    .from(projets)
    .where(and(eq(projets.organizationId, organizationId), inArray(projets.statut, ["preparation", "en_cours", "suspendu"]), isNull(projets.deletedAt)))
    .orderBy(asc(projets.code));
  return lignes.map((l) => ({ id: l.id, libelle: `${l.code} · ${l.nom}` }));
}

export interface IntervenantChoix {
  id: string;
  code: string;
  nom: string;
  qualification: string;
  mode: string;
  taux: number;
  uniteLibelle: string;
}

/** Les intervenants actifs, à pointer sur le chantier. */
export async function intervenantsActifs(organizationId: string): Promise<IntervenantChoix[]> {
  return db
    .select({ id: workers.id, code: workers.code, nom: workers.nom, qualification: workers.qualification, mode: workers.mode, taux: workers.taux, uniteLibelle: workers.uniteLibelle })
    .from(workers)
    .where(and(eq(workers.organizationId, organizationId), eq(workers.actif, true), isNull(workers.deletedAt)))
    .orderBy(asc(workers.nom));
}

export interface PresenceVue {
  id: string;
  workerId: string;
  nom: string;
  code: string;
  qualification: string;
  mode: string;
  arrivee: Date;
  depart: Date | null;
  fraction: number | null;
  montant: number | null;
  piece: string | null;
}

/** Les présences d'un jour sur le chantier, dans l'ordre d'arrivée. */
export async function presencesDuJour(organizationId: string, projetId: string, jour: string): Promise<PresenceVue[]> {
  const lignes = await db
    .select({ p: presencesChantier, w: workers, montant: pointages.montant, piece: pointages.piece })
    .from(presencesChantier)
    .innerJoin(workers, eq(workers.id, presencesChantier.workerId))
    .leftJoin(pointages, eq(pointages.id, presencesChantier.pointageId))
    .where(and(eq(presencesChantier.organizationId, organizationId), eq(presencesChantier.projetId, projetId), eq(presencesChantier.jour, jour), isNull(presencesChantier.deletedAt)))
    .orderBy(asc(presencesChantier.arrivee));
  return lignes.map(({ p, w, montant, piece }) => ({
    id: p.id,
    workerId: w.id,
    nom: w.nom,
    code: w.code,
    qualification: w.qualification,
    mode: w.mode,
    arrivee: p.arrivee,
    depart: p.depart,
    fraction: p.fraction,
    montant,
    piece,
  }));
}

/** Nombre d'intervenants pointés présents ce jour-là : propose l'effectif ouvrier du journal. */
export async function effectifPointe(organizationId: string, projetId: string, jour: string): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(presencesChantier)
    .where(and(eq(presencesChantier.organizationId, organizationId), eq(presencesChantier.projetId, projetId), eq(presencesChantier.jour, jour), isNull(presencesChantier.deletedAt)));
  return r?.n ?? 0;
}

function heureDuJour(jour: string, heure: string): Date {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(heure)) throw new Error("Heure illisible (HH:MM).");
  const instant = instantLocal(jour, heure);
  if (instant.getTime() > Date.now() + 5 * 60_000) throw new Error("Cette heure n'est pas encore passée.");
  return instant;
}

/** Pointe l'arrivée d'un intervenant sur le chantier. Un seul passage par jour et par chantier. */
export async function pointerArriveePour(
  organizationId: string,
  userId: string,
  projetId: string,
  workerId: string,
  jour: string,
  heure: string,
  /** Identifiant produit par un appareil hors ligne : son départ s'y rattache avant tout retour du serveur. */
  presenceId?: string,
): Promise<void> {
  const projet = await projetDuTerrain(organizationId, projetId);
  if (!projet) throw new Error("Projet introuvable.");
  if (!chantierOuvert(projet.statut)) throw new Error("Ce chantier est clos : on n'y pointe plus.");
  if (jour > aujourdhuiLocal()) throw new Error("On ne pointe pas un jour à venir.");
  const arrivee = heureDuJour(jour, heure);
  const [w] = await db
    .select({ id: workers.id, nom: workers.nom, actif: workers.actif })
    .from(workers)
    .where(and(eq(workers.organizationId, organizationId), eq(workers.id, workerId), isNull(workers.deletedAt)));
  if (!w) throw new Error("Intervenant introuvable.");
  if (!w.actif) throw new Error(`« ${w.nom} » n'intervient plus.`);
  const id = presenceId ?? newId();
  const ecrits = await db
    .insert(presencesChantier)
    .values({ id, organizationId, projetId, workerId, jour, arrivee, saisiParUserId: userId })
    .onConflictDoNothing()
    .returning({ id: presencesChantier.id });
  if (ecrits.length === 0) throw new Error(`« ${w.nom} » est déjà pointé ce jour-là sur ce chantier.`);
  await tracerPour(organizationId, userId, { action: "projet.pointage.arrivee", entite: "projet", entiteId: projetId, apres: { presence: id, intervenant: w.nom, jour } });
}

/**
 * Pointe le départ et valorise la journée : pour un intervenant payé à la
 * journée, un pointage immuable est écrit (fraction × taux de sa fiche),
 * rattaché au chantier. Les autres modes (tâche, unité, forfait) se pointent
 * au rendement depuis le Personnel : la présence reste alors une preuve horaire.
 */
export async function pointerDepartPour(organizationId: string, userId: string, projetId: string, presenceId: string, heure: string, fraction: number): Promise<{ montant: number | null }> {
  if (!estFraction(fraction)) throw new Error("Fraction de journée inconnue.");
  const projet = await projetDuTerrain(organizationId, projetId);
  if (!projet) throw new Error("Projet introuvable.");
  return db.transaction(async (tx) => {
    const [p] = await tx
      .select({ p: presencesChantier, mode: workers.mode, nom: workers.nom })
      .from(presencesChantier)
      .innerJoin(workers, eq(workers.id, presencesChantier.workerId))
      .where(and(eq(presencesChantier.organizationId, organizationId), eq(presencesChantier.projetId, projetId), eq(presencesChantier.id, presenceId), isNull(presencesChantier.deletedAt)))
      .for("update", { of: presencesChantier });
    if (!p) throw new Error("Présence introuvable.");
    if (p.p.depart) throw new Error(`Le départ de « ${p.nom} » est déjà pointé.`);
    const depart = heureDuJour(p.p.jour, heure);
    if (depart < p.p.arrivee) throw new Error("Le départ précède l'arrivée.");
    let pointageId: string | null = null;
    let montant: number | null = null;
    if (p.mode === "journee" && fraction > 0) {
      const r = await enregistrerPointageDans(
        tx,
        organizationId,
        { workerId: p.p.workerId, quantite: fraction, projetId, affectation: `${projet.code} ${projet.nom}`.slice(0, 80), motif: "Présence chantier", effectueLe: p.p.arrivee },
        userId,
      );
      pointageId = r.id;
      montant = r.montant;
    }
    await tx
      .update(presencesChantier)
      .set({ depart, fraction, pointageId, updatedAt: new Date(), version: sql`${presencesChantier.version} + 1` })
      .where(eq(presencesChantier.id, presenceId));
    return { montant, nom: p.nom };
  }).then(async ({ montant, nom }) => {
    await tracerPour(organizationId, userId, { action: "projet.pointage.depart", entite: "projet", entiteId: projetId, apres: { presence: presenceId, intervenant: nom, fraction, montant } });
    return { montant };
  });
}

/**
 * Annule une présence saisie à tort. Si un pointage en était né, un pointage
 * inverse l'annule : un pointage ne se réécrit jamais.
 */
export async function annulerPresencePour(organizationId: string, userId: string, projetId: string, presenceId: string, motif: string): Promise<void> {
  const raison = propre(motif, 200);
  if (!raison || raison.length < 3) throw new Error("Indiquez le motif de l'annulation.");
  const nom = await db.transaction(async (tx) => {
    const [p] = await tx
      .select({ p: presencesChantier, nom: workers.nom })
      .from(presencesChantier)
      .innerJoin(workers, eq(workers.id, presencesChantier.workerId))
      .where(and(eq(presencesChantier.organizationId, organizationId), eq(presencesChantier.projetId, projetId), eq(presencesChantier.id, presenceId), isNull(presencesChantier.deletedAt)))
      .for("update", { of: presencesChantier });
    if (!p) throw new Error("Présence introuvable.");
    if (p.p.pointageId) {
      const [origine] = await tx.select().from(pointages).where(eq(pointages.id, p.p.pointageId));
      if (origine) {
        await tx.insert(pointages).values({
          id: newId(),
          organizationId,
          workerId: origine.workerId,
          quantite: -origine.quantite,
          taux: origine.taux,
          mode: origine.mode,
          uniteLibelle: origine.uniteLibelle,
          montant: -origine.montant,
          affectation: origine.affectation,
          projetId: origine.projetId,
          piece: origine.piece,
          motif: `Annulation : ${raison}`,
          effectueLe: origine.effectueLe,
          userId,
        });
      }
    }
    await tx
      .update(presencesChantier)
      .set({ deletedAt: new Date(), note: raison, updatedAt: new Date(), version: sql`${presencesChantier.version} + 1` })
      .where(eq(presencesChantier.id, presenceId));
    return p.nom;
  });
  await tracerPour(organizationId, userId, { action: "projet.pointage.annuler", entite: "projet", entiteId: projetId, apres: { presence: presenceId, intervenant: nom, motif: raison } });
}

// ===================================================================== bilan

export interface LigneBilan extends BilanIntervenant {
  nom: string;
  code: string;
  qualification: string;
  /** Journées pointées sur le chantier, en millièmes. */
  journees: number;
}

/** Ce que chaque intervenant a gagné sur le chantier, ce qu'il a reçu, ce qui lui reste dû. */
export async function bilanDuProjet(organizationId: string, projetId: string): Promise<{ lignes: LigneBilan[]; total: Omit<BilanIntervenant, "workerId"> }> {
  const [pts, bons, presents] = await Promise.all([
    db
      .select({ workerId: pointages.workerId, montant: sql<number>`coalesce(sum(${pointages.montant}), 0)::bigint`, journees: sql<number>`coalesce(sum(case when ${pointages.mode} = 'journee' then ${pointages.quantite} else 0 end), 0)::bigint` })
      .from(pointages)
      .where(and(eq(pointages.organizationId, organizationId), eq(pointages.projetId, projetId), isNull(pointages.deletedAt)))
      .groupBy(pointages.workerId),
    db
      .select({ workerId: bonsPaiement.workerId, avance: bonsPaiement.avance, montant: sql<number>`coalesce(sum(${bonsPaiement.montant}), 0)::bigint` })
      .from(bonsPaiement)
      .where(and(eq(bonsPaiement.organizationId, organizationId), eq(bonsPaiement.projetId, projetId), isNull(bonsPaiement.annuleLe), isNull(bonsPaiement.deletedAt)))
      .groupBy(bonsPaiement.workerId, bonsPaiement.avance),
    // Un intervenant pointé présent figure au bilan avant même son premier pointage valorisé : on peut lui verser une avance.
    db
      .selectDistinct({ workerId: presencesChantier.workerId })
      .from(presencesChantier)
      .where(and(eq(presencesChantier.organizationId, organizationId), eq(presencesChantier.projetId, projetId), isNull(presencesChantier.deletedAt))),
  ]);
  const mouvements: MouvementIntervenant[] = [
    ...pts.map((p) => ({ workerId: p.workerId, montant: Number(p.montant), genre: "pointage" as const })),
    ...bons.map((b) => ({ workerId: b.workerId, montant: Number(b.montant), genre: b.avance ? ("avance" as const) : ("versement" as const) })),
    ...presents.map((p) => ({ workerId: p.workerId, montant: 0, genre: "pointage" as const })),
  ];
  const { lignes, total } = bilanChantier(mouvements);
  if (lignes.length === 0) return { lignes: [], total };
  const fiches = await db
    .select({ id: workers.id, nom: workers.nom, code: workers.code, qualification: workers.qualification })
    .from(workers)
    .where(and(eq(workers.organizationId, organizationId), inArray(workers.id, lignes.map((l) => l.workerId))));
  const journees = new Map(pts.map((p) => [p.workerId, Number(p.journees)]));
  return {
    lignes: lignes
      .map((l) => {
        const f = fiches.find((x) => x.id === l.workerId);
        return { ...l, nom: f?.nom ?? "—", code: f?.code ?? "", qualification: f?.qualification ?? "", journees: journees.get(l.workerId) ?? 0 };
      })
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr")),
    total,
  };
}

/** Verse un acompte, un solde ou une avance à un intervenant, au titre du chantier. */
export async function verserPourChantier(
  organizationId: string,
  userId: string,
  projetId: string,
  v: { workerId: string; montant: number; moyen: "especes" | "mobile_money" | "banque" | "carte"; reference: string | null; avance: boolean },
): Promise<{ numero: string; ecriture: string }> {
  const projet = await projetDuTerrain(organizationId, projetId);
  if (!projet) throw new Error("Projet introuvable.");
  if (!Number.isSafeInteger(v.montant) || v.montant <= 0) throw new Error("Indiquez le montant versé, en francs entiers.");
  const r = await db.transaction((tx) =>
    enregistrerBonPaiementDans(
      tx,
      organizationId,
      { workerId: v.workerId, montant: v.montant, moyen: v.moyen, reference: v.reference, notes: `${v.avance ? "Avance" : "Paiement"} chantier ${projet.code}`, projetId, avance: v.avance },
      userId,
    ),
  );
  return { numero: r.numero, ecriture: r.ecriture };
}

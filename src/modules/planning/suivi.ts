import "server-only";

import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, lte, ne, or } from "drizzle-orm";

import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";
import { notifier } from "@/modules/communication/notifications";
import { ajouterJours, jourLocal } from "@/modules/presences/calcul";
import type { Priorite } from "@/modules/taches/calcul";
import { appliquerGesteDans, creerTacheDans } from "@/modules/taches/creation";
import { taches } from "@/modules/taches/schema";

import type { ActeurAgenda } from "./agenda";
import { bornesSemaine } from "./affichage";
import { jourReel } from "./departement-regles";
import { fuseauEntreprise } from "./requetes";
import { evenementsAgenda, suiviDirection, type EvenementAgenda, type LigneSuivi } from "./schema";
import { auPlan, comparerSuivi, statutEffectif, type Rubrique, type StatutSuivi } from "./suivi-regles";
import { deLaDirection } from "@/lib/reglages";

const vivant = (organizationId: string) => and(eq(suiviDirection.organizationId, organizationId), isNull(suiviDirection.deletedAt));

function exigerTenue(acteur: ActeurAgenda) {
  if (!acteur.tient) throw new Error(`Votre rôle ne permet pas de tenir le suivi ${deLaDirection()}.`);
}

export interface SuiviLu {
  ligne: LigneSuivi;
  statut: StatutSuivi;
  closeJour: string | null;
  responsable: string | null;
  tacheNumero: string | null;
}

async function lire(organizationId: string, filtre: ReturnType<typeof and>, fuseau: string): Promise<SuiviLu[]> {
  const lignes = await db
    .select({ ligne: suiviDirection, nom: users.fullName, tacheStatut: taches.statut, tacheNumero: taches.numero, termineeLe: taches.termineeLe })
    .from(suiviDirection)
    .leftJoin(users, eq(users.id, suiviDirection.responsableUserId))
    .leftJoin(taches, and(eq(taches.id, suiviDirection.tacheId), eq(taches.organizationId, organizationId), isNull(taches.deletedAt)))
    .where(and(vivant(organizationId), filtre))
    .orderBy(desc(suiviDirection.jour), asc(suiviDirection.createdAt));
  return lignes.map(({ ligne, nom, tacheStatut, tacheNumero, termineeLe }) => {
    const statut = statutEffectif(ligne.statut as StatutSuivi, tacheStatut);
    const close = statut === "realisee" ? (ligne.closeLe ?? termineeLe) : null;
    return { ligne, statut, closeJour: close ? jourLocal(close, fuseau) : null, responsable: nom ?? ligne.responsableNom, tacheNumero };
  });
}

/** Le plan de la semaine : ses lignes, et celles des semaines d'avant qui restent à finir. */
export async function planDeSemaine(organizationId: string, lundi: string): Promise<SuiviLu[]> {
  const fuseau = await fuseauEntreprise(organizationId);
  const { du } = bornesSemaine(lundi, fuseau);
  const lus = await lire(organizationId, and(lte(suiviDirection.jour, ajouterJours(lundi, 6)), or(isNull(suiviDirection.closeLe), gte(suiviDirection.closeLe, du))), fuseau);
  return lus.filter((l) => l.ligne.rubrique !== null && auPlan({ jour: l.ligne.jour, closeJour: l.closeJour }, lundi)).sort((a, b) => comparerSuivi(a.ligne, b.ligne));
}

/** Les décisions prises entre deux jours compris, et toutes celles d'avant qui attendent encore. */
export async function decisionsEntre(organizationId: string, du: string, au: string): Promise<SuiviLu[]> {
  const fuseau = await fuseauEntreprise(organizationId);
  const lus = await lire(organizationId, and(eq(suiviDirection.decision, true), lte(suiviDirection.jour, au)), fuseau);
  return lus.filter((l) => l.ligne.jour >= du || l.statut !== "realisee");
}

export interface ReunionSuivie {
  evenement: EvenementAgenda;
  participants: string[];
  suites: SuiviLu[];
}

/** Réunions, rendez-vous, visites et appels de l'agenda, avec ce qui en est sorti. Le travail sur dossiers n'en est pas. */
export async function reunionsEntre(organizationId: string, lundi: string, semaines = 1): Promise<ReunionSuivie[]> {
  const fuseau = await fuseauEntreprise(organizationId);
  const { du } = bornesSemaine(lundi, fuseau);
  const { au } = bornesSemaine(ajouterJours(lundi, 7 * (semaines - 1)), fuseau);
  const evenements = await db
    .select()
    .from(evenementsAgenda)
    .where(
      and(
        eq(evenementsAgenda.organizationId, organizationId),
        isNull(evenementsAgenda.deletedAt),
        eq(evenementsAgenda.statut, "prevu"),
        ne(evenementsAgenda.genre, "dossiers"),
        lt(evenementsAgenda.debut, au),
        gt(evenementsAgenda.fin, du),
      ),
    )
    .orderBy(asc(evenementsAgenda.debut));
  if (evenements.length === 0) return [];
  const convies = [...new Set(evenements.flatMap((e) => e.participants))];
  const [suites, noms] = await Promise.all([
    lire(organizationId, inArray(suiviDirection.evenementId, evenements.map((e) => e.id)), fuseau),
    convies.length > 0 ? db.select({ id: users.id, nom: users.fullName }).from(users).where(inArray(users.id, convies)) : Promise.resolve([]),
  ]);
  const nomDe = new Map(noms.map((n) => [n.id, n.nom]));
  return evenements.map((evenement) => ({
    evenement,
    participants: [...evenement.participants.map((p) => nomDe.get(p) ?? "Ancien membre"), ...(evenement.invites ? [evenement.invites] : [])],
    suites: suites.filter((s) => s.ligne.evenementId === evenement.id),
  }));
}

export interface SaisieSuivi {
  id?: string;
  version?: number;
  libelle: string;
  jour: string;
  decision: boolean;
  rubrique: Rubrique | null;
  evenementId: string | null;
  responsableUserId: string | null;
  responsableNom: string | null;
  echeance: string | null;
  priorite: Priorite;
  resultatAttendu: string | null;
  observation: string | null;
  /** La confier en tâche à son responsable. */
  tache: boolean;
}

async function verrouillee(tx: Transaction, organizationId: string, id: string, version: number): Promise<LigneSuivi> {
  const [l] = await tx.select().from(suiviDirection).where(and(vivant(organizationId), eq(suiviDirection.id, id))).for("update");
  if (!l) throw new Error("Ligne introuvable.");
  if (l.version !== version) throw new Error("Cette ligne a changé entre-temps. Rechargez la page avant de continuer.");
  return l;
}

export async function enregistrerSuiviPour(organizationId: string, acteur: ActeurAgenda, s: SaisieSuivi): Promise<{ id: string; tache: string | null }> {
  exigerTenue(acteur);
  const libelle = s.libelle.trim().slice(0, 300);
  if (libelle.length < 3) throw new Error("Décrivez la décision ou l'action.");
  if (!jourReel(s.jour) || (s.echeance !== null && !jourReel(s.echeance))) throw new Error("Date illisible.");
  if (!s.decision && !s.rubrique && !s.evenementId) throw new Error("Choisissez au moins un tableau : décisions ou plan d'action.");
  if (s.tache && !s.responsableUserId) throw new Error("Une tâche se confie à un collaborateur : choisissez le responsable dans la liste.");
  const r = await db.transaction(async (tx) => {
    const avant = s.id ? await verrouillee(tx, organizationId, s.id, s.version ?? 0) : null;
    if (s.responsableUserId && s.responsableUserId !== avant?.responsableUserId) {
      const [m] = await tx.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.organizationId, organizationId), eq(memberships.userId, s.responsableUserId), eq(memberships.status, "actif")));
      if (!m) throw new Error("Ce responsable n'a pas d'accès actif.");
    }
    if (s.evenementId) {
      const [e] = await tx.select({ id: evenementsAgenda.id }).from(evenementsAgenda).where(and(eq(evenementsAgenda.organizationId, organizationId), eq(evenementsAgenda.id, s.evenementId), isNull(evenementsAgenda.deletedAt)));
      if (!e) throw new Error("Rendez-vous introuvable.");
    }
    if (avant?.tacheId && s.responsableUserId !== avant.responsableUserId) throw new Error("L'action est déjà confiée en tâche : changez son responsable depuis la tâche, ou créez une nouvelle ligne.");
    let tache: { id: string; numero: string } | null = null;
    if (s.tache && !avant?.tacheId) {
      tache = await creerTacheDans(
        tx,
        organizationId,
        { titre: libelle.slice(0, 160), description: s.resultatAttendu ? `Résultat attendu : ${s.resultatAttendu}` : null, priorite: s.priorite, echeance: s.echeance, executant: { userId: s.responsableUserId! } },
        // Une instruction de la Présidente se confie à son responsable, comme une action de PV.
        { userId: acteur.userId, attribue: true },
      );
    }
    const valeurs = {
      libelle,
      jour: s.jour,
      decision: s.decision,
      rubrique: s.rubrique,
      evenementId: s.evenementId,
      responsableUserId: s.responsableUserId,
      responsableNom: s.responsableUserId ? null : s.responsableNom,
      echeance: s.echeance,
      priorite: s.priorite,
      resultatAttendu: s.resultatAttendu,
      observation: s.observation,
      tacheId: tache?.id ?? avant?.tacheId ?? null,
    };
    const id = avant?.id ?? newId();
    if (avant) await tx.update(suiviDirection).set({ ...valeurs, updatedAt: new Date(), version: avant.version + 1 }).where(eq(suiviDirection.id, id));
    else await tx.insert(suiviDirection).values({ ...valeurs, id, organizationId, creeParUserId: acteur.userId });
    return { id, tache: tache?.numero ?? null, nouveau: !avant };
  });
  await tracerPour(organizationId, acteur.userId, { action: r.nouveau ? "suivi.creer" : "suivi.modifier", entite: "suivi_direction", entiteId: r.id, apres: { libelle, echeance: s.echeance, tache: r.tache } });
  if (r.tache && s.responsableUserId && s.responsableUserId !== acteur.userId) {
    await notifier(organizationId, [s.responsableUserId], { categorie: "tache", titre: `Instruction de la direction : ${libelle.slice(0, 120)}`, corps: `${r.tache}${s.echeance ? `, à rendre le ${s.echeance.split("-").reverse().join("/")}` : ""}.`, lien: "/taches" });
  }
  return { id: r.id, tache: r.tache };
}

/** Marquée réalisée, elle termine aussi la tâche du responsable ; rouverte, elle la rouvre. */
export async function changerStatutSuiviPour(organizationId: string, acteur: ActeurAgenda, id: string, version: number, statut: StatutSuivi): Promise<void> {
  exigerTenue(acteur);
  const avant = await db.transaction(async (tx) => {
    const l = await verrouillee(tx, organizationId, id, version);
    if (l.tacheId) {
      const [t] = await tx.select({ statut: taches.statut }).from(taches).where(and(eq(taches.id, l.tacheId), isNull(taches.deletedAt)));
      const agir = { userId: acteur.userId, attribue: true };
      if (statut === "realisee" && (t?.statut === "a_faire" || t?.statut === "en_cours")) await appliquerGesteDans(tx, organizationId, l.tacheId, "terminer", agir, "Clos au suivi de la Présidente.");
      if (statut !== "realisee" && t?.statut === "terminee") await appliquerGesteDans(tx, organizationId, l.tacheId, "rouvrir", agir);
    }
    const maintenant = new Date();
    await tx
      .update(suiviDirection)
      .set({ statut, closeLe: statut === "realisee" ? (l.closeLe ?? maintenant) : null, updatedAt: maintenant, version: version + 1 })
      .where(eq(suiviDirection.id, id));
    return l;
  });
  await tracerPour(organizationId, acteur.userId, { action: "suivi.statut", entite: "suivi_direction", entiteId: id, avant: { statut: avant.statut }, apres: { statut } });
}

/** Une relance par jour et par ligne : la cloche du responsable n'est pas un marteau. */
export async function relancerSuiviPour(organizationId: string, acteur: ActeurAgenda, id: string, version: number, maintenant = new Date()): Promise<void> {
  exigerTenue(acteur);
  const fuseau = await fuseauEntreprise(organizationId);
  const l = await db.transaction(async (tx) => {
    const l = await verrouillee(tx, organizationId, id, version);
    if (!l.responsableUserId) throw new Error("Ce responsable n'a pas de compte : relancez-le par téléphone ou par courrier, et notez-le en observation.");
    if (l.relanceeLe && jourLocal(l.relanceeLe, fuseau) === jourLocal(maintenant, fuseau)) throw new Error("Déjà relancé aujourd'hui.");
    await tx.update(suiviDirection).set({ relanceeLe: maintenant, updatedAt: maintenant, version: version + 1 }).where(eq(suiviDirection.id, id));
    return l;
  });
  await notifier(organizationId, [l.responsableUserId!], {
    categorie: "tache",
    titre: `La direction attend votre retour : ${l.libelle.slice(0, 120)}`,
    corps: l.echeance ? `Échéance : ${l.echeance.split("-").reverse().join("/")}.` : null,
    lien: l.tacheId ? "/taches" : "/notifications",
  });
  await tracerPour(organizationId, acteur.userId, { action: "suivi.relancer", entite: "suivi_direction", entiteId: id });
}

export async function supprimerSuiviPour(organizationId: string, acteur: ActeurAgenda, id: string, version: number): Promise<void> {
  exigerTenue(acteur);
  const l = await db.transaction(async (tx) => {
    const l = await verrouillee(tx, organizationId, id, version);
    await tx.update(suiviDirection).set({ deletedAt: new Date(), updatedAt: new Date(), version: version + 1 }).where(eq(suiviDirection.id, id));
    return l;
  });
  await tracerPour(organizationId, acteur.userId, { action: "suivi.supprimer", entite: "suivi_direction", entiteId: id, avant: { libelle: l.libelle } });
}

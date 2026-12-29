import "server-only";

import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { newId } from "@/lib/ids";
import { prochainNumero, type Transaction } from "@/lib/sequences";
import { notifier, notifierDetenteurs } from "@/modules/communication/notifications";
import { services } from "@/modules/personnes/schema";
import { projets } from "@/modules/projets/schema";

import { titreJour } from "./affichage";
import {
  doubleReservation,
  gestesDepartement,
  lireLignesPlanning,
  preparePour,
  refusPeriode,
  statutApres,
  voitPlanning,
  type ActeurDepartement,
  type GesteDepartement,
  type StatutPlanningDepartement,
} from "./departement-regles";
import { planningsDepartement, type PlanningDepartement } from "./schema";

const vivant = (organizationId: string) => and(eq(planningsDepartement.organizationId, organizationId), isNull(planningsDepartement.deletedAt));
const statutDe = (p: PlanningDepartement) => p.statut as StatutPlanningDepartement;

/** Les projets sur lesquels un département peut proposer un planning : ceux que la direction a lancés. */
export async function projetsLances(organizationId: string): Promise<{ id: string; nom: string; code: string }[]> {
  return db
    .select({ id: projets.id, nom: projets.nom, code: projets.code })
    .from(projets)
    .where(and(eq(projets.organizationId, organizationId), isNull(projets.deletedAt), eq(projets.statut, "en_cours")))
    .orderBy(asc(projets.nom));
}

export async function nomsProjets(organizationId: string, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const lignes = await db.select({ id: projets.id, nom: projets.nom }).from(projets).where(and(eq(projets.organizationId, organizationId), inArray(projets.id, [...new Set(ids)])));
  return new Map(lignes.map((p) => [p.id, p.nom]));
}

/** Les plannings que la personne peut lire, les plus récents d'abord. */
export async function planningsDe(organizationId: string, acteur: ActeurDepartement): Promise<PlanningDepartement[]> {
  const tous = await db.select().from(planningsDepartement).where(vivant(organizationId)).orderBy(desc(planningsDepartement.debut), asc(planningsDepartement.departement)).limit(300);
  return tous.filter((p) => voitPlanning(acteur, p));
}

export async function planningPour(organizationId: string, acteur: ActeurDepartement, id: string): Promise<{ planning: PlanningDepartement; noms: Map<string, string> } | null> {
  const [planning] = await db.select().from(planningsDepartement).where(and(vivant(organizationId), eq(planningsDepartement.id, id)));
  if (!planning || !voitPlanning(acteur, planning)) return null;
  const ids = [...new Set([planning.prepareParUserId, planning.proposeParUserId, planning.decideParUserId, ...planning.lignes.map((l) => l.userId)].filter((u): u is string => u !== null))];
  const noms = await db.select({ id: users.id, nom: users.fullName }).from(users).where(inArray(users.id, ids));
  return { planning, noms: new Map(noms.map((u) => [u.id, u.nom])) };
}

/** Les projets doivent être lancés ; ceux déjà rattachés au planning le restent même terminés entre-temps. */
async function verifierProjets(tx: Transaction, organizationId: string, ids: readonly string[], deja: readonly string[] = []): Promise<string[]> {
  const uniques = [...new Set(ids)];
  if (uniques.length === 0) throw new Error("Choisissez au moins un projet lancé.");
  if (uniques.length > 20) throw new Error("20 projets au plus.");
  const lus = await tx
    .select({ id: projets.id, statut: projets.statut, nom: projets.nom })
    .from(projets)
    .where(and(eq(projets.organizationId, organizationId), isNull(projets.deletedAt), inArray(projets.id, uniques)));
  if (lus.length !== uniques.length) throw new Error("Projet introuvable.");
  const refuse = lus.find((p) => p.statut !== "en_cours" && !deja.includes(p.id));
  if (refuse) throw new Error(`« ${refuse.nom} » n'est pas un projet lancé : un planning se propose sur un projet en cours.`);
  return uniques;
}

export async function creerPlanningPour(organizationId: string, acteur: ActeurDepartement, s: { serviceId: string; titre: string; debut: string; fin: string; projetIds: string[] }): Promise<string> {
  if (!preparePour(acteur, s.serviceId)) throw new Error("Vous ne proposez que le planning de votre département.");
  const titre = s.titre.trim().slice(0, 160);
  if (titre.length < 2) throw new Error("Donnez un titre au planning.");
  const refus = refusPeriode(s.debut, s.fin);
  if (refus) throw new Error(refus);
  const id = newId();
  const departement = await db.transaction(async (tx) => {
    const [service] = await tx.select({ libelle: services.libelle }).from(services).where(and(eq(services.id, s.serviceId), eq(services.organizationId, organizationId), eq(services.actif, true), isNull(services.deletedAt)));
    if (!service) throw new Error("Département introuvable.");
    const projetIds = await verifierProjets(tx, organizationId, s.projetIds);
    await tx.insert(planningsDepartement).values({ id, organizationId, serviceId: s.serviceId, departement: service.libelle, titre, debut: s.debut, fin: s.fin, projetIds, prepareParUserId: acteur.userId });
    return service.libelle;
  });
  await tracerPour(organizationId, acteur.userId, { action: "planning.departement.creer", entite: "planning_departement", entiteId: id, apres: { departement, titre, debut: s.debut, fin: s.fin } });
  return id;
}

/** Verrouille le planning et refuse une version dépassée : on ne valide que ce qu'on a lu. */
async function verrouiller(tx: Transaction, organizationId: string, acteur: ActeurDepartement, id: string, version: number): Promise<PlanningDepartement> {
  const [p] = await tx.select().from(planningsDepartement).where(and(vivant(organizationId), eq(planningsDepartement.id, id))).for("update");
  if (!p || !voitPlanning(acteur, p)) throw new Error("Planning introuvable.");
  if (p.version !== version) throw new Error("Ce planning a changé entre-temps. Rechargez la page avant de continuer.");
  return p;
}

export async function enregistrerPlanningPour(
  organizationId: string,
  acteur: ActeurDepartement,
  id: string,
  version: number,
  s: { titre: string; debut: string; fin: string; projetIds: string[]; lignes: unknown },
): Promise<number> {
  const titre = s.titre.trim().slice(0, 160);
  if (titre.length < 2) throw new Error("Donnez un titre au planning.");
  const refus = refusPeriode(s.debut, s.fin);
  if (refus) throw new Error(refus);
  const nombre = await db.transaction(async (tx) => {
    const p = await verrouiller(tx, organizationId, acteur, id, version);
    if (!gestesDepartement({ ...p, statut: statutDe(p) }, acteur).modifier) throw new Error("Ce planning ne se modifie plus à cette étape.");
    const projetIds = await verifierProjets(tx, organizationId, s.projetIds, p.projetIds);
    const lignes = lireLignesPlanning(s.lignes, { debut: s.debut, fin: s.fin, projetIds });
    const doublon = doubleReservation(lignes);
    if (doublon !== -1) throw new Error(`Le ${titreJour(lignes[doublon].jour)}, la même personne est prévue deux fois à la même heure (« ${lignes[doublon].activite} »).`);
    const personnes = [...new Set(lignes.map((l) => l.userId).filter((u): u is string => u !== null))];
    if (personnes.length > 0) {
      const actifs = await tx
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(and(eq(memberships.organizationId, organizationId), eq(memberships.status, "actif"), inArray(memberships.userId, personnes)));
      if (actifs.length < personnes.length) throw new Error("Une personne désignée n'a plus d'accès actif.");
    }
    await tx.update(planningsDepartement).set({ titre, debut: s.debut, fin: s.fin, projetIds, lignes, updatedAt: new Date(), version: version + 1 }).where(eq(planningsDepartement.id, id));
    return lignes.length;
  });
  await tracerPour(organizationId, acteur.userId, { action: "planning.departement.modifier", entite: "planning_departement", entiteId: id, apres: { titre, lignes: nombre } });
  return version + 1;
}

/** Fait avancer le planning : proposé, validé, ou renvoyé avec son motif. */
export async function agirSurPlanningPour(organizationId: string, acteur: ActeurDepartement, id: string, version: number, geste: GesteDepartement, commentaire: string | null): Promise<void> {
  const mot = commentaire?.trim().slice(0, 1000) || null;
  if (geste === "renvoyer" && (mot?.length ?? 0) < 3) throw new Error("Indiquez le motif : le département doit savoir quoi corriger.");
  const { p, numero } = await db.transaction(async (tx) => {
    const p = await verrouiller(tx, organizationId, acteur, id, version);
    if (!gestesDepartement({ ...p, statut: statutDe(p) }, acteur).gestes.includes(geste)) throw new Error("Cette opération ne vous est pas ouverte à cette étape.");
    if (geste === "proposer" && p.lignes.length === 0) throw new Error("Ajoutez au moins une activité avant de proposer.");
    const maintenant = new Date();
    const annee = p.debut.slice(0, 4);
    const numero = p.numero ?? (await prochainNumero(tx, organizationId, { cle: "planning_departement", prefix: `PLD-${annee}-`, padding: 5, periode: annee }));
    const visa =
      geste === "proposer" ? { proposeParUserId: acteur.userId, decideParUserId: null, decideLe: null, commentaire: null } : { decideParUserId: acteur.userId, decideLe: maintenant, commentaire: geste === "renvoyer" ? mot : null };
    await tx.update(planningsDepartement).set({ ...visa, numero, statut: statutApres(geste), updatedAt: maintenant, version: version + 1 }).where(eq(planningsDepartement.id, id));
    return { p, numero };
  });
  await tracerPour(organizationId, acteur.userId, { action: `planning.departement.${geste}`, entite: "planning_departement", entiteId: id, avant: { statut: p.statut }, apres: { numero, statut: statutApres(geste), commentaire: mot } });

  const nom = `Planning ${p.departement}`;
  const lien = `/planning/departements/${id}`;
  if (geste === "proposer") {
    await notifierDetenteurs(organizationId, "planning.departement.valider", { categorie: "planning", titre: `${nom} à valider`, corps: `${numero} : ${p.titre}`, lien }, acteur.userId);
    return;
  }
  const auteurs = [p.prepareParUserId, p.proposeParUserId].filter((u): u is string => u !== null && u !== acteur.userId);
  if (geste === "renvoyer") {
    // Un planning rouvert après validation quitte le planning commun : les désignés doivent le savoir.
    const designes = p.statut === "valide" ? p.lignes.flatMap((l) => (l.userId && l.userId !== acteur.userId && !auteurs.includes(l.userId) ? [l.userId] : [])) : [];
    await notifier(organizationId, auteurs, { categorie: "planning", titre: `${nom} : à corriger`, corps: mot, lien });
    await notifier(organizationId, designes, { categorie: "planning", titre: `${nom} : suspendu`, corps: "Il est repris par le département. Vos créneaux reviendront une fois validés.", lien: "/planning/moi" });
    return;
  }
  await notifier(organizationId, auteurs, { categorie: "planning", titre: `${nom} : validé`, corps: `${numero} : ${p.titre}`, lien });
  const parPersonne = Map.groupBy(
    p.lignes.filter((l) => l.userId !== null && l.userId !== acteur.userId),
    (l) => l.userId!,
  );
  for (const [userId, lignes] of parPersonne) {
    await notifier(organizationId, [userId], {
      categorie: "planning",
      titre: `${nom} : ${lignes.length} créneau${lignes.length > 1 ? "x" : ""} pour vous`,
      corps: `À partir du ${titreJour(lignes[0].jour)} : ${lignes[0].activite}`,
      lien,
    });
  }
}

/** Retire un planning jamais proposé. */
export async function supprimerPlanningPour(organizationId: string, acteur: ActeurDepartement, id: string, version: number): Promise<void> {
  await db.transaction(async (tx) => {
    const p = await verrouiller(tx, organizationId, acteur, id, version);
    if (p.statut !== "brouillon" || !preparePour(acteur, p.serviceId)) throw new Error("Seul un brouillon jamais proposé se supprime.");
    await tx.update(planningsDepartement).set({ deletedAt: new Date(), updatedAt: new Date(), version: version + 1 }).where(eq(planningsDepartement.id, id));
  });
  await tracerPour(organizationId, acteur.userId, { action: "planning.departement.supprimer", entite: "planning_departement", entiteId: id });
}

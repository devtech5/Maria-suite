import "server-only";

import { and, asc, eq, gt, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";
import { notifier, notifierDetenteurs } from "@/modules/communication/notifications";
import { ajouterJours, heureLocale, jourLocal, jourSemaine } from "@/modules/presences/calcul";
import { projets } from "@/modules/projets/schema";

import { titreJour } from "./affichage";
import { effetUrgence, GENRES, MODES, lienValide, occurrences, prochainLibre, SEMAINES_MAX, type GenreEvenement, type LigneProgramme, type ModeEvenement, type PorteeProgramme } from "./agenda-regles";
import { titulaireAgenda } from "./agenda-titulaire";
import { DUREE_MAX_MS, premierConflit } from "./calcul";
import { jourReel } from "./departement-regles";
import { feriesSur, fuseauEntreprise } from "./requetes";
import { evenementsAgenda, programmesAgenda, reglagesAgenda, semainesTypes, type EvenementAgenda, type ProgrammeAgenda } from "./schema";
import { deLaDirection } from "@/lib/reglages";

/** Qui agit sur l'agenda : `tient` pour l'assistant(e), la direction et la titulaire elle-même. */
export interface ActeurAgenda {
  userId: string;
  tient: boolean;
  /** Droit de gérer le planning de tous : attribuer une semaine type aux autres. */
  gereEquipe: boolean;
}

const vivant = (organizationId: string) => and(eq(evenementsAgenda.organizationId, organizationId), isNull(evenementsAgenda.deletedAt));

function exigerTenue(acteur: ActeurAgenda) {
  if (!acteur.tient) throw new Error(`Votre rôle ne permet pas de tenir l'agenda ${deLaDirection()}.`);
}

/** Rendez-vous de la fenêtre, imprévus compris ; ceux « à replacer » n'y sont plus. */
export async function evenementsEntre(organizationId: string, du: Date, au: Date): Promise<EvenementAgenda[]> {
  return db
    .select()
    .from(evenementsAgenda)
    .where(and(vivant(organizationId), eq(evenementsAgenda.statut, "prevu"), lt(evenementsAgenda.debut, au), gt(evenementsAgenda.fin, du)))
    .orderBy(asc(evenementsAgenda.debut));
}

/** Ce qu'un imprévu a délogé et que personne n'a encore replacé. */
export async function aReplacer(organizationId: string): Promise<EvenementAgenda[]> {
  return db
    .select()
    .from(evenementsAgenda)
    .where(and(vivant(organizationId), eq(evenementsAgenda.statut, "a_replacer")))
    .orderBy(asc(evenementsAgenda.debut))
    .limit(50);
}

/** Verrouille l'agenda de l'entreprise : deux saisies simultanées passent l'une après l'autre. */
async function verrouiller(tx: Transaction, organizationId: string): Promise<void> {
  await tx.insert(reglagesAgenda).values({ id: newId(), organizationId }).onConflictDoNothing();
  await tx.select({ id: reglagesAgenda.id }).from(reglagesAgenda).where(eq(reglagesAgenda.organizationId, organizationId)).for("update");
}

async function prevusApres(tx: Transaction, organizationId: string, du: Date): Promise<EvenementAgenda[]> {
  return tx.select().from(evenementsAgenda).where(and(vivant(organizationId), eq(evenementsAgenda.statut, "prevu"), gt(evenementsAgenda.fin, du)));
}

export interface SaisieEvenement {
  id?: string;
  version?: number;
  titre: string;
  genre: GenreEvenement;
  mode: ModeEvenement;
  debut: Date;
  fin: Date;
  lieu: string | null;
  lien: string | null;
  participants: string[];
  invites: string | null;
  projetId: string | null;
  note: string | null;
  confidentiel: boolean;
  urgent: boolean;
  /** Pour un imprévu : décaler d'office ce qu'il heurte, au lieu de le laisser à replacer. */
  decaler: boolean;
}

async function verifier(tx: Transaction, organizationId: string, s: SaisieEvenement): Promise<void> {
  if (s.titre.length < 2) throw new Error("Indiquez l'objet du rendez-vous.");
  if (Number.isNaN(s.debut.getTime()) || Number.isNaN(s.fin.getTime())) throw new Error("Date ou heure illisible.");
  if (s.fin <= s.debut) throw new Error("La fin doit venir après le début.");
  if (s.fin.getTime() - s.debut.getTime() > DUREE_MAX_MS) throw new Error("Un rendez-vous dure un mois au plus.");
  if (s.lien && !lienValide(s.lien)) throw new Error("Le lien de la réunion doit commencer par https://.");
  if (s.mode === "hybride" && (!s.lien || !s.lieu)) throw new Error("Un rendez-vous hybride se tient dans une salle et par un lien : indiquez les deux.");
  if (s.mode === "a_distance" && !s.lien) throw new Error("Indiquez le lien de la réunion à distance.");
  if (s.participants.length > 0) {
    const actifs = await tx
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.status, "actif"), inArray(memberships.userId, s.participants)));
    if (new Set(actifs.map((a) => a.userId)).size !== new Set(s.participants).size) throw new Error("Un participant n'a plus d'accès actif.");
  }
  if (s.projetId) {
    const [p] = await tx.select({ id: projets.id }).from(projets).where(and(eq(projets.id, s.projetId), eq(projets.organizationId, organizationId), isNull(projets.deletedAt)));
    if (!p) throw new Error("Projet introuvable.");
  }
}

const quand = (e: { debut: Date; fin: Date }, fuseau: string) => `${titreJour(jourLocal(e.debut, fuseau))} de ${heureLocale(e.debut, fuseau)} à ${heureLocale(e.fin, fuseau)}`;

export interface EffetEnregistrement {
  id: string;
  aReplacer: number;
  decales: number;
  ecourtes: number;
}

/**
 * Pose ou modifie un rendez-vous. Ordinaire, il ne prend jamais une place
 * occupée. Imprévu, il passe toujours : ce qui n'a pas commencé devient « à
 * replacer » ou se décale au premier créneau libre, ce qui est en cours
 * s'arrête quand il commence. Tout se décide dans une seule transaction.
 */
export async function enregistrerEvenementPour(organizationId: string, acteur: ActeurAgenda, s: SaisieEvenement, maintenant = new Date()): Promise<EffetEnregistrement> {
  exigerTenue(acteur);
  const fuseau = await fuseauEntreprise(organizationId);
  const jourDebut = jourLocal(s.debut, fuseau);
  const feries = s.urgent && s.decaler ? await feriesSur(organizationId, jourDebut, ajouterJours(jourDebut, 70)) : new Set<string>();

  const r = await db.transaction(async (tx) => {
    await verrouiller(tx, organizationId);
    await verifier(tx, organizationId, s);
    let avant: EvenementAgenda | undefined;
    if (s.id) {
      [avant] = await tx.select().from(evenementsAgenda).where(and(vivant(organizationId), eq(evenementsAgenda.id, s.id)));
      if (!avant || avant.statut === "annule") throw new Error("Rendez-vous introuvable.");
      if (avant.version !== s.version) throw new Error("Ce rendez-vous a changé entre-temps. Rechargez la page avant de continuer.");
    }
    const id = avant?.id ?? newId();
    const prevus = (await prevusApres(tx, organizationId, s.debut)).filter((e) => e.id !== id);

    if (!s.urgent) {
      const conflit = premierConflit({ debut: s.debut, fin: s.fin }, prevus);
      if (conflit) throw new Error(`La place est prise par « ${conflit.titre} », ${quand(conflit, fuseau)}. Choisissez une autre heure, ou passez par « Imprévu / Urgent ».`);
    }

    const { decaler, id: _id, version: _version, ...valeurs } = s;
    void _id;
    void _version;
    const ligne = { ...valeurs, participants: [...new Set(s.participants)], statut: "prevu", deplaceParId: null };
    if (avant) {
      await tx.update(evenementsAgenda).set({ ...ligne, updatedAt: maintenant, version: avant.version + 1 }).where(eq(evenementsAgenda.id, id));
    } else {
      await tx.insert(evenementsAgenda).values({ id, organizationId, creeParUserId: acteur.userId, ...ligne });
    }

    const deplaces: { avant: EvenementAgenda; nouveau: { debut: Date; fin: Date } | null }[] = [];
    let ecourtes: EvenementAgenda[] = [];
    if (s.urgent) {
      const effet = effetUrgence({ debut: s.debut, fin: s.fin }, prevus, maintenant);
      ecourtes = effet.ecourtes;
      for (const e of ecourtes) {
        await tx.update(evenementsAgenda).set({ fin: s.debut, updatedAt: maintenant, version: e.version + 1 }).where(eq(evenementsAgenda.id, e.id));
      }
      const touches = new Set(effet.deplaces.map((e) => e.id));
      const occupes: { debut: Date; fin: Date }[] = [{ debut: s.debut, fin: s.fin }, ...prevus.filter((e) => !touches.has(e.id))];
      const apres = s.fin > maintenant ? s.fin : maintenant;
      for (const e of [...effet.deplaces].sort((a, b) => a.debut.getTime() - b.debut.getTime())) {
        const nouveau = decaler ? prochainLibre(e.fin.getTime() - e.debut.getTime(), apres, occupes, fuseau, feries) : null;
        if (nouveau) occupes.push(nouveau);
        await tx
          .update(evenementsAgenda)
          .set({ ...(nouveau ?? { statut: "a_replacer" }), deplaceParId: id, updatedAt: maintenant, version: e.version + 1 })
          .where(eq(evenementsAgenda.id, e.id));
        deplaces.push({ avant: e, nouveau });
      }
    }
    return { id, avant, deplaces, ecourtes };
  });

  await tracerPour(organizationId, acteur.userId, {
    action: s.urgent ? "agenda.imprevu.placer" : r.avant ? "agenda.modifier" : "agenda.creer",
    entite: "agenda",
    entiteId: r.id,
    avant: r.avant ? { debut: r.avant.debut.toISOString(), fin: r.avant.fin.toISOString() } : undefined,
    apres: { titre: s.titre, debut: s.debut.toISOString(), fin: s.fin.toISOString(), deplaces: r.deplaces.map((d) => d.avant.id), ecourtes: r.ecourtes.map((e) => e.id) },
  });

  const titulaire = await titulaireAgenda(organizationId);
  const lien = `/planning/agenda?semaine=${jourDebut}`;
  const autres = (ids: readonly string[]) => ids.filter((u) => u !== acteur.userId);
  if (s.urgent) {
    const suite = [
      r.deplaces.length > 0 ? `${r.deplaces.length} rendez-vous ${r.deplaces.every((d) => d.nouveau) ? "décalé" : "à replacer"}${r.deplaces.length > 1 && r.deplaces.every((d) => d.nouveau) ? "s" : ""}` : null,
      r.ecourtes.length > 0 ? "le rendez-vous en cours s'arrête" : null,
    ].filter(Boolean);
    const avis = { categorie: "planning", titre: `Urgent : ${s.titre}`, corps: `${quand(s, fuseau)}${suite.length ? ` ; ${suite.join(", ")}` : ""}.`, lien };
    const prevenus = [...(titulaire ? [titulaire.userId] : []), ...s.participants];
    await notifier(organizationId, autres(prevenus), avis);
    // Qui tient l'agenda aussi, sans prévenir deux fois la titulaire.
    if (titulaire?.userId === acteur.userId) await notifierDetenteurs(organizationId, "planning.direction.gerer", avis, acteur.userId);
  } else {
    const deja = new Set(r.avant?.participants ?? []);
    const bouge = r.avant && (r.avant.debut.getTime() !== s.debut.getTime() || r.avant.fin.getTime() !== s.fin.getTime() || r.avant.statut !== "prevu");
    await notifier(organizationId, autres(s.participants.filter((p) => !deja.has(p))), { categorie: "planning", titre: `Rendez-vous avec la direction : ${s.titre}`, corps: `${quand(s, fuseau)}.`, lien });
    if (bouge) await notifier(organizationId, autres(s.participants.filter((p) => deja.has(p))), { categorie: "planning", titre: `Rendez-vous déplacé : ${s.titre}`, corps: `Nouvelle date : ${quand(s, fuseau)}.`, lien });
  }
  // L'objet de l'imprévu ne se dit pas aux conviés des rendez-vous qu'il déloge.
  for (const { avant, nouveau } of r.deplaces) {
    await notifier(organizationId, autres(avant.participants), {
      categorie: "planning",
      titre: `${nouveau ? "Rendez-vous déplacé" : "Rendez-vous reporté"} : ${avant.titre}`,
      corps: nouveau ? `Un imprévu prend sa place. Nouvelle date : ${quand(nouveau, fuseau)}.` : `Un imprévu prend sa place (${quand(avant, fuseau)}). La nouvelle date vous sera donnée.`,
      lien: `/planning/agenda?semaine=${jourLocal(nouveau?.debut ?? avant.debut, fuseau)}`,
    });
  }
  return { id: r.id, aReplacer: r.deplaces.filter((d) => !d.nouveau).length, decales: r.deplaces.filter((d) => d.nouveau).length, ecourtes: r.ecourtes.length };
}

/** « Replacer » d'un clic : le premier créneau libre, en heures de bureau. */
export async function replacerEvenementPour(organizationId: string, acteur: ActeurAgenda, id: string, version: number, maintenant = new Date()): Promise<{ debut: Date; fin: Date }> {
  exigerTenue(acteur);
  const fuseau = await fuseauEntreprise(organizationId);
  const aujourdhui = jourLocal(maintenant, fuseau);
  const { e, place } = await db.transaction(async (tx) => {
    await verrouiller(tx, organizationId);
    const [e] = await tx.select().from(evenementsAgenda).where(and(vivant(organizationId), eq(evenementsAgenda.id, id), eq(evenementsAgenda.statut, "a_replacer")));
    if (!e || e.version !== version) throw new Error("Ce rendez-vous a changé entre-temps. Rechargez la page avant de continuer.");
    // Jamais plus tôt que prévu : les conviés s'étaient organisés pour cette date.
    const apres = e.debut > maintenant ? e.debut : maintenant;
    const jour = jourLocal(apres, fuseau) > aujourdhui ? jourLocal(apres, fuseau) : aujourdhui;
    const feries = await feriesSur(organizationId, jour, ajouterJours(jour, 40), tx);
    const place = prochainLibre(e.fin.getTime() - e.debut.getTime(), apres, await prevusApres(tx, organizationId, maintenant), fuseau, feries);
    if (!place) throw new Error("Aucune place libre dans les trente jours. Choisissez la date à la main.");
    await tx
      .update(evenementsAgenda)
      .set({ ...place, statut: "prevu", updatedAt: maintenant, version: version + 1 })
      .where(eq(evenementsAgenda.id, id));
    return { e, place };
  });
  await tracerPour(organizationId, acteur.userId, { action: "agenda.replacer", entite: "agenda", entiteId: id, avant: { debut: e.debut.toISOString() }, apres: { debut: place.debut.toISOString() } });
  await notifier(
    organizationId,
    e.participants.filter((u) => u !== acteur.userId),
    { categorie: "planning", titre: `Nouvelle date : ${e.titre}`, corps: `${quand(place, fuseau)}.`, lien: `/planning/agenda?semaine=${jourLocal(place.debut, fuseau)}` },
  );
  return place;
}

/** Annule un rendez-vous : il quitte l'agenda et les plannings, sa trace reste. */
export async function annulerEvenementPour(organizationId: string, acteur: ActeurAgenda, id: string, version: number): Promise<void> {
  exigerTenue(acteur);
  const [e] = await db
    .update(evenementsAgenda)
    .set({ statut: "annule", updatedAt: new Date(), version: version + 1 })
    .where(and(vivant(organizationId), eq(evenementsAgenda.id, id), eq(evenementsAgenda.version, version), ne(evenementsAgenda.statut, "annule")))
    .returning();
  if (!e) throw new Error("Ce rendez-vous a changé entre-temps. Rechargez la page avant de continuer.");
  await tracerPour(organizationId, acteur.userId, { action: "agenda.annuler", entite: "agenda", entiteId: id, avant: { titre: e.titre, debut: e.debut.toISOString() } });
  if (e.fin > new Date()) {
    const fuseau = await fuseauEntreprise(organizationId);
    await notifier(organizationId, e.participants.filter((u) => u !== acteur.userId), { categorie: "planning", titre: `Rendez-vous annulé : ${e.titre}`, corps: `Il était prévu ${quand(e, fuseau)}.`, lien: "/planning/moi" });
  }
}

/** Choisit à qui est l'agenda. */
export async function choisirTitulairePour(organizationId: string, acteur: ActeurAgenda, userId: string): Promise<void> {
  exigerTenue(acteur);
  await db.transaction(async (tx) => {
    await verrouiller(tx, organizationId);
    const [m] = await tx.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.organizationId, organizationId), eq(memberships.userId, userId), eq(memberships.status, "actif")));
    if (!m) throw new Error("Cette personne n'a pas d'accès actif à l'entreprise.");
    await tx
      .update(reglagesAgenda)
      .set({ titulaireUserId: userId, updatedAt: new Date(), version: sql`${reglagesAgenda.version} + 1` })
      .where(eq(reglagesAgenda.organizationId, organizationId));
  });
  await tracerPour(organizationId, acteur.userId, { action: "agenda.titulaire.choisir", entite: "agenda", entiteId: userId, apres: { titulaireUserId: userId } });
}

// ---------------------------------------------------------- programmes

const programmeVivant = (organizationId: string) => and(eq(programmesAgenda.organizationId, organizationId), isNull(programmesAgenda.deletedAt));

export async function programmesDe(organizationId: string, portee: PorteeProgramme): Promise<ProgrammeAgenda[]> {
  return db
    .select()
    .from(programmesAgenda)
    .where(and(programmeVivant(organizationId), eq(programmesAgenda.portee, portee)))
    .orderBy(asc(programmesAgenda.nom));
}

/** Les programmes de la Présidente à qui tient son agenda ; les semaines types aussi à qui gère le planning de tous. */
export const tientProgrammes = (acteur: ActeurAgenda, portee: PorteeProgramme): boolean => acteur.tient || (portee === "equipe" && acteur.gereEquipe);

function exigerProgrammes(acteur: ActeurAgenda, portee: PorteeProgramme) {
  if (!tientProgrammes(acteur, portee)) throw new Error("Votre rôle ne permet pas de modifier ces programmes.");
}

export async function enregistrerProgrammePour(
  organizationId: string,
  acteur: ActeurAgenda,
  s: { id?: string; version?: number; nom: string; portee: PorteeProgramme; lignes: LigneProgramme[] },
): Promise<string> {
  exigerProgrammes(acteur, s.portee);
  const nom = s.nom.trim().slice(0, 80);
  if (nom.length < 2) throw new Error("Donnez un nom au programme.");
  if (!s.id) {
    const id = newId();
    await db.insert(programmesAgenda).values({ id, organizationId, nom, portee: s.portee, lignes: s.lignes, creeParUserId: acteur.userId });
    await tracerPour(organizationId, acteur.userId, { action: "agenda.programme.creer", entite: "programme", entiteId: id, apres: { nom, portee: s.portee, lignes: s.lignes.length } });
    return id;
  }
  const [r] = await db
    .update(programmesAgenda)
    .set({ nom, lignes: s.lignes, updatedAt: new Date(), version: sql`${programmesAgenda.version} + 1` })
    // La portée ne change pas : un programme de la Présidente ne devient pas la semaine d'un collaborateur.
    .where(and(programmeVivant(organizationId), eq(programmesAgenda.id, s.id), eq(programmesAgenda.portee, s.portee), eq(programmesAgenda.version, s.version ?? 0)))
    .returning({ id: programmesAgenda.id });
  if (!r) throw new Error("Ce programme a changé entre-temps. Rechargez la page avant de continuer.");
  await tracerPour(organizationId, acteur.userId, { action: "agenda.programme.modifier", entite: "programme", entiteId: r.id, apres: { nom, lignes: s.lignes.length } });
  return r.id;
}

export async function supprimerProgrammePour(organizationId: string, acteur: ActeurAgenda, id: string): Promise<void> {
  const [p] = await db.select().from(programmesAgenda).where(and(programmeVivant(organizationId), eq(programmesAgenda.id, id)));
  if (!p) throw new Error("Programme introuvable.");
  exigerProgrammes(acteur, p.portee as PorteeProgramme);
  const fuseau = await fuseauEntreprise(organizationId);
  const aujourdhui = jourLocal(new Date(), fuseau);
  const [suivi] = await db
    .select({ id: semainesTypes.id })
    .from(semainesTypes)
    .where(and(eq(semainesTypes.organizationId, organizationId), eq(semainesTypes.programmeId, id), isNull(semainesTypes.deletedAt), or(isNull(semainesTypes.fin), sql`${semainesTypes.fin} >= ${aujourdhui}`)))
    .limit(1);
  if (suivi) throw new Error("Quelqu'un suit encore cette semaine type. Retirez-la-lui d'abord.");
  await db.update(programmesAgenda).set({ deletedAt: new Date(), updatedAt: new Date(), version: p.version + 1 }).where(eq(programmesAgenda.id, id));
  await tracerPour(organizationId, acteur.userId, { action: "agenda.programme.supprimer", entite: "programme", entiteId: id, avant: { nom: p.nom } });
}

export interface EffetProgramme {
  poses: number;
  deja: number;
  /** Lignes sautées parce que la place est prise, décrites pour l'écran. */
  conflits: string[];
}

/** Pose les rendez-vous d'un programme sur ces semaines. Une place prise se garde ; rien ne se pose deux fois. */
export async function appliquerProgrammePour(organizationId: string, acteur: ActeurAgenda, programmeId: string, lundi: string, semaines: number, maintenant = new Date()): Promise<EffetProgramme> {
  exigerTenue(acteur);
  if (!jourReel(lundi) || jourSemaine(lundi) !== 1) throw new Error("Choisissez la première semaine.");
  if (!Number.isInteger(semaines) || semaines < 1 || semaines > SEMAINES_MAX) throw new Error(`Entre 1 et ${SEMAINES_MAX} semaines.`);
  const fuseau = await fuseauEntreprise(organizationId);
  const feries = await feriesSur(organizationId, lundi, ajouterJours(lundi, semaines * 7));
  const r = await db.transaction(async (tx) => {
    await verrouiller(tx, organizationId);
    const [p] = await tx.select().from(programmesAgenda).where(and(programmeVivant(organizationId), eq(programmesAgenda.id, programmeId), eq(programmesAgenda.portee, "direction")));
    if (!p) throw new Error("Programme introuvable.");
    const voulues = occurrences(p.lignes, lundi, semaines, fuseau, maintenant, feries);
    if (voulues.length === 0) throw new Error("Rien à poser : ces semaines sont passées ou fériées.");
    const posees = new Set(
      (await tx.select({ cle: evenementsAgenda.cleProgramme }).from(evenementsAgenda).where(and(eq(evenementsAgenda.organizationId, organizationId), eq(evenementsAgenda.programmeId, programmeId)))).map((x) => x.cle),
    );
    const prevus = await prevusApres(tx, organizationId, maintenant);
    const conflits: string[] = [];
    const nouveaux: (typeof evenementsAgenda.$inferInsert)[] = [];
    let deja = 0;
    for (const o of voulues) {
      if (posees.has(o.cleProgramme)) {
        deja++;
        continue;
      }
      const conflit = premierConflit(o, prevus);
      if (conflit) {
        conflits.push(`${o.ligne.titre}, ${quand(o, fuseau)} : place prise par « ${conflit.titre} »`);
        continue;
      }
      nouveaux.push({
        id: newId(),
        organizationId,
        titre: o.ligne.titre,
        genre: o.ligne.genre,
        // Le lien d'une ligne hybride se complète rendez-vous par rendez-vous.
        mode: o.ligne.mode,
        debut: o.debut,
        fin: o.fin,
        lieu: o.ligne.lieu,
        note: o.ligne.livrable ? `Attendu : ${o.ligne.livrable}` : null,
        programmeId,
        cleProgramme: o.cleProgramme,
        creeParUserId: acteur.userId,
      });
    }
    if (nouveaux.length > 0) await tx.insert(evenementsAgenda).values(nouveaux);
    return { nom: p.nom, poses: nouveaux.length, deja, conflits };
  });
  await tracerPour(organizationId, acteur.userId, { action: "agenda.programme.appliquer", entite: "programme", entiteId: programmeId, apres: { nom: r.nom, lundi, semaines, poses: r.poses, conflits: r.conflits.length } });
  return { poses: r.poses, deja: r.deja, conflits: r.conflits };
}

// ------------------------------------------------------ semaines types

export interface SemaineTypeSuivie {
  id: string;
  userId: string;
  nom: string;
  programmeId: string;
  programme: string;
  debut: string;
  fin: string | null;
}

/** Qui suit quelle semaine type, en cours ou à venir. */
export async function semainesTypesSuivies(organizationId: string, aujourdhui: string): Promise<SemaineTypeSuivie[]> {
  return db
    .select({ id: semainesTypes.id, userId: semainesTypes.userId, nom: users.fullName, programmeId: semainesTypes.programmeId, programme: programmesAgenda.nom, debut: semainesTypes.debut, fin: semainesTypes.fin })
    .from(semainesTypes)
    .innerJoin(users, eq(users.id, semainesTypes.userId))
    .innerJoin(programmesAgenda, eq(programmesAgenda.id, semainesTypes.programmeId))
    .where(and(eq(semainesTypes.organizationId, organizationId), isNull(semainesTypes.deletedAt), or(isNull(semainesTypes.fin), sql`${semainesTypes.fin} >= ${aujourdhui}`)))
    .orderBy(asc(users.fullName), asc(semainesTypes.debut));
}

const attribue = (acteur: ActeurAgenda, userId: string) => {
  if (userId !== acteur.userId && !acteur.gereEquipe && !acteur.tient) throw new Error("Votre rôle ne permet pas de modifier la semaine d'un autre membre.");
};

/** Attribue une semaine type. Celle qui courait s'arrête la veille : une seule à la fois. */
export async function attribuerSemaineTypePour(organizationId: string, acteur: ActeurAgenda, s: { userId: string; programmeId: string; debut: string; fin: string | null }): Promise<void> {
  attribue(acteur, s.userId);
  if (!jourReel(s.debut) || (s.fin !== null && !jourReel(s.fin))) throw new Error("Indiquez le premier jour.");
  if (s.fin !== null && s.fin < s.debut) throw new Error("La fin doit venir après le début.");
  const nom = await db.transaction(async (tx) => {
    const [m] = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.userId, s.userId), eq(memberships.status, "actif")))
      .for("update");
    if (!m) throw new Error("Cette personne n'a pas d'accès actif à l'entreprise.");
    const [p] = await tx.select({ nom: programmesAgenda.nom }).from(programmesAgenda).where(and(programmeVivant(organizationId), eq(programmesAgenda.id, s.programmeId), eq(programmesAgenda.portee, "equipe"))).for("share");
    if (!p) throw new Error("Semaine type introuvable.");
    const anciennes = await tx
      .select()
      .from(semainesTypes)
      .where(and(eq(semainesTypes.organizationId, organizationId), eq(semainesTypes.userId, s.userId), isNull(semainesTypes.deletedAt), or(isNull(semainesTypes.fin), sql`${semainesTypes.fin} >= ${s.debut}`)));
    for (const a of anciennes) {
      if (s.fin !== null && a.debut > s.fin) continue;
      await tx
        .update(semainesTypes)
        .set({ ...(a.debut >= s.debut ? { deletedAt: new Date() } : { fin: ajouterJours(s.debut, -1) }), updatedAt: new Date(), version: a.version + 1 })
        .where(eq(semainesTypes.id, a.id));
    }
    await tx.insert(semainesTypes).values({ id: newId(), organizationId, userId: s.userId, programmeId: s.programmeId, debut: s.debut, fin: s.fin, saisiParUserId: acteur.userId });
    return p.nom;
  });
  await tracerPour(organizationId, acteur.userId, { action: "planning.semaine_type.attribuer", entite: "planning", entiteId: s.userId, apres: { programme: nom, debut: s.debut, fin: s.fin } });
  if (s.userId !== acteur.userId) {
    await notifier(organizationId, [s.userId], { categorie: "planning", titre: `Votre semaine type : ${nom}`, corps: `Elle s'inscrit à votre planning à partir du ${titreJour(s.debut)}.`, lien: "/planning/moi?vue=semaine" });
  }
}

/** Arrête une semaine type à partir d'aujourd'hui ; les semaines passées gardent la leur. */
export async function arreterSemaineTypePour(organizationId: string, acteur: ActeurAgenda, id: string, maintenant = new Date()): Promise<void> {
  const aujourdhui = jourLocal(maintenant, await fuseauEntreprise(organizationId));
  const [s] = await db.select().from(semainesTypes).where(and(eq(semainesTypes.organizationId, organizationId), eq(semainesTypes.id, id), isNull(semainesTypes.deletedAt)));
  if (!s) throw new Error("Semaine type introuvable.");
  attribue(acteur, s.userId);
  await db
    .update(semainesTypes)
    .set({ ...(s.debut >= aujourdhui ? { deletedAt: maintenant } : { fin: ajouterJours(aujourdhui, -1) }), updatedAt: maintenant, version: s.version + 1 })
    .where(eq(semainesTypes.id, id));
  await tracerPour(organizationId, acteur.userId, { action: "planning.semaine_type.arreter", entite: "planning", entiteId: s.userId, avant: { programmeId: s.programmeId, debut: s.debut, fin: s.fin } });
}

export const libelleGenreMode = (e: { genre: string; mode: string }) => `${GENRES[e.genre as GenreEvenement]} · ${MODES[e.mode as ModeEvenement]}`;

import "server-only";

import { aliasedTable, and, asc, desc, eq, exists, ilike, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { after } from "next/server";

import { db } from "@/db";
import { memberships, roles, users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { estRolePdg } from "@/lib/droits/catalogue";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { newId } from "@/lib/ids";
import { moduleOuvert } from "@/lib/modules/garde";
import type { Transaction } from "@/lib/sequences";
import { urlSignee } from "@/lib/stockage";
import { comptesParDepartement } from "@/modules/besoins/requetes";
import { notifier } from "@/modules/communication/notifications";
import { modifierCourrierDans, supprimerCourrierDans, type SaisieCourrier } from "@/modules/documents/courriers";
import { courriers, type Courrier } from "@/modules/documents/schema";
import { services } from "@/modules/personnes/schema";
import { aujourdhuiPour } from "@/modules/reglement/requetes";

import {
  aExaminer,
  gestesCourrier,
  gestesExamen,
  MOTIF_RENVOI_MAX,
  peutReprendre,
  peutTraiter,
  PRIORITES,
  refusImputation,
  REPONSE_MAX,
  statutSoumis,
  voitCourrier,
  type ActeurCourrier,
  type ActionCourrier,
  type CanalEnvoi,
  type CourrierVu,
  type Priorite,
  type StatutCourrier,
  type StatutImputation,
} from "./regles";
import { envoisCourrier, etapesCourrier, imputationsCourrier } from "./schema";

/**
 * Courriers imputés et envoyés, côté base. L'entreprise en premier argument,
 * toujours ; les droits du geste se vérifient ici, sur l'acteur. Tout geste
 * verrouille la ligne du courrier : on n'impute pas ce qui se corrige.
 */

export { aujourdhuiPour };

const lien = (id: string) => `/courriers/${id}`;
const jour = (d: string) => d.split("-").reverse().join("/");
const INTROUVABLE = "Ce courrier n'existe plus.";
const CHANGE = "Ce courrier vient de changer : rechargez la page.";

const auteurs = aliasedTable(users, "auteurs");
const vises = aliasedTable(users, "vises");
const imputeurs = aliasedTable(users, "imputeurs");
const receveurs = aliasedTable(users, "receveurs");
const traitants = aliasedTable(users, "traitants");

export interface Imputation {
  id: string;
  courrierId: string;
  serviceId: string;
  departement: string;
  destinataireUserId: string | null;
  destinataire: string | null;
  instructions: string | null;
  delaiReponse: string | null;
  priorite: Priorite;
  statut: StatutImputation;
  imputeParUserId: string | null;
  imputePar: string | null;
  imputeLe: Date;
  recuPar: string | null;
  recuLe: Date | null;
  traitePar: string | null;
  traiteLe: Date | null;
  reponse: string | null;
  reponseCourrierId: string | null;
}

export async function imputationsDe(organizationId: string, courrierIds: readonly string[], executant: Transaction | typeof db = db): Promise<Imputation[]> {
  if (courrierIds.length === 0) return [];
  const i = imputationsCourrier;
  return executant
    .select({
      id: i.id,
      courrierId: i.courrierId,
      serviceId: i.serviceId,
      departement: services.libelle,
      destinataireUserId: i.destinataireUserId,
      destinataire: vises.fullName,
      instructions: i.instructions,
      delaiReponse: i.delaiReponse,
      priorite: i.priorite,
      statut: i.statut,
      imputeParUserId: i.imputeParUserId,
      imputePar: imputeurs.fullName,
      imputeLe: i.imputeLe,
      recuPar: receveurs.fullName,
      recuLe: i.recuLe,
      traitePar: traitants.fullName,
      traiteLe: i.traiteLe,
      reponse: i.reponse,
      reponseCourrierId: i.reponseCourrierId,
    })
    .from(i)
    .innerJoin(services, eq(services.id, i.serviceId))
    .leftJoin(vises, eq(vises.id, i.destinataireUserId))
    .leftJoin(imputeurs, eq(imputeurs.id, i.imputeParUserId))
    .leftJoin(receveurs, eq(receveurs.id, i.recuParUserId))
    .leftJoin(traitants, eq(traitants.id, i.traiteParUserId))
    .where(and(eq(i.organizationId, organizationId), inArray(i.courrierId, [...courrierIds]), isNull(i.deletedAt)))
    .orderBy(asc(i.imputeLe), asc(services.libelle));
}

/** Le courrier d'une imputation, pour y répondre depuis son identifiant. */
export async function courrierDImputation(organizationId: string, imputationId: string): Promise<string | null> {
  const i = imputationsCourrier;
  const [l] = await db.select({ id: i.courrierId }).from(i).where(and(eq(i.organizationId, organizationId), eq(i.id, imputationId), isNull(i.deletedAt)));
  return l?.id ?? null;
}

export interface LigneCourriers {
  id: string;
  numero: string;
  dateCourrier: string;
  objet: string;
  destinataire: string | null;
  confidentiel: boolean;
  importe: boolean;
  auteurId: string | null;
  auteur: string | null;
  envoye: boolean;
  remisEnReponse: boolean;
  statut: StatutCourrier;
  aCorriger: boolean;
  imputations: Imputation[];
}

// « courriers.id » en toutes lettres : hors jointure, Drizzle n'écrit que « id », qui désignerait la table intérieure.
const envoyeSql = sql<boolean>`exists (select 1 from envois_courrier e where e.courrier_id = courriers.id and e.statut = 'envoye')`;
const remisSql = sql<boolean>`exists (select 1 from imputations_courrier r where r.reponse_courrier_id = courriers.id and r.deleted_at is null)`;

async function lister(organizationId: string, condition: SQL | undefined, recherche = "", limite = 300): Promise<LigneCourriers[]> {
  const mots = recherche.trim().slice(0, 100);
  const motif = `%${mots.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const lignes = await db
    .select({
      id: courriers.id,
      numero: courriers.numero,
      dateCourrier: courriers.dateCourrier,
      objet: courriers.objet,
      destinataire: courriers.destinataire,
      confidentiel: courriers.confidentiel,
      importe: sql<boolean>`${courriers.originalChemin} is not null`,
      auteurId: courriers.redigeParUserId,
      auteur: auteurs.fullName,
      envoye: envoyeSql,
      remisEnReponse: remisSql,
      statut: courriers.statut,
      aCorriger: sql<boolean>`${courriers.motifRenvoi} is not null`,
    })
    .from(courriers)
    .leftJoin(auteurs, eq(auteurs.id, courriers.redigeParUserId))
    .where(
      and(
        eq(courriers.organizationId, organizationId),
        isNull(courriers.deletedAt),
        condition,
        mots ? or(ilike(courriers.numero, motif), ilike(courriers.objet, motif), ilike(courriers.destinataire, motif), ilike(auteurs.fullName, motif)) : undefined,
      ),
    )
    .orderBy(desc(courriers.createdAt))
    .limit(limite);
  const imputations = await imputationsDe(organizationId, lignes.map((l) => l.id));
  return lignes.map((l) => ({ ...l, imputations: imputations.filter((i) => i.courrierId === l.id) }));
}

export const mesCourriers = (organizationId: string, userId: string, recherche = "") => lister(organizationId, eq(courriers.redigeParUserId, userId), recherche);

/** Tous ceux que l'acteur peut lire à ce titre ; un confidentiel n'y paraît qu'au propriétaire, à son auteur et à qui l'a examiné. */
export const tousLesCourriers = (organizationId: string, a: ActeurCourrier, recherche = "") =>
  lister(
    organizationId,
    a.estProprietaire ? undefined : or(eq(courriers.confidentiel, false), eq(courriers.redigeParUserId, a.userId), eq(courriers.verifieParUserId, a.userId), eq(courriers.valideParUserId, a.userId)),
    recherche,
  );

/** Ce qui attend un regard que ce compte peut porter, et ce qu'il a déjà décidé. */
export async function courriersAExaminer(organizationId: string, a: ActeurCourrier): Promise<{ aVerifier: LigneCourriers[]; aValider: LigneCourriers[]; decides: LigneCourriers[] }> {
  if (!a.verifier && !a.valider) return { aVerifier: [], aValider: [], decides: [] };
  const [aVerifier, aValider, decides] = await Promise.all([
    lister(organizationId, eq(courriers.statut, "a_verifier")),
    lister(organizationId, a.valider ? eq(courriers.statut, "a_valider") : and(eq(courriers.statut, "a_valider"), eq(courriers.verifieParUserId, a.userId))),
    lister(organizationId, and(eq(courriers.statut, "valide"), or(eq(courriers.verifieParUserId, a.userId), eq(courriers.valideParUserId, a.userId))), "", 30),
  ]);
  return { aVerifier, aValider, decides };
}

/** Combien attendent SA décision. */
export async function nombreAExaminer(organizationId: string, a: ActeurCourrier): Promise<number> {
  const statuts: StatutCourrier[] = [...(a.verifier ? (["a_verifier"] as const) : []), ...(a.valider ? (["a_valider"] as const) : [])];
  if (statuts.length === 0) return 0;
  return db.$count(courriers, and(eq(courriers.organizationId, organizationId), isNull(courriers.deletedAt), inArray(courriers.statut, statuts), a.estPdg || a.estProprietaire ? undefined : or(isNull(courriers.redigeParUserId), ne(courriers.redigeParUserId, a.userId))));
}

/** La file de ses départements : ce qui lui est adressé, plus ancien non traité inclus. */
export async function courriersRecus(organizationId: string, a: ActeurCourrier, recherche = ""): Promise<LigneCourriers[]> {
  const i = imputationsCourrier;
  const pour = or(
    eq(i.destinataireUserId, a.userId),
    a.serviceIds.length > 0 ? and(inArray(i.serviceId, [...a.serviceIds]), or(eq(courriers.confidentiel, false), isNull(i.destinataireUserId))) : undefined,
  );
  const lignes = await lister(organizationId, exists(db.select({ un: sql`1` }).from(i).where(and(eq(i.courrierId, courriers.id), isNull(i.deletedAt), pour))), recherche);
  // Un courrier imputé à trois départements ne montre à chacun que sa propre ligne.
  return lignes.map((l) => ({ ...l, imputations: l.imputations.filter((x) => x.destinataireUserId === a.userId || a.serviceIds.includes(x.serviceId)) }));
}

/** Combien attendent encore un accusé de réception de sa part. */
export async function nombreARecevoir(organizationId: string, a: ActeurCourrier): Promise<number> {
  const recus = await courriersRecus(organizationId, a);
  return recus.filter((c) => c.auteurId !== a.userId && c.imputations.some((i) => i.statut === "impute")).length;
}

export interface Envoi {
  id: string;
  canal: CanalEnvoi;
  destinataire: string;
  statut: "envoye" | "echec";
  raison: string | null;
  par: string | null;
  le: Date;
}

export interface FicheCourrier {
  courrier: Courrier;
  auteur: string | null;
  imputations: Imputation[];
  envois: Envoi[];
  /** Le courrier auquel celui-ci répond, et s'il a été remis. */
  repondA: { id: string; numero: string; objet: string; auteurId: string | null } | null;
  remisEnReponse: boolean;
  transmis: boolean;
  /** L'examen, du plus ancien au plus récent. */
  etapes: Etape[];
}

export interface Etape {
  id: string;
  action: ActionCourrier;
  par: string | null;
  commentaire: string | null;
  le: Date;
}

const actif = (organizationId: string, id: string) => and(eq(courriers.organizationId, organizationId), eq(courriers.id, id), isNull(courriers.deletedAt));

export async function ficheDe(organizationId: string, id: string): Promise<FicheCourrier | null> {
  const [l] = await db.select({ courrier: courriers, auteur: auteurs.fullName, remis: remisSql }).from(courriers).leftJoin(auteurs, eq(auteurs.id, courriers.redigeParUserId)).where(actif(organizationId, id));
  if (!l) return null;
  const [imputations, envois, [repondA], etapes] = await Promise.all([
    imputationsDe(organizationId, [id]),
    db
      .select({ id: envoisCourrier.id, canal: envoisCourrier.canal, destinataire: envoisCourrier.destinataire, statut: envoisCourrier.statut, raison: envoisCourrier.raison, par: users.fullName, le: envoisCourrier.createdAt })
      .from(envoisCourrier)
      .leftJoin(users, eq(users.id, envoisCourrier.envoyeParUserId))
      .where(and(eq(envoisCourrier.organizationId, organizationId), eq(envoisCourrier.courrierId, id)))
      .orderBy(desc(envoisCourrier.createdAt)),
    l.courrier.enReponseA
      ? db.select({ id: courriers.id, numero: courriers.numero, objet: courriers.objet, auteurId: courriers.redigeParUserId }).from(courriers).where(actif(organizationId, l.courrier.enReponseA))
      : Promise.resolve([]),
    db
      .select({ id: etapesCourrier.id, action: etapesCourrier.action, par: users.fullName, commentaire: etapesCourrier.commentaire, le: etapesCourrier.createdAt })
      .from(etapesCourrier)
      .leftJoin(users, eq(users.id, etapesCourrier.userId))
      .where(and(eq(etapesCourrier.organizationId, organizationId), eq(etapesCourrier.courrierId, id)))
      .orderBy(asc(etapesCourrier.createdAt), asc(etapesCourrier.id)),
  ]);
  const transmis = imputations.length > 0 || envois.some((e) => e.statut === "envoye") || l.remis;
  return { courrier: l.courrier, auteur: l.auteur, imputations, envois, repondA: repondA ?? null, remisEnReponse: l.remis, transmis, etapes };
}

const vuDuCourrier = (c: Courrier): CourrierVu => ({
  auteurId: c.redigeParUserId,
  confidentiel: c.confidentiel,
  statut: c.statut,
  importe: c.originalChemin !== null,
  examinateurs: [c.verifieParUserId, c.valideParUserId],
});

/** Ce que les règles regardent d'une fiche, pour cet acteur. */
export function vuDe(a: ActeurCourrier, f: FicheCourrier, signataire = false): CourrierVu {
  return {
    ...vuDuCourrier(f.courrier),
    signataire,
    recuEnReponse: f.remisEnReponse && f.repondA?.auteurId === a.userId,
  };
}

export const voitFiche = (a: ActeurCourrier, f: FicheCourrier, signataire = false): boolean => voitCourrier(a, vuDe(a, f, signataire), f.imputations);

// ------------------------------------------------------------------ gestes

/** Verrouille le courrier et relit ce qui décide : auteur, confidentialité, transmission. */
async function verrouiller(tx: Transaction, organizationId: string, id: string) {
  const [c] = await tx.select().from(courriers).where(actif(organizationId, id)).for("update");
  if (!c) throw new Error(INTROUVABLE);
  const [t] = await tx.select({ envoye: envoyeSql, remis: remisSql }).from(courriers).where(eq(courriers.id, id));
  const imputations = await imputationsDe(organizationId, [id], tx);
  return { c, imputations, transmis: imputations.length > 0 || t.envoye || t.remis, vu: vuDuCourrier(c) };
}

/** Ce que l'écran et les actions répondent à qui veut transmettre trop tôt. */
export const PAS_VALIDE = "Ce courrier n'est pas encore validé : il ne s'imprime et ne se transmet qu'après.";
const FIGE = "Ce courrier est déjà transmis : il ne se modifie plus. Rédigez-en un nouveau.";

export async function modifierPour(organizationId: string, a: ActeurCourrier, id: string, saisie: SaisieCourrier): Promise<{ numero: string }> {
  return db.transaction(async (tx) => {
    const v = await verrouiller(tx, organizationId, id);
    if (v.transmis) throw new Error(FIGE);
    if (!gestesCourrier(a, v.vu, false).modifier) throw new Error(v.c.statut === "brouillon" ? "Seul son auteur corrige ce courrier." : v.c.statut === "valide" ? "Ce courrier est validé : reprenez-le pour le corriger." : "Ce courrier est en cours d'examen : reprenez-le pour le corriger.");
    const r = await modifierCourrierDans(tx, organizationId, id, saisie, a.userId);
    if (!r) throw new Error(INTROUVABLE);
    if (v.c.statut !== "brouillon") await noter(tx, organizationId, id, "corriger", a.userId);
    return r;
  });
}

const noter = (tx: Transaction, organizationId: string, courrierId: string, action: ActionCourrier, userId: string, commentaire: string | null = null) =>
  tx.insert(etapesCourrier).values({ id: newId(), organizationId, courrierId, action, userId, commentaire });

const passer = (tx: Transaction, organizationId: string, id: string, champs: Partial<typeof courriers.$inferInsert>) =>
  tx
    .update(courriers)
    .set({ ...champs, updatedAt: new Date(), version: sql`${courriers.version} + 1` })
    .where(and(eq(courriers.organizationId, organizationId), eq(courriers.id, id)));

/**
 * Qui examine les courriers. Vérifient ceux qui en ont la charge sans valider
 * eux-mêmes (l'assistant(e), pas le propriétaire qui a tous les droits).
 * Valident la PDG, ou à défaut tout détenteur du droit.
 */
export async function examinateursDe(organizationId: string): Promise<{ verificateurs: string[]; valideurs: string[] }> {
  const [verifient, valident, comptes] = await Promise.all([
    utilisateursAyantDroit(organizationId, "courrier.verifier"),
    utilisateursAyantDroit(organizationId, "courrier.valider"),
    db.select({ userId: memberships.userId, cle: roles.key }).from(memberships).innerJoin(roles, eq(roles.id, memberships.roleId)).where(and(eq(memberships.organizationId, organizationId), eq(memberships.status, "actif"))),
  ]);
  const pdg = new Set(comptes.filter((c) => estRolePdg(c.cle)).map((c) => c.userId));
  const laPdg = valident.filter((u) => pdg.has(u));
  return { verificateurs: verifient.filter((u) => !valident.includes(u)), valideurs: laPdg.length > 0 ? laPdg : valident };
}

const objetVisible = (c: Courrier) => (c.confidentiel ? "Confidentiel" : c.objet);

/** Prévient qui doit examiner le courrier à présent. */
const prevenirExamen = (organizationId: string, a: ActeurCourrier, c: Courrier, statut: StatutCourrier, x: { verificateurs: string[]; valideurs: string[] }) =>
  notifier(
    organizationId,
    (statut === "a_verifier" ? x.verificateurs : x.valideurs).filter((u) => u !== a.userId && u !== c.redigeParUserId),
    { categorie: "courrier", titre: statut === "a_verifier" ? `🔎 Courrier à vérifier : ${c.numero}` : `✍️ Courrier à valider : ${c.numero}`, corps: objetVisible(c), lien: lien(c.id) },
  );

/** Soumet un courrier à l'examen. Rend l'étape où il arrive. */
export async function soumettrePour(organizationId: string, a: ActeurCourrier, id: string): Promise<StatutCourrier> {
  const x = await examinateursDe(organizationId);
  const { c, statut } = await db.transaction(async (tx) => {
    const v = await verrouiller(tx, organizationId, id);
    if (v.c.statut !== "brouillon") throw new Error("Ce courrier est déjà soumis.");
    if (!gestesCourrier(a, v.vu, v.transmis).soumettre) throw new Error("Seul son auteur soumet ce courrier.");
    const statut = statutSoumis(a, v.c.redigeParUserId, x.verificateurs);
    await passer(tx, organizationId, id, {
      statut,
      motifRenvoi: null,
      verifieParUserId: null,
      verifieLe: null,
      ...(statut === "valide" ? { valideParUserId: a.userId, valideLe: new Date() } : { valideParUserId: null, valideLe: null }),
    });
    await noter(tx, organizationId, id, statut === "valide" ? "valider" : "soumettre", a.userId);
    return { c: v.c, statut };
  });
  await tracerPour(organizationId, a.userId, { action: "courrier.soumettre", entite: "courrier", entiteId: id, apres: { numero: c.numero, statut } });
  if (statut !== "valide") await prevenirExamen(organizationId, a, c, statut, x);
  return statut;
}

/** Décide d'un courrier soumis. `version` : on ne décide que de ce qu'on a lu. */
export async function examinerPour(organizationId: string, a: ActeurCourrier, id: string, d: { geste: "verifier" | "valider" | "renvoyer"; version: number; motif?: string }): Promise<StatutCourrier> {
  const motif = d.motif?.trim() ?? "";
  if (d.geste === "renvoyer" && !motif) throw new Error("Dites à l'auteur ce qu'il faut corriger.");
  if (motif.length > MOTIF_RENVOI_MAX) throw new Error(`Le motif dépasse ${MOTIF_RENVOI_MAX} caractères.`);
  const x = await examinateursDe(organizationId);
  const { c, statut } = await db.transaction(async (tx) => {
    const v = await verrouiller(tx, organizationId, id);
    if (!aExaminer(a, v.vu) || v.c.version !== d.version) throw new Error(CHANGE);
    if (!gestesExamen(a, v.vu)[d.geste]) throw new Error("Cette décision revient à une autre personne.");
    const maintenant = new Date();
    const statut: StatutCourrier = d.geste === "verifier" ? "a_valider" : d.geste === "valider" ? "valide" : "brouillon";
    await passer(tx, organizationId, id, {
      statut,
      ...(d.geste === "verifier" && { verifieParUserId: a.userId, verifieLe: maintenant }),
      ...(d.geste === "valider" && { valideParUserId: a.userId, valideLe: maintenant }),
      ...(d.geste === "renvoyer" && { motifRenvoi: motif, verifieParUserId: null, verifieLe: null }),
    });
    await noter(tx, organizationId, id, d.geste, a.userId, d.geste === "renvoyer" ? motif : null);
    return { c: v.c, statut };
  });
  await tracerPour(organizationId, a.userId, { action: `courrier.${d.geste}`, entite: "courrier", entiteId: id, avant: { statut: c.statut }, apres: { numero: c.numero, statut, ...(motif && { motif }) } });
  if (statut === "a_valider") await prevenirExamen(organizationId, a, c, statut, x);
  else if (c.redigeParUserId && c.redigeParUserId !== a.userId)
    await notifier(organizationId, [c.redigeParUserId], {
      categorie: "courrier",
      titre: statut === "valide" ? `✅ Courrier validé : ${c.numero}` : `↩️ Courrier à corriger : ${c.numero}`,
      corps: statut === "valide" ? "Vous pouvez l'imprimer et l'envoyer." : c.confidentiel ? "Confidentiel" : motif.slice(0, 200),
      lien: lien(id),
    });
  return statut;
}

/** Ramène au brouillon un courrier soumis ou validé, pour le corriger : l'examen repart au début. */
export async function reprendreCourrierPour(organizationId: string, a: ActeurCourrier, id: string): Promise<void> {
  const c = await db.transaction(async (tx) => {
    const v = await verrouiller(tx, organizationId, id);
    if (v.transmis) throw new Error(FIGE);
    if (!gestesCourrier(a, v.vu, false).reprendre) throw new Error("Seul son auteur reprend ce courrier.");
    await passer(tx, organizationId, id, { statut: "brouillon", motifRenvoi: null, verifieParUserId: null, verifieLe: null, valideParUserId: null, valideLe: null });
    await noter(tx, organizationId, id, "reprendre", a.userId);
    return v.c;
  });
  await tracerPour(organizationId, a.userId, { action: "courrier.reprendre", entite: "courrier", entiteId: id, avant: { statut: c.statut }, apres: { numero: c.numero, statut: "brouillon" } });
}

export async function retirerPour(organizationId: string, a: ActeurCourrier, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const v = await verrouiller(tx, organizationId, id);
    if (v.transmis) throw new Error("Ce courrier est déjà transmis : il ne se retire plus.");
    if (!gestesCourrier(a, v.vu, false).retirer) throw new Error("Seul son auteur retire ce courrier.");
    await supprimerCourrierDans(tx, organizationId, id, a.userId);
  });
}

/**
 * Les comptes à prévenir d'une imputation : la personne nommée, sinon le
 * département, sinon — personne n'y a de compte — qui impute le courrier de
 * l'entreprise. Un confidentiel ne va jamais à d'autres que ses destinataires.
 */
function aPrevenir(comptes: Map<string, Set<string>>, superviseurs: readonly string[], i: { serviceId: string; destinataireUserId: string | null }, confidentiel: boolean, auteurs: readonly (string | null)[]): string[] {
  const sauf = (u: string) => !auteurs.includes(u);
  if (i.destinataireUserId) return [i.destinataireUserId].filter(sauf);
  const membres = [...(comptes.get(i.serviceId) ?? [])].filter(sauf);
  return membres.length > 0 || confidentiel ? membres : superviseurs.filter(sauf);
}

export interface SaisieImputation {
  serviceIds: string[];
  destinataireUserId: string | null;
  instructions: string;
  delaiReponse: string;
  priorite: string;
}

/** Impute un courrier à un ou plusieurs départements, et les prévient. Rend leurs noms. */
export async function imputerPour(organizationId: string, a: ActeurCourrier, id: string, s: SaisieImputation): Promise<string[]> {
  const serviceIds = [...new Set(s.serviceIds)];
  const refus = refusImputation({ ...s, serviceIds }, await aujourdhuiPour(organizationId));
  if (refus) throw new Error(refus);
  const [connus, comptes, superviseurs] = await Promise.all([
    db
      .select({ id: services.id, libelle: services.libelle })
      .from(services)
      .where(and(eq(services.organizationId, organizationId), inArray(services.id, serviceIds), eq(services.actif, true), isNull(services.deletedAt))),
    comptesParDepartement(organizationId),
    utilisateursAyantDroit(organizationId, "courrier.imputer"),
  ]);
  const noms = new Map(connus.map((x) => [x.id, x.libelle]));
  if (noms.size !== serviceIds.length) throw new Error("Un département choisi n'existe plus : rechargez la page.");
  if (s.destinataireUserId) {
    if (serviceIds.length > 1) throw new Error("« À l'attention de » se choisit pour un seul département.");
    if (!comptes.get(serviceIds[0])?.has(s.destinataireUserId)) throw new Error("La personne choisie n'est pas de ce département.");
  }

  const c = await db.transaction(async (tx) => {
    const v = await verrouiller(tx, organizationId, id);
    if (!gestesCourrier(a, { ...v.vu, statut: "valide" }, v.transmis).imputer) throw new Error("Vous ne pouvez pas imputer ce courrier.");
    if (!gestesCourrier(a, v.vu, v.transmis).imputer) throw new Error(PAS_VALIDE);
    const deja = v.imputations.find((i) => noms.has(i.serviceId));
    if (deja) throw new Error(`Ce courrier est déjà imputé à : ${deja.departement}.`);
    for (const serviceId of serviceIds) {
      const eux = aPrevenir(comptes, superviseurs, { serviceId, destinataireUserId: s.destinataireUserId }, v.c.confidentiel, [v.c.redigeParUserId, a.userId]);
      if (v.c.confidentiel && eux.length === 0) throw new Error(`Personne d'autre n'a de compte dans « ${noms.get(serviceId)} » : un courrier confidentiel n'y serait lu par personne.`);
    }
    await tx.insert(imputationsCourrier).values(
      serviceIds.map((serviceId) => ({
        id: newId(),
        organizationId,
        courrierId: id,
        serviceId,
        destinataireUserId: s.destinataireUserId,
        instructions: s.instructions.trim() || null,
        delaiReponse: s.delaiReponse || null,
        priorite: s.priorite as Priorite,
        imputeParUserId: a.userId,
      })),
    );
    return v.c;
  });

  await tracerPour(organizationId, a.userId, { action: "courrier.imputer", entite: "courrier", entiteId: id, apres: { numero: c.numero, departements: [...noms.values()], delai: s.delaiReponse || null, priorite: s.priorite } });
  await Promise.all(
    serviceIds.map((serviceId) =>
      notifier(organizationId, aPrevenir(comptes, superviseurs, { serviceId, destinataireUserId: s.destinataireUserId }, c.confidentiel, [c.redigeParUserId, a.userId]), {
        categorie: "courrier",
        titre: `${s.priorite === "normale" ? "📨" : `🔴 ${PRIORITES[s.priorite as Priorite]} ·`} Courrier pour ${noms.get(serviceId)} : ${c.numero}`,
        corps: `${c.confidentiel ? "Confidentiel" : c.objet}${s.delaiReponse ? ` · réponse attendue le ${jour(s.delaiReponse)}` : ""}`,
        lien: lien(id),
      }),
    ),
  );
  return serviceIds.map((x) => noms.get(x)!);
}

/** Relit une imputation sous verrou, avec son courrier. */
async function tenir(tx: Transaction, organizationId: string, imputationId: string) {
  const [l] = await tx
    .select({ courrierId: imputationsCourrier.courrierId })
    .from(imputationsCourrier)
    .where(and(eq(imputationsCourrier.organizationId, organizationId), eq(imputationsCourrier.id, imputationId), isNull(imputationsCourrier.deletedAt)));
  if (!l) throw new Error(CHANGE);
  const v = await verrouiller(tx, organizationId, l.courrierId);
  const i = v.imputations.find((x) => x.id === imputationId);
  if (!i) throw new Error(CHANGE);
  return { ...v, i };
}

const ecrire = (tx: Transaction, organizationId: string, id: string, champs: Partial<typeof imputationsCourrier.$inferInsert>) =>
  tx
    .update(imputationsCourrier)
    .set({ ...champs, updatedAt: new Date(), version: sql`${imputationsCourrier.version} + 1` })
    .where(and(eq(imputationsCourrier.organizationId, organizationId), eq(imputationsCourrier.id, id)));

const PAS_CONCERNE = "Ce courrier s'adresse à un autre département, ou il est déjà traité.";

/** Prévient l'auteur du courrier et qui l'a imputé, sauf celui qui agit. */
const prevenirAuteurs = (organizationId: string, a: ActeurCourrier, c: Courrier, i: Imputation, n: { titre: string; corps: string | null; lien?: string }) =>
  notifier(
    organizationId,
    [...new Set([c.redigeParUserId, i.imputeParUserId])].filter((u): u is string => u !== null && u !== a.userId),
    { categorie: "courrier", lien: lien(c.id), ...n },
  );

export async function accuserPour(organizationId: string, a: ActeurCourrier, imputationId: string): Promise<void> {
  const { c, i } = await db.transaction(async (tx) => {
    const t = await tenir(tx, organizationId, imputationId);
    if (!peutTraiter(a, t.vu, t.i)) throw new Error(PAS_CONCERNE);
    if (t.i.statut !== "impute") throw new Error("Ce courrier est déjà reçu.");
    await ecrire(tx, organizationId, imputationId, { statut: "recu", recuLe: new Date(), recuParUserId: a.userId });
    return t;
  });
  await tracerPour(organizationId, a.userId, { action: "courrier.accuser", entite: "courrier", entiteId: c.id, apres: { departement: i.departement } });
  await prevenirAuteurs(organizationId, a, c, i, { titre: `📬 ${c.numero} reçu par ${i.departement}`, corps: c.confidentiel ? null : c.objet });
}

/** Répond et clôt. Traiter vaut accusé de réception. `reponseCourrierId` : la réponse est elle-même un courrier. */
export async function traiterPour(organizationId: string, a: ActeurCourrier, imputationId: string, r: { reponse: string; reponseCourrierId?: string | null }): Promise<void> {
  const reponse = r.reponse.trim();
  if (!reponse && !r.reponseCourrierId) throw new Error("Écrivez votre réponse, ou ce qui a été fait.");
  if (reponse.length > REPONSE_MAX) throw new Error(`La réponse dépasse ${REPONSE_MAX} caractères.`);
  const { c, i } = await db.transaction(async (tx) => {
    const t = await tenir(tx, organizationId, imputationId);
    if (!peutTraiter(a, t.vu, t.i)) throw new Error(PAS_CONCERNE);
    if (r.reponseCourrierId) {
      const [rep] = await tx.select().from(courriers).where(actif(organizationId, r.reponseCourrierId)).for("update");
      if (!rep || rep.enReponseA !== t.c.id || (rep.redigeParUserId !== a.userId && !a.estProprietaire)) throw new Error("Ce courrier n'est pas votre réponse.");
      if (rep.statut !== "valide") throw new Error(PAS_VALIDE);
    }
    const maintenant = new Date();
    await ecrire(tx, organizationId, imputationId, {
      statut: "traite",
      traiteLe: maintenant,
      traiteParUserId: a.userId,
      reponse: reponse || null,
      reponseCourrierId: r.reponseCourrierId ?? null,
      ...(t.i.statut === "impute" && { recuLe: maintenant, recuParUserId: a.userId }),
    });
    return t;
  });
  await tracerPour(organizationId, a.userId, { action: "courrier.traiter", entite: "courrier", entiteId: c.id, apres: { departement: i.departement, reponseCourrierId: r.reponseCourrierId ?? null } });
  await prevenirAuteurs(organizationId, a, c, i, {
    titre: `✅ ${c.numero} : réponse de ${i.departement}`,
    corps: c.confidentiel ? "Confidentiel" : reponse.slice(0, 200) || "Une réponse par courrier vous attend.",
  });
}

/** Passe le courrier au bon département. Il y repart à zéro. */
export async function reorienterPour(organizationId: string, a: ActeurCourrier, imputationId: string, serviceId: string): Promise<string> {
  const [[s], comptes, superviseurs] = await Promise.all([
    db
      .select({ libelle: services.libelle })
      .from(services)
      .where(and(eq(services.organizationId, organizationId), eq(services.id, serviceId), eq(services.actif, true), isNull(services.deletedAt))),
    comptesParDepartement(organizationId),
    utilisateursAyantDroit(organizationId, "courrier.imputer"),
  ]);
  if (!s) throw new Error("Département introuvable.");
  const { c, i, eux } = await db.transaction(async (tx) => {
    const t = await tenir(tx, organizationId, imputationId);
    if (!peutTraiter(a, t.vu, t.i)) throw new Error(PAS_CONCERNE);
    if (t.imputations.some((x) => x.serviceId === serviceId)) throw new Error(`Ce courrier est déjà imputé à : ${s.libelle}.`);
    const eux = aPrevenir(comptes, superviseurs, { serviceId, destinataireUserId: null }, t.c.confidentiel, [t.c.redigeParUserId, a.userId]);
    if (t.c.confidentiel && eux.length === 0) throw new Error(`Personne d'autre n'a de compte dans « ${s.libelle} ».`);
    await ecrire(tx, organizationId, imputationId, { serviceId, destinataireUserId: null, statut: "impute", recuLe: null, recuParUserId: null, imputeLe: new Date(), derniereRelanceLe: null });
    return { ...t, eux };
  });
  await tracerPour(organizationId, a.userId, { action: "courrier.reorienter", entite: "courrier", entiteId: c.id, avant: { departement: i.departement }, apres: { departement: s.libelle } });
  await notifier(organizationId, eux, { categorie: "courrier", titre: `📨 Courrier réorienté vers ${s.libelle} : ${c.numero}`, corps: c.confidentiel ? "Confidentiel" : c.objet, lien: lien(c.id) });
  await prevenirAuteurs(organizationId, a, c, i, { titre: `↪️ ${c.numero} transmis à ${s.libelle}`, corps: `Réorienté par ${i.departement}.` });
  return s.libelle;
}

/** Reprend une imputation que personne n'a encore reçue. */
export async function reprendrePour(organizationId: string, a: ActeurCourrier, imputationId: string): Promise<void> {
  const { c, i } = await db.transaction(async (tx) => {
    const t = await tenir(tx, organizationId, imputationId);
    if (!peutReprendre(a, t.vu, t.i)) throw new Error("Le département a déjà reçu ce courrier : l'imputation ne se reprend plus.");
    await ecrire(tx, organizationId, imputationId, { deletedAt: new Date() });
    return t;
  });
  await tracerPour(organizationId, a.userId, { action: "courrier.imputation.reprendre", entite: "courrier", entiteId: c.id, avant: { departement: i.departement } });
}

/** Consigne un envoi à l'extérieur, réussi ou non. */
export async function consignerEnvoi(organizationId: string, userId: string, courrierId: string, e: { canal: CanalEnvoi; destinataire: string; statut: "envoye" | "echec"; raison: string | null }): Promise<void> {
  await db.insert(envoisCourrier).values({ id: newId(), organizationId, courrierId, envoyeParUserId: userId, ...e });
  await tracerPour(organizationId, userId, { action: "courrier.envoyer", entite: "courrier", entiteId: courrierId, apres: e });
}

/** URL signée du fichier importé, demandée au clic ; l'appelant a vérifié le droit de lire. */
export async function urlOriginal(organizationId: string, userId: string, c: Courrier): Promise<string | null> {
  if (!c.originalChemin) return null;
  const url = await urlSignee(c.originalChemin, 120);
  if (url) await tracerPour(organizationId, userId, { action: "courrier.original.ouvrir", entite: "courrier", entiteId: c.id });
  return url;
}

/** Les comptes de chaque département, pour « À l'attention de ». */
export async function personnesParDepartement(organizationId: string): Promise<{ serviceId: string; userId: string; nom: string }[]> {
  const comptes = await comptesParDepartement(organizationId);
  const ids = [...new Set([...comptes.values()].flatMap((s) => [...s]))];
  if (ids.length === 0) return [];
  const noms = new Map((await db.select({ id: users.id, nom: users.fullName }).from(users).where(inArray(users.id, ids))).map((u) => [u.id, u.nom]));
  return [...comptes].flatMap(([serviceId, eux]) => [...eux].map((userId) => ({ serviceId, userId, nom: noms.get(userId) ?? "" }))).sort((x, y) => x.nom.localeCompare(y.nom, "fr"));
}

// ---------------------------------------------------------------- relances

/** Une relance par jour au plus : la cloche ne doit pas devenir un bruit. */
const RELANCE_MIN_MS = 20 * 60 * 60_000;

export async function relancerCourriersPour(organizationId: string, maintenant = new Date()): Promise<number> {
  const i = imputationsCourrier;
  const aujourdhui = await aujourdhuiPour(organizationId, maintenant);
  const enRetard = await db
    .select({ i, c: courriers })
    .from(i)
    .innerJoin(courriers, and(eq(courriers.id, i.courrierId), isNull(courriers.deletedAt)))
    .where(
      and(
        eq(i.organizationId, organizationId),
        isNull(i.deletedAt),
        ne(i.statut, "traite"),
        lt(i.delaiReponse, aujourdhui),
        or(isNull(i.derniereRelanceLe), lt(i.derniereRelanceLe, new Date(maintenant.getTime() - RELANCE_MIN_MS))),
      ),
    )
    .limit(300);
  if (enRetard.length === 0) return 0;
  const [comptes, superviseurs] = await Promise.all([comptesParDepartement(organizationId), utilisateursAyantDroit(organizationId, "courrier.imputer")]);
  for (const l of enRetard) {
    await db.update(i).set({ derniereRelanceLe: maintenant }).where(eq(i.id, l.i.id));
    const eux = new Set([...aPrevenir(comptes, superviseurs, l.i, l.c.confidentiel, [l.c.redigeParUserId]), ...(l.i.imputeParUserId ? [l.i.imputeParUserId] : [])]);
    await notifier(organizationId, [...eux], {
      categorie: "courrier",
      titre: `⏰ Courrier sans réponse : ${l.c.numero}`,
      corps: `${l.c.confidentiel ? "Confidentiel" : l.c.objet} · réponse attendue le ${jour(l.i.delaiReponse!)}`,
      lien: lien(l.c.id),
    });
  }
  return enRetard.length;
}

const PAS_RELANCE_MS = 60 * 60_000;
const verifiees = new Map<string, number>();

/** Relances APRÈS la réponse, au plus une vérification par heure et par processus. */
export function relancerCourriersApresReponse(organizationId: string | null): void {
  if (!organizationId || !moduleOuvert("courrier")) return;
  const maintenant = Date.now();
  if (maintenant - (verifiees.get(organizationId) ?? 0) < PAS_RELANCE_MS) return;
  verifiees.set(organizationId, maintenant);
  after(() => relancerCourriersPour(organizationId).catch((erreur) => console.error("Relances des courriers imputés", erreur)));
}

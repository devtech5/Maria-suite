import "server-only";

import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs, users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { fmt, fmtDateIso } from "@/lib/format";
import { newId } from "@/lib/ids";
import { symboleCourt } from "@/lib/reglages";
import { prochainNumero, type Transaction } from "@/lib/sequences";
import { notifier, notifierDetenteurs } from "@/modules/communication/notifications";
import { attribuerDans, ligneActive } from "@/modules/perdiem/requetes";
import { attributionsPerdiem, baremesPerdiem } from "@/modules/perdiem/schema";
import { employees, services } from "@/modules/personnes/schema";
import { demanderBonDans } from "@/modules/tresorerie/creation";
import { refusPlafond } from "@/modules/tresorerie/plafonds";
import { bonsCaisse, comptesTresorerie } from "@/modules/tresorerie/schema";

import {
  MOTIF_OBLIGATOIRE,
  emetPour,
  gestesOrdre,
  montantsOrdre,
  statutApres,
  voitOrdre,
  type ActeurOrdre,
  type ActionOrdre,
  type OrdreExamine,
  type SaisieOrdre,
  type StatutOrdre,
} from "./regles";
import { etapesOrdreMission, missionnairesOrdre, ordresMission } from "./schema";

export type OrdreMission = typeof ordresMission.$inferSelect;

// -------------------------------------------------------- départements

/** Département de la fiche liée au compte, et s'il émet des ordres de mission. */
export async function departementEmetteur(organizationId: string, userId: string): Promise<{ id: string; libelle: string; emetteur: boolean } | null> {
  const [s] = await db
    .select({ id: services.id, libelle: services.libelle, emetteur: services.ordresMission })
    .from(employees)
    .innerJoin(services, and(eq(services.organizationId, employees.organizationId), eq(services.libelle, employees.service)))
    .where(and(eq(employees.organizationId, organizationId), eq(employees.userId, userId), isNull(employees.deletedAt)))
    .orderBy(desc(employees.debut))
    .limit(1);
  return s ?? null;
}

export async function departements(organizationId: string): Promise<{ id: string; libelle: string; emetteur: boolean }[]> {
  return db
    .select({ id: services.id, libelle: services.libelle, emetteur: services.ordresMission })
    .from(services)
    .where(and(eq(services.organizationId, organizationId), eq(services.actif, true), isNull(services.deletedAt)))
    .orderBy(asc(services.ordre), asc(services.libelle));
}

/** La direction choisit les départements qui émettent. Les ordres déjà ouverts suivent leur cours. */
export async function choisirDepartementsPour(organizationId: string, acteur: ActeurOrdre, emetteurs: readonly string[]): Promise<void> {
  if (!acteur.valider) throw new Error("Seule la direction choisit les départements qui émettent.");
  const tous = await departements(organizationId);
  const choisis = new Set(emetteurs);
  await db.transaction(async (tx) => {
    for (const d of tous.filter((d) => d.emetteur !== choisis.has(d.id))) {
      await tx
        .update(services)
        .set({ ordresMission: !d.emetteur, updatedAt: new Date(), version: sql`${services.version} + 1` })
        .where(and(eq(services.organizationId, organizationId), eq(services.id, d.id)));
    }
  });
  const noms = (liste: typeof tous) => liste.map((d) => d.libelle).join(", ");
  await tracerPour(organizationId, acteur.userId, {
    action: "ordre_mission.departements",
    entite: "organisation",
    entiteId: organizationId,
    avant: { departements: noms(tous.filter((d) => d.emetteur)) },
    apres: { departements: noms(tous.filter((d) => choisis.has(d.id))) },
  });
}

// ------------------------------------------------------------- lecture

const vivant = (organizationId: string) => and(eq(ordresMission.organizationId, organizationId), isNull(ordresMission.deletedAt));

export interface Missionnaire {
  employeeId: string;
  nom: string;
  fonction: string | null;
  userId: string | null;
  perdiemId: string | null;
}

async function missionnairesDe(executant: Transaction | typeof db, organizationId: string, ordreIds: readonly string[]): Promise<Map<string, Missionnaire[]>> {
  const parOrdre = new Map<string, Missionnaire[]>(ordreIds.map((id) => [id, []]));
  if (ordreIds.length === 0) return parOrdre;
  const lignes = await executant
    .select({
      ordreId: missionnairesOrdre.ordreId,
      employeeId: missionnairesOrdre.employeeId,
      nom: missionnairesOrdre.nom,
      fonction: missionnairesOrdre.fonction,
      userId: employees.userId,
      perdiemId: missionnairesOrdre.perdiemId,
    })
    .from(missionnairesOrdre)
    .innerJoin(employees, eq(employees.id, missionnairesOrdre.employeeId))
    .where(and(eq(missionnairesOrdre.organizationId, organizationId), inArray(missionnairesOrdre.ordreId, [...ordreIds])))
    .orderBy(asc(missionnairesOrdre.rang));
  for (const { ordreId, ...m } of lignes) parOrdre.get(ordreId)!.push(m);
  return parOrdre;
}

/** L'ordre tel que les règles le regardent. */
export const examine = (o: OrdreMission, missionnaires: readonly Missionnaire[]): OrdreExamine => ({ ...o, missionnaires: missionnaires.map((m) => m.userId) });

export interface OrdreListe extends OrdreMission {
  missionnaires: Missionnaire[];
}

/** Les ordres que la personne peut lire, le départ le plus lointain en tête. */
export async function ordresDe(organizationId: string, acteur: ActeurOrdre): Promise<OrdreListe[]> {
  const ordres = await db.select().from(ordresMission).where(vivant(organizationId)).orderBy(desc(ordresMission.depart), desc(ordresMission.createdAt)).limit(1000);
  const partants = await missionnairesDe(db, organizationId, ordres.map((o) => o.id));
  return ordres.map((o) => ({ ...o, missionnaires: partants.get(o.id)! })).filter((o) => voitOrdre(acteur, examine(o, o.missionnaires)));
}

export interface EtapeVue {
  id: string;
  action: ActionOrdre | "corriger";
  nom: string;
  le: Date;
  total: number;
  commentaire: string | null;
}

export interface OrdreComplet {
  ordre: OrdreMission;
  missionnaires: Missionnaire[];
  etapes: EtapeVue[];
  /** Qui a soumis, révisé et validé : imprimé sur l'ordre. */
  noms: { soumis: string | null; revise: string | null; valide: string | null };
  /** Les pièces ouvertes par la comptabilité. */
  bon: { id: string; numero: string; statut: string; montant: number } | null;
  perdiems: { id: string; numero: string; statut: string; montant: number }[];
}

/** L'ordre entier, sans regarder qui le lit : l'appelant vérifie l'accès. */
export async function ordreComplet(organizationId: string, id: string): Promise<OrdreComplet | null> {
  const [ordre] = await db.select().from(ordresMission).where(and(vivant(organizationId), eq(ordresMission.id, id)));
  if (!ordre) return null;
  const missionnaires = (await missionnairesDe(db, organizationId, [id])).get(id)!;
  const perdiemIds = missionnaires.flatMap((m) => m.perdiemId ?? []);
  const [etapes, [bon], perdiems] = await Promise.all([
    db.select().from(etapesOrdreMission).where(and(eq(etapesOrdreMission.organizationId, organizationId), eq(etapesOrdreMission.ordreId, id))).orderBy(asc(etapesOrdreMission.createdAt), asc(etapesOrdreMission.id)),
    ordre.bonCaisseId
      ? db.select({ id: bonsCaisse.id, numero: bonsCaisse.numero, statut: bonsCaisse.statut, montant: bonsCaisse.montant }).from(bonsCaisse).where(and(eq(bonsCaisse.organizationId, organizationId), eq(bonsCaisse.id, ordre.bonCaisseId), isNull(bonsCaisse.deletedAt)))
      : [],
    perdiemIds.length > 0
      ? db
          .select({ id: attributionsPerdiem.id, numero: attributionsPerdiem.numero, statut: attributionsPerdiem.statut, montant: attributionsPerdiem.montantTotal })
          .from(attributionsPerdiem)
          .where(and(eq(attributionsPerdiem.organizationId, organizationId), inArray(attributionsPerdiem.id, perdiemIds), isNull(attributionsPerdiem.deletedAt)))
      : [],
  ]);
  const comptes = [...new Set([...etapes.map((e) => e.userId), ...[ordre.soumisParUserId, ordre.reviseParUserId, ordre.valideParUserId].filter((u) => u !== null)])];
  const noms = new Map(comptes.length === 0 ? [] : (await db.select({ id: users.id, nom: users.fullName }).from(users).where(inArray(users.id, comptes))).map((u) => [u.id, u.nom]));
  const nomDe = (u: string | null) => (u ? (noms.get(u) ?? "Compte supprimé") : null);
  return {
    ordre,
    missionnaires,
    etapes: etapes.map((e) => ({ id: e.id, action: e.action, nom: nomDe(e.userId)!, le: e.createdAt, total: e.total, commentaire: e.commentaire })),
    noms: { soumis: nomDe(ordre.soumisParUserId), revise: nomDe(ordre.reviseParUserId), valide: nomDe(ordre.valideParUserId) },
    bon: bon ?? null,
    perdiems,
  };
}

/** L'ordre, s'il regarde la personne. */
export async function ordrePour(organizationId: string, acteur: ActeurOrdre, id: string): Promise<OrdreComplet | null> {
  const complet = await ordreComplet(organizationId, id);
  return complet && voitOrdre(acteur, examine(complet.ordre, complet.missionnaires)) ? complet : null;
}

export interface ChoixOrdre {
  collaborateurs: { id: string; nom: string; poste: string }[];
  bareme: { id: string; libelle: string; montant: number }[];
}

/** Les listes du formulaire : collaborateurs en poste, lignes du barème. */
export async function choixOrdre(organizationId: string): Promise<ChoixOrdre> {
  const [collaborateurs, bareme] = await Promise.all([
    db
      .select({ id: employees.id, nom: employees.nom, poste: employees.poste })
      .from(employees)
      .where(and(eq(employees.organizationId, organizationId), eq(employees.actif, true), isNull(employees.deletedAt)))
      .orderBy(asc(employees.nom)),
    db
      .select({ id: baremesPerdiem.id, libelle: baremesPerdiem.libelle, montant: baremesPerdiem.montantJournalier })
      .from(baremesPerdiem)
      .where(and(eq(baremesPerdiem.organizationId, organizationId), eq(baremesPerdiem.actif, true), isNull(baremesPerdiem.deletedAt)))
      .orderBy(asc(baremesPerdiem.montantJournalier)),
  ]);
  return { collaborateurs, bareme };
}

/** Caisses d'où les frais peuvent sortir : jamais la banque. */
export async function caissesOuvertes(organizationId: string): Promise<{ id: string; nom: string }[]> {
  return db
    .select({ id: comptesTresorerie.id, nom: comptesTresorerie.nom })
    .from(comptesTresorerie)
    .where(and(eq(comptesTresorerie.organizationId, organizationId), eq(comptesTresorerie.actif, true), sql`${comptesTresorerie.nature} <> 'banque'`, isNull(comptesTresorerie.deletedAt)))
    .orderBy(asc(comptesTresorerie.nom));
}

// ------------------------------------------------------------- saisie

/** Ce que la saisie donne en base. Une ligne du barème déjà retenue garde son montant, même changée depuis. */
async function valeursDe(tx: Transaction, organizationId: string, s: SaisieOrdre, avant: OrdreMission | null) {
  const garde = avant && s.baremeId !== null && avant.baremeId === s.baremeId && avant.montantJournalier !== null;
  const ligne = garde ? { libelle: avant.baremeLibelle!, montant: avant.montantJournalier! } : await ligneActive(tx, organizationId, s.baremeId);
  if (s.baremeId && !ligne) throw new Error("Cette ligne n'est plus au barème : choisissez-en une autre.");
  const m = montantsOrdre({ depart: s.depart, retour: s.retour, montantJournalier: ligne?.montant ?? null, missionnaires: s.missionnaires.length, frais: s.frais });
  if (!Number.isSafeInteger(m.total)) throw new Error("Total trop élevé.");
  return {
    objet: s.objet,
    destination: s.destination,
    depart: s.depart,
    retour: s.retour,
    transport: s.transport,
    transportPrecision: s.transportPrecision,
    hebergement: s.hebergement,
    instructions: s.instructions,
    baremeId: s.baremeId,
    baremeLibelle: ligne?.libelle ?? null,
    montantJournalier: ligne?.montant ?? null,
    frais: s.frais,
    totalPerdiem: m.totalPerdiem,
    totalFrais: m.totalFrais,
    total: m.total,
  };
}

async function poserMissionnaires(tx: Transaction, organizationId: string, ordreId: string, fiches: readonly string[]): Promise<void> {
  const connues = await tx
    .select({ id: employees.id, nom: employees.nom, poste: employees.poste })
    .from(employees)
    .where(and(eq(employees.organizationId, organizationId), inArray(employees.id, [...fiches]), eq(employees.actif, true), isNull(employees.deletedAt)));
  if (connues.length !== fiches.length) throw new Error("Un missionnaire ne figure pas, ou plus, au Personnel.");
  const parId = new Map(connues.map((e) => [e.id, e]));
  await tx.delete(missionnairesOrdre).where(and(eq(missionnairesOrdre.organizationId, organizationId), eq(missionnairesOrdre.ordreId, ordreId)));
  await tx.insert(missionnairesOrdre).values(fiches.map((f, rang) => ({ id: newId(), organizationId, ordreId, employeeId: f, rang, nom: parId.get(f)!.nom, fonction: parId.get(f)!.poste })));
}

/** Ouvre un brouillon pour un département qui émet. */
export async function creerOrdrePour(organizationId: string, acteur: ActeurOrdre, serviceId: string, s: SaisieOrdre): Promise<{ id: string; version: number }> {
  if (!emetPour(acteur, serviceId)) throw new Error("Vous n'émettez pas d'ordre de mission pour ce département.");
  const id = newId();
  await db.transaction(async (tx) => {
    const [service] = await tx
      .select({ libelle: services.libelle, emetteur: services.ordresMission })
      .from(services)
      .where(and(eq(services.organizationId, organizationId), eq(services.id, serviceId), eq(services.actif, true), isNull(services.deletedAt)));
    if (!service) throw new Error("Département introuvable.");
    if (!service.emetteur) throw new Error("Ce département n'émet pas d'ordre de mission.");
    await tx.insert(ordresMission).values({ id, organizationId, serviceId, departement: service.libelle, creeParUserId: acteur.userId, ...(await valeursDe(tx, organizationId, s, null)) });
    await poserMissionnaires(tx, organizationId, id, s.missionnaires);
  });
  await tracerPour(organizationId, acteur.userId, { action: "ordre_mission.creer", entite: "ordre_mission", entiteId: id, apres: { objet: s.objet, destination: s.destination } });
  return { id, version: 1 };
}

/** Verrouille l'ordre et refuse une version dépassée : on ne valide que ce qu'on a lu. */
async function verrouiller(tx: Transaction, organizationId: string, acteur: ActeurOrdre, id: string, version: number): Promise<{ o: OrdreMission; missionnaires: Missionnaire[] }> {
  const [o] = await tx.select().from(ordresMission).where(and(vivant(organizationId), eq(ordresMission.id, id))).for("update");
  const missionnaires = o ? (await missionnairesDe(tx, organizationId, [id])).get(id)! : [];
  if (!o || !voitOrdre(acteur, examine(o, missionnaires))) throw new Error("Ordre de mission introuvable.");
  if (o.version !== version) throw new Error("Cet ordre de mission a changé entre-temps. Rechargez la page avant de continuer.");
  return { o, missionnaires };
}

/** Enregistre la saisie ; l'étape du circuit ne bouge pas. La correction d'un réviseur entre dans l'historique. */
export async function modifierOrdrePour(organizationId: string, acteur: ActeurOrdre, id: string, version: number, s: SaisieOrdre): Promise<{ id: string; version: number }> {
  const { avant, total } = await db.transaction(async (tx) => {
    const { o, missionnaires } = await verrouiller(tx, organizationId, acteur, id, version);
    const gestes = gestesOrdre(examine(o, missionnaires), acteur);
    if (!gestes.modifier && !gestes.corriger) throw new Error("Cet ordre de mission ne se modifie plus à cette étape.");
    const valeurs = await valeursDe(tx, organizationId, s, o);
    await tx.update(ordresMission).set({ ...valeurs, updatedAt: new Date(), version: version + 1 }).where(eq(ordresMission.id, id));
    await poserMissionnaires(tx, organizationId, id, s.missionnaires);
    if (gestes.corriger) await tx.insert(etapesOrdreMission).values({ id: newId(), organizationId, ordreId: id, action: "corriger", userId: acteur.userId, total: valeurs.total });
    return { avant: o, total: valeurs.total };
  });
  await tracerPour(organizationId, acteur.userId, {
    action: "ordre_mission.modifier",
    entite: "ordre_mission",
    entiteId: id,
    avant: { destination: avant.destination, depart: avant.depart, retour: avant.retour, total: avant.total },
    apres: { numero: avant.numero, destination: s.destination, depart: s.depart, retour: s.retour, total },
  });
  return { id, version: version + 1 };
}

export async function supprimerOrdrePour(organizationId: string, acteur: ActeurOrdre, id: string, version: number): Promise<void> {
  await db.transaction(async (tx) => {
    const { o, missionnaires } = await verrouiller(tx, organizationId, acteur, id, version);
    if (!gestesOrdre(examine(o, missionnaires), acteur).supprimer) throw new Error("Seul un brouillon jamais soumis se supprime.");
    await tx.update(ordresMission).set({ deletedAt: new Date(), updatedAt: new Date(), version: version + 1 }).where(eq(ordresMission.id, id));
  });
  await tracerPour(organizationId, acteur.userId, { action: "ordre_mission.supprimer", entite: "ordre_mission", entiteId: id });
}

// ------------------------------------------------------------- circuit

/**
 * Ouvre les pièces à payer : un perdiem par missionnaire, au montant validé,
 * et un bon de caisse pour les frais, remis au chef de mission. Le bon naît
 * approuvé : la direction vient de valider la somme, elle ne la revalide pas.
 */
async function ouvrirPaiement(tx: Transaction, organizationId: string, comptable: string, o: OrdreMission, missionnaires: readonly Missionnaire[], caisseId: string | null): Promise<string | null> {
  const motif = `Ordre de mission ${o.numero} — ${o.destination} : ${o.objet}`.slice(0, 480);
  if (o.montantJournalier) {
    const { jours } = montantsOrdre({ depart: o.depart, retour: o.retour, montantJournalier: o.montantJournalier, missionnaires: missionnaires.length, frais: o.frais });
    for (const m of missionnaires) {
      const { id, numero, montantTotal } = await attribuerDans(tx, organizationId, comptable, { employeeId: m.employeeId, baremeId: o.baremeId, jours, debut: o.depart, motif }, { libelle: o.baremeLibelle!, montant: o.montantJournalier });
      await tx.update(missionnairesOrdre).set({ perdiemId: id, updatedAt: new Date() }).where(and(eq(missionnairesOrdre.ordreId, o.id), eq(missionnairesOrdre.employeeId, m.employeeId)));
      await tx.insert(auditLogs).values({ id: newId(), organizationId, userId: comptable, action: "perdiem.attribuer", entityType: "attribution_perdiem", entityId: id, after: { numero, jours, montantTotal, ordre: o.numero } });
    }
  }
  if (o.totalFrais === 0) return null;
  if (!caisseId) throw new Error("Choisissez la caisse d'où sortent les frais.");
  const bon = await demanderBonDans(tx, organizationId, { caisseId, nature: "mission", montant: o.totalFrais, fiche: { employeId: missionnaires[0].employeeId }, motif }, o.soumisParUserId!);
  await tx.update(bonsCaisse).set({ statut: "approuve", approuveParUserId: o.valideParUserId, approuveLe: o.valideLe, updatedAt: new Date(), version: sql`${bonsCaisse.version} + 1` }).where(eq(bonsCaisse.id, bon.id));
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId: o.valideParUserId, action: "bon_caisse.approuver", entityType: "bon_caisse", entityId: bon.id, after: { numero: bon.numero, montant: o.totalFrais, ordre: o.numero } });
  return bon.id;
}

/** Fait avancer (ou reculer) l'ordre dans son circuit, et prévient qui prend la suite. */
export async function agirSurOrdrePour(
  organizationId: string,
  acteur: ActeurOrdre,
  id: string,
  version: number,
  action: ActionOrdre,
  options: { commentaire?: string | null; caisseId?: string | null } = {},
): Promise<void> {
  const mot = options.commentaire?.trim().slice(0, 1000) || null;
  if (MOTIF_OBLIGATOIRE.has(action) && (mot?.length ?? 0) < 3) throw new Error("Indiquez le motif : le département doit savoir pourquoi.");
  const { o, numero, missionnaires } = await db.transaction(async (tx) => {
    const lu = await verrouiller(tx, organizationId, acteur, id, version);
    if (!gestesOrdre(examine(lu.o, lu.missionnaires), acteur).actions.includes(action)) throw new Error("Cette opération ne vous est pas ouverte à cette étape.");
    if (action === "valider") {
      const refus = await refusPlafond(tx, organizationId, acteur, lu.o.total);
      if (refus) throw new Error(refus);
    }
    const maintenant = new Date();
    const annee = String(maintenant.getUTCFullYear());
    const attribue = lu.o.numero ?? (await prochainNumero(tx, organizationId, { cle: "ordre_mission", prefix: `OM-${annee}-`, padding: 5, periode: annee }));
    const visa: Partial<typeof ordresMission.$inferInsert> =
      action === "soumettre"
        ? { soumisParUserId: acteur.userId, soumisLe: maintenant, reviseParUserId: null, reviseLe: null, valideParUserId: null, valideLe: null }
        : action === "reviser"
          ? { reviseParUserId: acteur.userId, reviseLe: maintenant }
          : action === "valider"
            ? { valideParUserId: acteur.userId, valideLe: maintenant, ...(lu.o.statut === "soumis" ? { reviseParUserId: acteur.userId, reviseLe: maintenant } : {}) }
            : action === "regler"
              ? { regleParUserId: acteur.userId, regleLe: maintenant, bonCaisseId: await ouvrirPaiement(tx, organizationId, acteur.userId, lu.o, lu.missionnaires, options.caisseId ?? null) }
              : {};
    await tx
      .update(ordresMission)
      .set({ ...visa, numero: attribue, statut: statutApres(action), motif: MOTIF_OBLIGATOIRE.has(action) ? mot : null, updatedAt: maintenant, version: version + 1 })
      .where(eq(ordresMission.id, id));
    await tx.insert(etapesOrdreMission).values({ id: newId(), organizationId, ordreId: id, action, userId: acteur.userId, total: lu.o.total, commentaire: mot, createdAt: maintenant });
    return { ...lu, numero: attribue };
  });
  await tracerPour(organizationId, acteur.userId, { action: `ordre_mission.${action}`, entite: "ordre_mission", entiteId: id, avant: { statut: o.statut }, apres: { numero, statut: statutApres(action), total: o.total, commentaire: mot } });
  await prevenir(organizationId, acteur.userId, { ...o, numero }, missionnaires, action, mot);
}

async function prevenir(organizationId: string, auteur: string, o: OrdreMission, missionnaires: readonly Missionnaire[], action: ActionOrdre, mot: string | null): Promise<void> {
  const nom = `Ordre de mission ${o.numero}`;
  const quoi = `${o.departement} : ${o.destination}, du ${fmtDateIso(o.depart)} au ${fmtDateIso(o.retour)}. ${fmt(o.total)} ${symboleCourt()}.`;
  const base = { categorie: "ordre_mission", lien: `/ordres-mission/${o.id}` };
  const sauf = (ids: readonly (string | null)[]) => [...new Set(ids)].filter((u): u is string => u !== null && u !== auteur);
  const partants = missionnaires.map((m) => m.userId);
  const demandeurs = [o.creeParUserId, o.soumisParUserId];
  switch (action) {
    case "soumettre":
      return notifierDetenteurs(organizationId, "missions.ordre.reviser", { ...base, titre: `${nom} à réviser`, corps: quoi }, auteur);
    case "reviser":
      return notifierDetenteurs(organizationId, "missions.ordre.valider", { ...base, titre: `${nom} à valider`, corps: quoi }, auteur);
    case "valider":
      await notifierDetenteurs(organizationId, "missions.ordre.regler", { ...base, titre: `${nom} à mettre en paiement`, corps: quoi }, auteur);
      return notifier(organizationId, sauf([...demandeurs, ...partants]), { ...base, titre: `${nom} validé`, corps: `${o.destination}, du ${fmtDateIso(o.depart)} au ${fmtDateIso(o.retour)}.` });
    case "regler":
      return notifier(organizationId, sauf([...demandeurs, ...partants]), { ...base, titre: `${nom} mis en paiement`, corps: "La comptabilité a ouvert les perdiem et les frais de la mission." });
    default: {
      const issue = action === "rejeter" ? "rejeté" : action === "annuler" ? "annulé" : "à corriger";
      // Un ordre déjà validé avait prévenu ceux qui partent : ils apprennent aussi qu'ils ne partent plus.
      const aussi = o.statut === "valide" ? [...partants, o.valideParUserId] : [];
      return notifier(organizationId, sauf([...demandeurs, ...aussi]), { ...base, titre: `${nom} ${issue}`, corps: mot ?? "" });
    }
  }
}

/** Statuts encore en chemin : ce que la liste montre d'abord. */
export const EN_COURS: readonly StatutOrdre[] = ["brouillon", "a_corriger", "soumis", "revise", "valide"];

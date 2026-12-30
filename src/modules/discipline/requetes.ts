import "server-only";

import { aliasedTable, and, asc, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { dateLocale, nomApplication } from "@/lib/reglages";
import { newId } from "@/lib/ids";
import { parametre } from "@/lib/parametres";
import { prochainNumero } from "@/lib/sequences";
import { notifier } from "@/modules/communication/notifications";
import { employees } from "@/modules/personnes/schema";
import { ajouterJours, jourLocal } from "@/modules/presences/calcul";
import { feriesEntre, joursAbsenceImposee, leverAbsenceImposee, poserAbsenceImposee } from "@/modules/presences/creation";
import { conges } from "@/modules/presences/schema";
import { versionEnVigueur } from "@/modules/reglement/regles";
import { versionsDe } from "@/modules/reglement/requetes";

import {
  TEXTE_MAX,
  TEXTE_MIN,
  ajouterOuvrables,
  antecedentValable,
  estCategorie,
  estConcerne,
  estSanction,
  finReponse,
  formatNumero,
  peutConduire,
  peutEtreDecide,
  peutSignaler,
  prescritApres,
  refusSanction,
  sanctionsPermises,
  voitDossier,
  type ActeurDiscipline,
  type Decision,
  type ModeExplications,
  type Sanction,
} from "./regles";
import { dossiersDisciplinaires as dossiers, piecesDiscipline } from "./schema";

/**
 * Discipline, côté base. L'entreprise en premier argument, toujours ; ce que
 * chacun voit et peut faire se vérifie ici, sur l'acteur.
 *
 * Confidentialité : ni la cloche, ni le journal d'activité ne nomment la
 * personne, les faits ou la sanction. Ils portent le numéro du dossier.
 */

type Dossier = typeof dossiers.$inferSelect;
const lien = (id: string) => `/discipline/${id}`;
const QUAND = dateLocale({ dateStyle: "long", timeStyle: "short" });

const signaleurs = aliasedTable(users, "signaleurs");
const demandeurs = aliasedTable(users, "demandeurs");
const decideurs = aliasedTable(users, "decideurs");

export interface PieceVue {
  id: string;
  cote: "rapport" | "salarie";
  nom: string;
  typeMime: string;
}

export interface DossierVue extends Omit<Dossier, "organizationId" | "deletedAt" | "congeId"> {
  nom: string;
  civilite: string | null;
  matricule: string;
  contrat: string;
  salarieUserId: string | null;
  signaleParNom: string | null;
  demandeParNom: string | null;
  decideParNom: string | null;
  congeNumero: string | null;
  /** Celui qui regarde est la personne mise en cause : le rapport interne ne lui est pas montré. */
  concerne: boolean;
}

async function lire(organizationId: string, acteur: ActeurDiscipline, condition: SQL | undefined, limite: number): Promise<DossierVue[]> {
  const lignes = await db
    .select({
      d: dossiers,
      nom: employees.nom,
      civilite: employees.civilite,
      matricule: employees.matricule,
      contrat: employees.contrat,
      salarieUserId: employees.userId,
      signaleParNom: signaleurs.fullName,
      demandeParNom: demandeurs.fullName,
      decideParNom: decideurs.fullName,
      congeNumero: conges.numero,
    })
    .from(dossiers)
    .innerJoin(employees, eq(employees.id, dossiers.employeeId))
    .leftJoin(signaleurs, eq(signaleurs.id, dossiers.signaleParUserId))
    .leftJoin(demandeurs, eq(demandeurs.id, dossiers.demandeParUserId))
    .leftJoin(decideurs, eq(decideurs.id, dossiers.decideParUserId))
    .leftJoin(conges, eq(conges.id, dossiers.congeId))
    .where(and(eq(dossiers.organizationId, organizationId), isNull(dossiers.deletedAt), condition))
    .orderBy(desc(dossiers.createdAt))
    .limit(limite);
  return lignes
    .filter(({ d, salarieUserId }) => voitDossier(acteur, { ...d, salarieUserId }))
    .map(({ d, ...reste }) => {
      const concerne = estConcerne(acteur, { employeeId: d.employeeId, salarieUserId: reste.salarieUserId });
      const { organizationId: _org, deletedAt: _supprime, congeId: _conge, ...vue } = d;
      return { ...vue, ...reste, concerne, ...(concerne ? { temoins: null, sanctionProposee: null, signaleParNom: null } : {}) };
    });
}

/** Les dossiers que l'acteur suit : son équipe, ses rapports, ou toute l'entreprise. Jamais le sien. */
export async function dossiersSuivis(organizationId: string, acteur: ActeurDiscipline, employeeId?: string): Promise<DossierVue[]> {
  const toutes = acteur.consulter || acteur.prononcer;
  const siens = acteur.equipe.size > 0 ? inArray(dossiers.employeeId, [...acteur.equipe]) : undefined;
  const portee = toutes ? undefined : or(siens, eq(dossiers.signaleParUserId, acteur.userId));
  return (await lire(organizationId, acteur, and(portee, employeeId ? eq(dossiers.employeeId, employeeId) : undefined), 500)).filter((d) => !d.concerne);
}

/** Ceux où l'acteur est mis en cause, une fois la demande d'explications partie. */
export async function mesDossiers(organizationId: string, acteur: ActeurDiscipline): Promise<DossierVue[]> {
  const parCompte = eq(employees.userId, acteur.userId);
  return lire(organizationId, acteur, acteur.employeeId ? or(eq(dossiers.employeeId, acteur.employeeId), parCompte) : parCompte, 200);
}

export async function dossierPour(organizationId: string, acteur: ActeurDiscipline, id: string): Promise<DossierVue | null> {
  return (await lire(organizationId, acteur, eq(dossiers.id, id), 1))[0] ?? null;
}

/** Les pièces du dossier ; la personne mise en cause ne voit que les siennes. */
export async function piecesDuDossier(organizationId: string, d: Pick<DossierVue, "id" | "concerne">): Promise<PieceVue[]> {
  return db
    .select({ id: piecesDiscipline.id, cote: piecesDiscipline.cote, nom: piecesDiscipline.nom, typeMime: piecesDiscipline.typeMime })
    .from(piecesDiscipline)
    .where(and(eq(piecesDiscipline.organizationId, organizationId), eq(piecesDiscipline.dossierId, d.id), isNull(piecesDiscipline.deletedAt), d.concerne ? eq(piecesDiscipline.cote, "salarie") : undefined))
    .orderBy(asc(piecesDiscipline.createdAt));
}

/** Le chemin d'une pièce, pour qui peut la lire. L'ouverture est tracée. */
export async function cheminPiecePour(organizationId: string, acteur: ActeurDiscipline, pieceId: string): Promise<string | null> {
  const [p] = await db
    .select({ dossierId: piecesDiscipline.dossierId, cote: piecesDiscipline.cote, chemin: piecesDiscipline.chemin })
    .from(piecesDiscipline)
    .where(and(eq(piecesDiscipline.organizationId, organizationId), eq(piecesDiscipline.id, pieceId), isNull(piecesDiscipline.deletedAt)));
  const d = p && (await dossierPour(organizationId, acteur, p.dossierId));
  if (!d || (d.concerne && p.cote !== "salarie")) return null;
  await tracerPour(organizationId, acteur.userId, { action: "discipline.piece.ouvrir", entite: "dossier_disciplinaire", entiteId: d.id, apres: { numero: d.numero } });
  return p.chemin;
}

export interface Antecedent {
  id: string;
  numero: string;
  sanction: Sanction;
  prononceeLe: string;
}

/** Les sanctions encore assez récentes pour en appuyer une autre. Une sanction annulée n'a jamais eu lieu. */
export async function antecedentsDe(organizationId: string, employeeId: string, sauf: string, aujourdhui: string): Promise<Antecedent[]> {
  const lignes = await db
    .select({ id: dossiers.id, numero: dossiers.numero, sanction: dossiers.sanction, decideLe: dossiers.decideLe })
    .from(dossiers)
    .where(and(eq(dossiers.organizationId, organizationId), eq(dossiers.employeeId, employeeId), eq(dossiers.statut, "sanctionne"), isNull(dossiers.deletedAt)))
    .orderBy(desc(dossiers.decideLe));
  return lignes.flatMap((l) => {
    if (l.id === sauf || !l.sanction || !l.decideLe) return [];
    const prononceeLe = jourLocal(l.decideLe);
    return antecedentValable(prononceeLe, aujourdhui) ? [{ id: l.id, numero: l.numero, sanction: l.sanction, prononceeLe }] : [];
  });
}

/** Dernier jour pour notifier : après les explications, sinon après la fin du délai de réponse. */
export async function limiteDecision(organizationId: string, d: Pick<Dossier, "expliqueLe" | "remiseLe" | "delaiHeures">): Promise<string | null> {
  const depart = d.expliqueLe ?? finReponse(d);
  if (!depart) return null;
  const jour = jourLocal(depart);
  const n = parametre("disciplineSanctionJours");
  const feries = await feriesEntre(organizationId, jour, ajouterJours(jour, n * 3 + 15));
  return ajouterOuvrables(jour, n, new Set(feries.keys()));
}

/** La version du règlement publiée dans l'application et en vigueur : les lettres s'y réfèrent. */
export async function reglementEnVigueur(organizationId: string): Promise<boolean> {
  return versionEnVigueur(await versionsDe(organizationId), jourLocal(new Date())) !== null;
}

/** Ceux dont l'acteur peut rapporter des faits. */
export async function collaborateursSignalables(organizationId: string, acteur: ActeurDiscipline): Promise<{ id: string; nom: string; poste: string }[]> {
  if (!acteur.prononcer && acteur.equipe.size === 0) return [];
  const tous = await db
    .select({ id: employees.id, nom: employees.nom, poste: employees.poste, userId: employees.userId })
    .from(employees)
    .where(and(eq(employees.organizationId, organizationId), eq(employees.actif, true), isNull(employees.deletedAt)))
    .orderBy(asc(employees.nom));
  return tous.filter((e) => e.userId !== acteur.userId && peutSignaler(acteur, e.id)).map(({ id, nom, poste }) => ({ id, nom, poste }));
}

// ----------------------------------------------------------------- écriture

function texteObligatoire(valeur: string, quoi: string): string {
  const t = valeur.trim();
  if (t.length < TEXTE_MIN) throw new Error(`${quoi} : écrivez au moins une phrase.`);
  if (t.length > TEXTE_MAX) throw new Error(`${quoi} : ${TEXTE_MAX} caractères au plus.`);
  return t;
}

async function charger(organizationId: string, id: string) {
  const [r] = await db
    .select({ d: dossiers, salarieUserId: employees.userId, contrat: employees.contrat })
    .from(dossiers)
    .innerJoin(employees, eq(employees.id, dossiers.employeeId))
    .where(and(eq(dossiers.organizationId, organizationId), eq(dossiers.id, id), isNull(dossiers.deletedAt)));
  if (!r) throw new Error("Dossier introuvable.");
  return r;
}

type Ecrivain = Pick<typeof db, "update">;

/** Écrit seulement si le dossier est encore tel qu'on l'a lu : une décision ne se prend pas deux fois. */
async function ecrire(tx: Ecrivain, d: Dossier, champs: Partial<typeof dossiers.$inferInsert>) {
  const faits = await tx
    .update(dossiers)
    .set({ ...champs, updatedAt: new Date(), version: sql`${dossiers.version} + 1` })
    .where(and(eq(dossiers.organizationId, d.organizationId), eq(dossiers.id, d.id), eq(dossiers.version, d.version)))
    .returning({ id: dossiers.id });
  if (faits.length === 0) throw new Error("Ce dossier vient de changer : rechargez la page.");
}

const tracer = (d: Pick<Dossier, "organizationId" | "id" | "numero">, userId: string, geste: string) =>
  tracerPour(d.organizationId, userId, { action: `discipline.${geste}`, entite: "dossier_disciplinaire", entiteId: d.id, apres: { numero: d.numero } });

const prevenir = (d: Pick<Dossier, "organizationId" | "id">, comptes: readonly (string | null)[], auteur: string, titre: string, corps: string) =>
  notifier(d.organizationId, comptes.filter((u): u is string => u !== null && u !== auteur), { categorie: "discipline", titre, corps, lien: lien(d.id) });

/** Ceux qui décident, la personne mise en cause exceptée. */
const direction = async (organizationId: string, salarieUserId: string | null) => (await utilisateursAyantDroit(organizationId, "discipline.prononcer")).filter((u) => u !== salarieUserId);

export interface NouvellePiece {
  nom: string;
  chemin: string;
  typeMime: string;
}

const lignesPieces = (d: { organizationId: string; id: string }, userId: string, cote: "rapport" | "salarie", pieces: readonly NouvellePiece[]) =>
  pieces.map((p) => ({ id: newId(), organizationId: d.organizationId, dossierId: d.id, cote, nom: p.nom.slice(0, 200), chemin: p.chemin, typeMime: p.typeMime, deposeParUserId: userId }));

export interface SaisieRapport {
  employeeId: string;
  categorie: string;
  faitsLe: string;
  connuLe: string;
  lieu: string;
  faits: string;
  temoins: string;
  sanctionProposee: string;
}

/** Le supérieur rapporte des faits : daté, signé de son compte, avec ses pièces. La direction est prévenue. */
export async function signalerPour(organizationId: string, acteur: ActeurDiscipline, s: SaisieRapport, pieces: readonly NouvellePiece[] = [], maintenant = new Date()): Promise<{ id: string; numero: string }> {
  const [salarie] = await db
    .select({ id: employees.id, poste: employees.poste, userId: employees.userId, actif: employees.actif })
    .from(employees)
    .where(and(eq(employees.organizationId, organizationId), eq(employees.id, s.employeeId), isNull(employees.deletedAt)));
  if (!salarie || !salarie.actif) throw new Error("Collaborateur introuvable.");
  if (salarie.userId === acteur.userId || !peutSignaler(acteur, salarie.id)) throw new Error("Vous ne rapportez des faits que pour les personnes de votre équipe.");
  if (!estCategorie(s.categorie)) throw new Error("Choisissez la nature des faits.");
  if (s.sanctionProposee && !estSanction(s.sanctionProposee)) throw new Error("Sanction inconnue.");
  const faits = texteObligatoire(s.faits, "Les faits");
  const aujourdhui = jourLocal(maintenant);
  if (s.faitsLe > aujourdhui || s.connuLe > aujourdhui) throw new Error("Une date est dans le futur.");
  if (s.connuLe < s.faitsLe) throw new Error("L'entreprise ne peut pas connaître les faits avant qu'ils aient lieu.");
  if (aujourdhui > prescritApres(s.connuLe)) throw new Error(`Ces faits sont connus depuis plus de ${parametre("disciplinePrescriptionMois")} mois : ils ne se sanctionnent plus.`);

  const id = newId();
  const numero = await db.transaction(async (tx) => {
    const num = await prochainNumero(tx, organizationId, formatNumero(Number(aujourdhui.slice(0, 4))));
    await tx.insert(dossiers).values({
      id,
      organizationId,
      numero: num,
      employeeId: salarie.id,
      poste: salarie.poste,
      signaleParUserId: acteur.userId,
      categorie: s.categorie as Dossier["categorie"],
      faitsLe: s.faitsLe,
      connuLe: s.connuLe,
      lieu: s.lieu.trim().slice(0, 200) || null,
      faits,
      temoins: s.temoins.trim().slice(0, 500) || null,
      sanctionProposee: (s.sanctionProposee as Sanction) || null,
    });
    if (pieces.length) await tx.insert(piecesDiscipline).values(lignesPieces({ organizationId, id }, acteur.userId, "rapport", pieces));
    return num;
  });
  const d = { organizationId, id, numero };
  await tracer(d, acteur.userId, "signaler");
  await prevenir(d, await direction(organizationId, salarie.userId), acteur.userId, `Dossier ${numero} : un rapport des faits à examiner`, "Demandez des explications à la personne, ou classez le dossier.");
  return { id, numero };
}

/** Retire un rapport fait par erreur, tant que la personne n'a rien reçu. */
export async function retirerPour(organizationId: string, acteur: ActeurDiscipline, id: string): Promise<string> {
  const { d, salarieUserId } = await charger(organizationId, id);
  if (estConcerne(acteur, { ...d, salarieUserId }) || (d.signaleParUserId !== acteur.userId && !acteur.prononcer)) throw new Error("Seul l'auteur du rapport le retire.");
  if (d.statut !== "signale") throw new Error("La procédure est engagée : le dossier se classe, il ne se retire plus.");
  await ecrire(db, d, { deletedAt: new Date() });
  await tracer(d, acteur.userId, "retirer");
  return d.numero;
}

async function chargerConduite(organizationId: string, acteur: ActeurDiscipline, id: string) {
  const r = await charger(organizationId, id);
  if (!peutConduire(acteur, { ...r.d, salarieUserId: r.salarieUserId })) throw new Error("Cette décision revient à la direction.");
  return r;
}

/** La demande d'explications part : la personne découvre le dossier, et son délai sera compté depuis la remise. */
export async function demanderExplicationsPour(organizationId: string, acteur: ActeurDiscipline, id: string, maintenant = new Date()): Promise<string> {
  const { d, salarieUserId } = await chargerConduite(organizationId, acteur, id);
  if (d.statut !== "signale") throw new Error("Les explications sont déjà demandées.");
  if (jourLocal(maintenant) > prescritApres(d.connuLe)) throw new Error("Ces faits sont trop anciens pour être sanctionnés : classez le dossier.");
  const delaiHeures = parametre("disciplineReponseHeures");
  await ecrire(db, d, { statut: "demande", demandeeLe: maintenant, demandeParUserId: acteur.userId, demandeDeleguee: !acteur.prononcer, delaiHeures });
  await tracer(d, acteur.userId, "demander");
  await prevenir(d, [salarieUserId], acteur.userId, "Une demande d'explications vous est adressée", `Dossier ${d.numero}. Vous avez ${delaiHeures} heures pour répondre, dès que vous en accusez réception.`);
  await prevenir(d, [d.signaleParUserId], acteur.userId, `Dossier ${d.numero} : explications demandées`, "La personne a reçu la demande de la direction.");
  return d.numero;
}

/**
 * La demande est remise : par la personne elle-même dans l'application
 * (`remiseLe` nul, l'instant présent), ou contre décharge sur papier.
 */
export async function remettrePour(organizationId: string, acteur: ActeurDiscipline, id: string, remiseLe: Date | null, maintenant = new Date()): Promise<Date> {
  const { d, salarieUserId } = await charger(organizationId, id);
  const concerne = estConcerne(acteur, { ...d, salarieUserId });
  if (!concerne && !peutConduire(acteur, { ...d, salarieUserId })) throw new Error("Cette remise est notée par la direction.");
  if (d.statut !== "demande" || !d.demandeeLe) throw new Error("Aucune demande d'explications n'attend de remise.");
  if (d.remiseLe) throw new Error("La remise est déjà notée.");
  const quand = concerne ? maintenant : remiseLe;
  if (!quand) throw new Error("Indiquez le jour et l'heure de la remise.");
  if (quand > maintenant) throw new Error("La remise ne peut pas être dans le futur.");
  // À la minute près : la date se saisit sans les secondes.
  if (quand.getTime() < d.demandeeLe.getTime() - 60_000) throw new Error(`La demande a été établie le ${QUAND.format(d.demandeeLe)} : la remise la suit.`);
  await ecrire(db, d, { remiseLe: quand });
  await tracer(d, acteur.userId, "remettre");
  return finReponse({ remiseLe: quand, delaiHeures: d.delaiHeures })!;
}

export interface SaisieExplications {
  mode: ModeExplications;
  texte: string;
  assistePar: string;
}

/** Les explications : écrites par la personne, ou reprises par la direction quand elles ont été données sur papier ou de vive voix. */
export async function expliquerPour(organizationId: string, acteur: ActeurDiscipline, id: string, s: SaisieExplications, pieces: readonly NouvellePiece[] = [], maintenant = new Date()): Promise<string> {
  const { d, salarieUserId } = await charger(organizationId, id);
  const concerne = estConcerne(acteur, { ...d, salarieUserId });
  if (!concerne && !peutConduire(acteur, { ...d, salarieUserId })) throw new Error("Ces explications reviennent à la personne concernée.");
  if (d.statut !== "demande") throw new Error("Aucune demande d'explications n'est ouverte sur ce dossier.");
  if (!concerne && !d.remiseLe) throw new Error("Indiquez d'abord quand la demande a été remise.");
  if (!concerne && s.mode === "application") throw new Error("Indiquez si les explications ont été écrites ou orales.");
  const texte = texteObligatoire(s.texte, "Les explications");
  await db.transaction(async (tx) => {
    await ecrire(tx, d, {
      statut: "explique",
      explications: texte,
      explicationsMode: concerne ? "application" : s.mode,
      expliqueLe: maintenant,
      // Répondre, c'est avoir reçu la demande.
      remiseLe: d.remiseLe ?? maintenant,
      assistePar: s.assistePar.trim().slice(0, 200) || null,
    });
    if (pieces.length) await tx.insert(piecesDiscipline).values(lignesPieces(d, acteur.userId, concerne ? "salarie" : "rapport", pieces));
  });
  await tracer(d, acteur.userId, "expliquer");
  await prevenir(d, [...new Set([d.demandeParUserId, ...(await direction(organizationId, salarieUserId))])], acteur.userId, `Dossier ${d.numero} : les explications sont arrivées`, "Le dossier attend une décision.");
  return d.numero;
}

/** Classe sans suite : possible à tout moment avant une sanction, avec sa raison. */
export async function classerPour(organizationId: string, acteur: ActeurDiscipline, id: string, motif: string, maintenant = new Date()): Promise<string> {
  const { d, salarieUserId } = await chargerConduite(organizationId, acteur, id);
  if (d.statut !== "signale" && d.statut !== "demande" && d.statut !== "explique") throw new Error("Ce dossier est déjà décidé.");
  await ecrire(db, d, { statut: "classe", motifs: texteObligatoire(motif, "La raison du classement"), decideLe: maintenant, decideParUserId: acteur.userId, decisionDeleguee: !acteur.prononcer });
  await tracer(d, acteur.userId, "classer");
  await prevenir(d, [d.demandeeLe ? salarieUserId : null, d.signaleParUserId], acteur.userId, `Dossier ${d.numero} : classé sans suite`, "Aucune sanction n'est prononcée.");
  return d.numero;
}

/** Prononce la sanction. Une mise à pied pose dans le même geste l'absence non rémunérée que suivent présences et paie. */
export async function sanctionnerPour(organizationId: string, acteur: ActeurDiscipline, id: string, s: Decision & { motifs: string }, maintenant = new Date()): Promise<string> {
  const { d, salarieUserId, contrat } = await chargerConduite(organizationId, acteur, id);
  if (!sanctionsPermises(acteur, { ...d, salarieUserId }).includes(s.sanction)) throw new Error("Votre délégation ne couvre que l'avertissement écrit : cette sanction revient à la direction.");
  const refus = refusSanction(d, s, { aujourdhui: jourLocal(maintenant), maintenant, limite: await limiteDecision(organizationId, d), contrat });
  if (refus) throw new Error(refus);
  const motifs = texteObligatoire(s.motifs, "Les motifs");
  const aPied = s.sanction === "mise_a_pied_1" || s.sanction === "mise_a_pied_2" ? { debut: s.debut!, fin: s.fin! } : null;
  const jours = aPied ? await joursAbsenceImposee(organizationId, d.employeeId, aPied.debut, aPied.fin) : 0;
  await db.transaction(async (tx) => {
    const conge = aPied ? await poserAbsenceImposee(tx, organizationId, acteur.userId, { employeeId: d.employeeId, ...aPied, jours }) : null;
    await ecrire(tx, d, {
      statut: "sanctionne",
      sanction: s.sanction,
      fauteLourde: s.sanction === "licenciement" && s.fauteLourde,
      motifs,
      miseAPiedDebut: aPied?.debut ?? null,
      miseAPiedFin: aPied?.fin ?? null,
      congeId: conge?.id ?? null,
      decideLe: maintenant,
      decideParUserId: acteur.userId,
      decisionDeleguee: !acteur.prononcer,
    });
  });
  await tracer(d, acteur.userId, "sanctionner");
  await prevenir(d, [salarieUserId], acteur.userId, "Une décision vous concernant est à lire", `Dossier ${d.numero}. Lisez-la, puis confirmez que vous en avez pris connaissance.`);
  await prevenir(d, [d.signaleParUserId], acteur.userId, `Dossier ${d.numero} : décision prise`, "Ouvrez le dossier pour la lire.");
  return d.numero;
}

async function chargerDecide(organizationId: string, id: string) {
  const r = await charger(organizationId, id);
  if (r.d.statut !== "sanctionne") throw new Error("Aucune sanction en cours sur ce dossier.");
  return r;
}

/** La personne confirme avoir lu la décision ; ce n'est pas l'accepter. */
export async function lirePour(organizationId: string, acteur: ActeurDiscipline, id: string): Promise<string> {
  const { d, salarieUserId } = await chargerDecide(organizationId, id);
  if (!estConcerne(acteur, { ...d, salarieUserId })) throw new Error("Seule la personne concernée confirme sa lecture.");
  if (d.lueLe) throw new Error("Votre lecture est déjà confirmée.");
  await ecrire(db, d, { lueLe: new Date() });
  await tracer(d, acteur.userId, "lire");
  return d.numero;
}

/** Note le jour où l'inspection du travail a reçu sa copie. */
export async function noterInspectionPour(organizationId: string, acteur: ActeurDiscipline, id: string, jour: string): Promise<string> {
  const { d } = await chargerConduite(organizationId, acteur, id);
  if (d.statut !== "sanctionne" || !d.decideLe) throw new Error("Aucune sanction en cours sur ce dossier.");
  if (jour > jourLocal(new Date()) || jour < jourLocal(d.decideLe)) throw new Error("La copie part après la décision, et pas dans le futur.");
  await ecrire(db, d, { inspectionLe: jour });
  await tracer(d, acteur.userId, "inspection");
  return d.numero;
}

/** La personne conteste : la direction lui doit une réponse écrite dans le délai du règlement. */
export async function contesterPour(organizationId: string, acteur: ActeurDiscipline, id: string, texte: string): Promise<string> {
  const { d, salarieUserId } = await chargerDecide(organizationId, id);
  if (!estConcerne(acteur, { ...d, salarieUserId })) throw new Error("Seule la personne concernée conteste la décision.");
  if (d.recoursLe) throw new Error("Votre réclamation est déjà enregistrée.");
  await ecrire(db, d, { recours: texteObligatoire(texte, "Votre réclamation"), recoursLe: new Date(), lueLe: d.lueLe ?? new Date() });
  await tracer(d, acteur.userId, "contester");
  await prevenir(d, await direction(organizationId, salarieUserId), acteur.userId, `Dossier ${d.numero} : une réclamation à traiter`, `Une réponse écrite est attendue sous ${parametre("disciplineRecoursJours")} jours.`);
  return d.numero;
}

async function chargerDirection(organizationId: string, acteur: ActeurDiscipline, id: string) {
  const r = await chargerDecide(organizationId, id);
  if (!acteur.prononcer || estConcerne(acteur, { ...r.d, salarieUserId: r.salarieUserId })) throw new Error("Cette décision revient à la direction.");
  return r;
}

export async function repondreRecoursPour(organizationId: string, acteur: ActeurDiscipline, id: string, reponse: string): Promise<string> {
  const { d, salarieUserId } = await chargerDirection(organizationId, acteur, id);
  if (!d.recoursLe || d.recoursReponseLe) throw new Error("Aucune réclamation n'attend de réponse.");
  await ecrire(db, d, { recoursReponse: texteObligatoire(reponse, "La réponse"), recoursReponseLe: new Date() });
  await tracer(d, acteur.userId, "repondre");
  await prevenir(d, [salarieUserId], acteur.userId, `Dossier ${d.numero} : réponse à votre réclamation`, `Ouvrez le dossier dans ${nomApplication()} pour la lire.`);
  return d.numero;
}

/** Annule la sanction, et l'absence posée avec elle : elle n'appuiera aucune autre sanction. */
export async function annulerSanctionPour(organizationId: string, acteur: ActeurDiscipline, id: string, motif: string): Promise<string> {
  const { d, salarieUserId } = await chargerDirection(organizationId, acteur, id);
  await db.transaction(async (tx) => {
    await ecrire(tx, d, { statut: "annule", annuleLe: new Date(), annuleMotif: texteObligatoire(motif, "La raison de l'annulation"), annuleParUserId: acteur.userId });
    if (d.congeId) await leverAbsenceImposee(tx, organizationId, d.congeId);
  });
  await tracer(d, acteur.userId, "annuler");
  await prevenir(d, [salarieUserId, d.signaleParUserId], acteur.userId, `Dossier ${d.numero} : sanction annulée`, "La décision ne produit plus d'effet.");
  return d.numero;
}

/** Le dossier attend un geste de l'acteur : le nombre affiché dans la navigation. */
export function attendActeur(acteur: ActeurDiscipline, d: DossierVue, maintenant = new Date()): boolean {
  if (d.concerne) return d.statut === "demande" || (d.statut === "sanctionne" && !d.lueLe);
  if (!peutConduire(acteur, d)) return false;
  return d.statut === "signale" || peutEtreDecide(d, maintenant) || (d.statut === "demande" && !d.remiseLe) || (d.statut === "sanctionne" && acteur.prononcer && d.recoursLe !== null && d.recoursReponseLe === null);
}

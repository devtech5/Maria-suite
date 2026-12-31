import "server-only";

import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { compteExclusifA } from "@/lib/auth/membres";
import { newId } from "@/lib/ids";
import { cheminDe, deposer, supprimer } from "@/lib/stockage";
import { refusTailleFichier } from "@/lib/taille-fichiers";
import { baremeDe, recalerBrutsDans } from "@/modules/paie/creation";

import {
  DOCUMENTS_ADMINISTRATIFS,
  PIECES,
  TAILLE_MAX_PIECE,
  TYPES_PIECE,
  etatsPieces,
  type NaturePiece,
  type PieceDatee,
} from "./pieces";
import { formeUneBoucle } from "./calcul";
import { postesRetenus } from "./postes";
import { affecterPostesDans } from "./referentiel-postes";
import { affectationsPostes, employees, piecesEmploye, postes, type PieceEmploye } from "./schema";

/**
 * Dossier du collaborateur : état civil, photo, pièces.
 *
 * Les pièces sont des données sensibles (casier judiciaire, RIB, CMU). Toute
 * lecture passe par une fonction de ce fichier, et toute ouverture de fichier
 * se trace : l'entreprise doit pouvoir dire qui a consulté le casier d'un
 * collaborateur, et quand.
 */

export interface FichierRecu {
  nom: string;
  typeMime: string;
  contenu: ArrayBuffer;
}

export interface SaisiePiece {
  nature: NaturePiece;
  numero?: string | null;
  organisme?: string | null;
  precision?: string | null;
  delivreeLe?: string | null;
  expireLe?: string | null;
  notes?: string | null;
}

/** Premier fichier non vide d'un champ de formulaire, lu en mémoire. */
export async function fichierDe(donnees: FormData, champ: string): Promise<FichierRecu | null> {
  const brut = donnees.get(champ);
  if (!(brut instanceof File) || brut.size === 0) return null;
  return { nom: brut.name || "document", typeMime: brut.type, contenu: await brut.arrayBuffer() };
}

/** Collaborateur de l'entreprise, ou erreur : un identifiant venu du client ne prouve rien. */
export async function salarieDe(organizationId: string, employeeId: string) {
  const [salarie] = await db
    .select()
    .from(employees)
    .where(and(eq(employees.organizationId, organizationId), eq(employees.id, employeeId), isNull(employees.deletedAt)));
  return salarie ?? null;
}

/** Pièces en vigueur d'un collaborateur, retirées exclues. */
export async function piecesDuSalarie(organizationId: string, employeeId: string): Promise<PieceEmploye[]> {
  return db
    .select()
    .from(piecesEmploye)
    .where(
      and(
        eq(piecesEmploye.organizationId, organizationId),
        eq(piecesEmploye.employeeId, employeeId),
        isNull(piecesEmploye.deletedAt),
      ),
    )
    .orderBy(asc(piecesEmploye.nature), asc(piecesEmploye.createdAt));
}

/**
 * Documents administratifs des collaborateurs en poste (casier, certificat de
 * résidence, extrait de naissance, CMU) : les pièces de ces natures, rangées
 * par collaborateur, pour le suivi d'ensemble.
 */
export async function documentsDesSalaries(organizationId: string): Promise<{ id: string; nom: string; matricule: string; poste: string; service: string | null; pieces: PieceDatee[] }[]> {
  const [salaries, pieces] = await Promise.all([
    db
      .select({ id: employees.id, nom: employees.nom, matricule: employees.matricule, poste: employees.poste, service: employees.service })
      .from(employees)
      .where(and(eq(employees.organizationId, organizationId), eq(employees.actif, true), isNull(employees.deletedAt)))
      .orderBy(asc(employees.nom)),
    db
      .select({ id: piecesEmploye.id, employeeId: piecesEmploye.employeeId, nature: piecesEmploye.nature, delivreeLe: piecesEmploye.delivreeLe, expireLe: piecesEmploye.expireLe, creeLe: piecesEmploye.createdAt })
      .from(piecesEmploye)
      .where(and(eq(piecesEmploye.organizationId, organizationId), isNull(piecesEmploye.deletedAt), inArray(piecesEmploye.nature, [...DOCUMENTS_ADMINISTRATIFS]))),
  ]);
  const parSalarie = new Map<string, PieceDatee[]>();
  for (const p of pieces) parSalarie.set(p.employeeId, [...(parSalarie.get(p.employeeId) ?? []), { id: p.id, nature: p.nature, delivreeLe: p.delivreeLe, expireLe: p.expireLe, creeLe: p.creeLe }]);
  return salaries.map((s) => ({ ...s, pieces: parSalarie.get(s.id) ?? [] }));
}

/** Contrôle d'un fichier de pièce : format reconnu, taille tenable. */
export function refusFichier(fichier: FichierRecu): string | null {
  if (!(fichier.typeMime in TYPES_PIECE)) {
    return `« ${fichier.nom} » : format non accepté. PDF, photo (JPEG, PNG, WebP) ou document Word.`;
  }
  if (fichier.contenu.byteLength > TAILLE_MAX_PIECE) return refusTailleFichier(fichier.nom, fichier.contenu.byteLength);
  if (fichier.contenu.byteLength === 0) return `« ${fichier.nom} » est vide.`;
  return null;
}

function propre(valeur: string | null | undefined): string | null {
  const v = valeur?.trim();
  return v ? v : null;
}

/**
 * Ajoute une pièce au dossier.
 *
 * Le fichier part AVANT l'insertion : un dépôt raté laisse la base intacte.
 * Si l'insertion échoue ensuite, le fichier est retiré — pas de scan de CNI
 * orphelin dans le dépôt. Pas de transaction autour du téléversement : un
 * appel réseau ne tient pas une connexion du pooler.
 */
export async function ajouterPiecePour(
  organizationId: string,
  userId: string,
  employeeId: string,
  saisie: SaisiePiece,
  fichier: FichierRecu | null,
): Promise<{ id: string }> {
  const salarie = await salarieDe(organizationId, employeeId);
  if (!salarie) throw new Error("Collaborateur introuvable.");

  const definition = PIECES[saisie.nature];
  if (definition.fichierRequis && !fichier) throw new Error(`${definition.libelle} : joignez le document.`);
  if (saisie.nature === "autre" && !propre(saisie.precision)) throw new Error("Nommez la pièce.");

  const delivreeLe = definition.delivrance ? propre(saisie.delivreeLe) : null;
  const expireLe = definition.expiration ? propre(saisie.expireLe) : null;
  if (delivreeLe && expireLe && expireLe < delivreeLe) throw new Error("La fin de validité précède la délivrance.");

  const id = newId();
  let chemin: string | null = null;
  if (fichier) {
    const refus = refusFichier(fichier);
    if (refus) throw new Error(refus);
    chemin = cheminDe(organizationId, id, TYPES_PIECE[fichier.typeMime]);
    const depot = await deposer({ chemin, contenu: fichier.contenu, typeMime: fichier.typeMime });
    if (!depot.ok) throw new Error(depot.raison);
  }

  try {
    await db.insert(piecesEmploye).values({
      id,
      organizationId,
      employeeId,
      nature: saisie.nature,
      numero: definition.numero ? propre(saisie.numero) : null,
      organisme: definition.organisme ? propre(saisie.organisme) : null,
      precision: definition.precision ? propre(saisie.precision) : null,
      delivreeLe,
      expireLe,
      chemin,
      nomFichier: fichier ? fichier.nom.slice(0, 200) : null,
      typeMime: fichier ? fichier.typeMime : null,
      tailleOctets: fichier ? fichier.contenu.byteLength : null,
      notes: propre(saisie.notes),
      userId,
    });
  } catch (erreur) {
    if (chemin) await supprimer(chemin);
    throw erreur;
  }

  // Le numéro n'entre pas au journal : il y serait lisible par quiconque
  // consulte le journal, sans le droit sur les dossiers.
  await tracerPour(organizationId, userId, {
    action: "piece_employe.ajouter",
    entite: "employe",
    entiteId: employeeId,
    apres: { nature: definition.libelle, salarie: salarie.nom, fichier: Boolean(fichier) },
  });
  return { id };
}

/**
 * Retire une pièce : la ligne reste (qui l'avait déposée, quand), le fichier
 * quitte le dépôt. Une CNI déposée sur le mauvais collaborateur ne doit plus être
 * lisible par personne.
 */
export async function retirerPiecePour(organizationId: string, userId: string, pieceId: string): Promise<void> {
  const condition = and(
    eq(piecesEmploye.organizationId, organizationId),
    eq(piecesEmploye.id, pieceId),
    isNull(piecesEmploye.deletedAt),
  );
  const [avant] = await db.select({ chemin: piecesEmploye.chemin }).from(piecesEmploye).where(condition);
  if (!avant) throw new Error("Pièce introuvable.");

  const [piece] = await db
    .update(piecesEmploye)
    .set({ deletedAt: new Date(), chemin: null, nomFichier: null, typeMime: null, updatedAt: new Date() })
    .where(condition)
    .returning({ employeeId: piecesEmploye.employeeId, nature: piecesEmploye.nature });
  if (!piece) throw new Error("Pièce introuvable.");

  // Après la mise à jour : un échec ici laisse au pire un fichier que plus
  // aucune ligne ne désigne, jamais une ligne qui désigne un fichier absent.
  if (avant.chemin && !(await supprimer(avant.chemin))) {
    console.error("Dossier collaborateur : fichier de pièce retirée resté dans le dépôt", avant.chemin);
  }

  await tracerPour(organizationId, userId, {
    action: "piece_employe.retirer",
    entite: "employe",
    entiteId: piece.employeeId,
    apres: { nature: PIECES[piece.nature].libelle },
  });
}

/**
 * Autorise l'ouverture du fichier d'une pièce et la journalise. Rend la clé
 * du fichier ; l'URL signée se demande au clic, jamais dans le HTML.
 */
export async function ouvrirPiecePour(organizationId: string, userId: string, pieceId: string): Promise<string | null> {
  const [piece] = await db
    .select({
      chemin: piecesEmploye.chemin,
      nature: piecesEmploye.nature,
      employeeId: piecesEmploye.employeeId,
      nom: employees.nom,
    })
    .from(piecesEmploye)
    .innerJoin(employees, eq(employees.id, piecesEmploye.employeeId))
    .where(
      and(
        eq(piecesEmploye.organizationId, organizationId),
        eq(piecesEmploye.id, pieceId),
        isNull(piecesEmploye.deletedAt),
      ),
    );
  if (!piece?.chemin) return null;

  await tracerPour(organizationId, userId, {
    action: "piece_employe.ouvrir",
    entite: "employe",
    entiteId: piece.employeeId,
    apres: { nature: PIECES[piece.nature].libelle, salarie: piece.nom },
  });
  return piece.chemin;
}

export interface EtatCivil {
  /** Nom et prénoms, tels qu'ils s'impriment. Absent : inchangé. */
  nom?: string;
  civilite: "M" | "Mme" | "Mlle" | null;
  dateNaissance: string | null;
  lieuNaissance: string | null;
  nationalite: string | null;
  sexe: "F" | "M" | null;
  situationFamiliale: string | null;
  enfantsACharge: number | null;
  contactUrgence: string | null;
  contactUrgenceLien: string | null;
  contactUrgenceTelephone: string | null;
  telephone: string | null;
  email: string | null;
  adresse: string | null;
  numeroCnps: string | null;
  /** L'équipe est prévenue de son anniversaire. */
  anniversaireAnnonce: boolean;
}

export async function modifierEtatCivilPour(
  organizationId: string,
  userId: string,
  employeeId: string,
  etat: EtatCivil,
): Promise<void> {
  const { bareme } = await baremeDe(organizationId);
  const avant = await salarieDe(organizationId, employeeId);
  if (!avant) throw new Error("Collaborateur introuvable.");
  const renomme = etat.nom !== undefined && etat.nom !== avant.nom;
  // Le compte lié porte sa propre copie du nom : il suit la fiche, sauf s'il
  // sert aussi dans une autre entreprise.
  const compteId = renomme && avant.userId && (await compteExclusifA(organizationId, avant.userId)) ? avant.userId : null;
  const modifie = await db.transaction(async (tx) => {
    const [ligne] = await tx
      .update(employees)
      .set({ ...etat, updatedAt: new Date(), version: sql`${employees.version} + 1` })
      .where(and(isNull(employees.deletedAt), eq(employees.organizationId, organizationId), eq(employees.id, employeeId)))
      .returning({ nom: employees.nom });
    // Mariage ou naissance changent les parts : un net convenu garde son montant, son brut suit.
    if (ligne) await recalerBrutsDans(tx, organizationId, bareme, userId, employeeId);
    if (ligne && compteId) {
      await tx.update(users).set({ fullName: ligne.nom, updatedAt: new Date() }).where(eq(users.id, compteId));
    }
    return ligne;
  });
  if (!modifie) throw new Error("Collaborateur introuvable.");
  await tracerPour(organizationId, userId, {
    action: "salarie.etat_civil",
    entite: "employe",
    entiteId: employeeId,
    ...(renomme ? { avant: { salarie: avant.nom } } : {}),
    apres: { salarie: modifie.nom },
  });
}

/** État professionnel modifiable. Matricule, contrat et dates d'entrée n'en font pas partie : ils viennent de l'embauche. */
export interface EtatProfessionnel {
  emailProfessionnel: string | null;
  /** Numéro utilisé pour l'entreprise, distinct du personnel. Absent : inchangé. */
  telephoneProfessionnel?: string | null;
  /** Poste principal. */
  poste: string;
  /** Postes occupés en plus du principal. */
  postesAutres: string[];
  service: string | null;
  superieurId: string | null;
  finPeriodeEssai: string | null;
  paiementSalaire: "virement" | "mobile_money" | "especes" | "cheque" | null;
  coordonneesPaiement: string | null;
}

/** Les autres collaborateurs de l'entreprise, candidats au rôle de supérieur. Les sortis restent, pour qu'un ancien rattachement se lise. */
export async function collegues(organizationId: string, saufId: string): Promise<{ id: string; nom: string; poste: string; actif: boolean; superieurId: string | null }[]> {
  const lignes = await db
    .select({ id: employees.id, nom: employees.nom, poste: employees.poste, actif: employees.actif, superieurId: employees.superieurId })
    .from(employees)
    .where(and(eq(employees.organizationId, organizationId), isNull(employees.deletedAt)))
    .orderBy(asc(employees.nom));
  return lignes.filter((l) => l.id !== saufId);
}

export async function modifierEtatProfessionnelPour(
  organizationId: string,
  userId: string,
  employeeId: string,
  etat: EtatProfessionnel,
): Promise<void> {
  const nom = await db.transaction(async (tx) => {
    // Toute la hiérarchie de l'entreprise, pour remonter la chaîne : quelques
    // dizaines de lignes, lues dans la transaction qui écrit.
    const tous = await tx
      .select({ id: employees.id, superieurId: employees.superieurId, debut: employees.debut, nom: employees.nom, poste: employees.poste })
      .from(employees)
      .where(and(eq(employees.organizationId, organizationId), isNull(employees.deletedAt)));
    const salarie = tous.find((e) => e.id === employeeId);
    if (!salarie) throw new Error("Collaborateur introuvable.");
    // Des postes du référentiel, ou ceux que la fiche portait déjà : un poste
    // retiré de la liste reste à qui l'occupe, il ne s'attribue plus.
    const actifs = await tx
      .select({ libelle: postes.libelle })
      .from(postes)
      .where(and(eq(postes.organizationId, organizationId), eq(postes.actif, true), isNull(postes.deletedAt)));
    const actuels = await tx
      .select({ libelle: postes.libelle })
      .from(affectationsPostes)
      .innerJoin(postes, eq(postes.id, affectationsPostes.posteId))
      .where(and(eq(affectationsPostes.employeeId, employeeId), isNull(affectationsPostes.deletedAt)));
    const choix = postesRetenus(
      etat.poste,
      etat.postesAutres,
      actifs.map((p) => p.libelle),
      [salarie.poste, ...actuels.map((p) => p.libelle)],
    );
    if (!choix.ok) throw new Error("Choisissez les postes dans la liste. Un poste manquant s'ajoute dans l'onglet Postes.");
    if (etat.superieurId && !tous.some((e) => e.id === etat.superieurId)) throw new Error("Supérieur hiérarchique inconnu.");
    if (formeUneBoucle(employeeId, etat.superieurId, new Map(tous.map((e) => [e.id, e.superieurId])))) {
      throw new Error("Ce choix ferait du collaborateur le supérieur de son propre supérieur.");
    }
    if (etat.finPeriodeEssai && etat.finPeriodeEssai < salarie.debut) {
      throw new Error("La période d'essai ne peut pas finir avant l'entrée dans l'entreprise.");
    }

    await tx
      .update(employees)
      .set({
        emailProfessionnel: etat.emailProfessionnel,
        ...(etat.telephoneProfessionnel !== undefined ? { telephoneProfessionnel: etat.telephoneProfessionnel } : {}),
        service: etat.service,
        superieurId: etat.superieurId,
        finPeriodeEssai: etat.finPeriodeEssai,
        paiementSalaire: etat.paiementSalaire,
        coordonneesPaiement: etat.coordonneesPaiement,
        poste: choix.postes[0],
        updatedAt: new Date(),
        version: sql`${employees.version} + 1`,
      })
      .where(and(eq(employees.organizationId, organizationId), eq(employees.id, employeeId)));
    await affecterPostesDans(tx, organizationId, employeeId, choix.postes);
    return salarie.nom;
  });
  await tracerPour(organizationId, userId, {
    action: "salarie.etat_professionnel",
    entite: "employe",
    entiteId: employeeId,
    apres: { salarie: nom, poste: etat.poste, postesAutres: etat.postesAutres, service: etat.service, superieurId: etat.superieurId },
  });
}

export async function changerPhotoPour(
  organizationId: string,
  userId: string,
  employeeId: string,
  photo: string | null,
): Promise<void> {
  const [modifie] = await db
    .update(employees)
    .set({ photo, updatedAt: new Date() })
    .where(and(isNull(employees.deletedAt), eq(employees.organizationId, organizationId), eq(employees.id, employeeId)))
    .returning({ nom: employees.nom });
  if (!modifie) throw new Error("Collaborateur introuvable.");
  await tracerPour(organizationId, userId, {
    action: photo ? "salarie.photo" : "salarie.photo_retirer",
    entite: "employe",
    entiteId: employeeId,
    apres: { salarie: modifie.nom },
  });
}

export interface EtatDossiers {
  expirees: number;
  bientot: number;
  /** Collaborateurs concernés, pour l'alerte. */
  salaries: number;
}

/**
 * Pièces expirées ou sur le point de l'être, chez les collaborateurs en poste.
 * Une pièce remplacée par une plus récente ne compte plus.
 */
export async function etatDossiers(organizationId: string, aujourdhui: string): Promise<EtatDossiers> {
  const lignes = await db
    .select({
      id: piecesEmploye.id,
      employeeId: piecesEmploye.employeeId,
      nature: piecesEmploye.nature,
      delivreeLe: piecesEmploye.delivreeLe,
      expireLe: piecesEmploye.expireLe,
      creeLe: piecesEmploye.createdAt,
    })
    .from(piecesEmploye)
    .innerJoin(employees, eq(employees.id, piecesEmploye.employeeId))
    .where(
      and(
        eq(piecesEmploye.organizationId, organizationId),
        isNull(piecesEmploye.deletedAt),
        eq(employees.actif, true),
      ),
    );

  const parSalarie = new Map<string, typeof lignes>();
  for (const l of lignes) parSalarie.set(l.employeeId, [...(parSalarie.get(l.employeeId) ?? []), l]);

  const resultat: EtatDossiers = { expirees: 0, bientot: 0, salaries: 0 };
  for (const pieces of parSalarie.values()) {
    const etats = etatsPieces(pieces, aujourdhui);
    let touche = false;
    for (const { etat } of etats.values()) {
      if (etat === "expiree") {
        resultat.expirees++;
        touche = true;
      } else if (etat === "expire_bientot") {
        resultat.bientot++;
        touche = true;
      }
    }
    if (touche) resultat.salaries++;
  }
  return resultat;
}

/** Natures présentes par collaborateur, pour la colonne « Dossier » de la liste. */
export async function naturesParSalarie(organizationId: string): Promise<Map<string, Set<NaturePiece>>> {
  const lignes = await db
    .select({ employeeId: piecesEmploye.employeeId, nature: piecesEmploye.nature })
    .from(piecesEmploye)
    .where(and(eq(piecesEmploye.organizationId, organizationId), isNull(piecesEmploye.deletedAt)));
  const carte = new Map<string, Set<NaturePiece>>();
  for (const l of lignes) {
    const ensemble = carte.get(l.employeeId) ?? new Set<NaturePiece>();
    ensemble.add(l.nature);
    carte.set(l.employeeId, ensemble);
  }
  return carte;
}

import "server-only";

import { createHash, randomInt } from "node:crypto";

import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs, organizations, users } from "@/db/schema";
import { chiffrer, dechiffrer } from "@/lib/chiffrement";
import { newId } from "@/lib/ids";
import { signerLien, verifierLien } from "@/lib/liens-publics";
import { prochainNumero, type Transaction } from "@/lib/sequences";
import { cheminDe, deposer, lireFichier, supprimer, urlSignee } from "@/lib/stockage";
import { archiverPour } from "@/modules/archives/creation";

import {
  demandesSignature,
  documents,
  evenementsSignature,
  signataires,
  signaturesEnregistrees,
  zonesSignature,
  type DemandeSignature,
  type ModeSignature,
  type Signataire,
} from "../schema";
import { composerPdfSigne, figerPdf } from "./pdf";
import {
  aInviter,
  CODE_ESSAIS_MAX,
  enCours,
  refusEnvoi,
  statutDeduit,
  verifierSaisie,
  type ModeTrace,
  type SaisieSignature,
  type SignatairePrepare,
  type TypeEvenement,
  type TypeZone,
  type Zone,
} from "./regles";
import { nomApplication } from "@/lib/reglages";

/** D'où vient un geste, pour la piste d'audit. */
export interface Origine {
  adresseIp: string | null;
  appareil: string | null;
}

/** Celui qui gère une demande : son auteur, ou qui administre les documents. */
export interface Gestionnaire {
  userId: string;
  nom: string;
  administre: boolean;
}

export const empreinteDe = (contenu: Uint8Array) => createHash("sha256").update(contenu).digest("hex");

const USAGE_CODE = "signature-code";
const nouveauCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

function evenement(
  tx: Transaction,
  d: { organizationId: string; id: string },
  e: { type: TypeEvenement; acteur: string; signataireId?: string | null; detail?: string | null; origine?: Origine },
) {
  return tx.insert(evenementsSignature).values({
    id: newId(),
    organizationId: d.organizationId,
    demandeId: d.id,
    signataireId: e.signataireId ?? null,
    type: e.type,
    acteur: e.acteur,
    detail: e.detail ?? null,
    adresseIp: e.origine?.adresseIp ?? null,
    appareil: e.origine?.appareil?.slice(0, 300) ?? null,
    // L'heure du geste, pas celle du début de transaction : deux gestes d'une même transaction gardent leur ordre.
    createdAt: sql`clock_timestamp()`,
  });
}

const tracer = (tx: Transaction, organizationId: string, userId: string, action: string, demandeId: string, apres: Record<string, unknown>) =>
  tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "demande_signature", entityId: demandeId, after: apres });

/** La demande, verrouillée : deux signatures au même instant passent l'une après l'autre. */
async function verrouiller(tx: Transaction, organizationId: string, demandeId: string): Promise<DemandeSignature> {
  const [d] = await tx
    .select()
    .from(demandesSignature)
    .where(and(eq(demandesSignature.id, demandeId), eq(demandesSignature.organizationId, organizationId), isNull(demandesSignature.deletedAt)))
    .for("update");
  if (!d) throw new Error("Demande de signature introuvable.");
  return d;
}

async function verrouillerPour(tx: Transaction, organizationId: string, demandeId: string, qui: Gestionnaire): Promise<DemandeSignature> {
  const d = await verrouiller(tx, organizationId, demandeId);
  if (d.userId !== qui.userId && !qui.administre) throw new Error("Demande de signature introuvable.");
  return d;
}

const equipeDe = (tx: Transaction | typeof db, demandeId: string) =>
  tx
    .select()
    .from(signataires)
    .where(and(eq(signataires.demandeId, demandeId), isNull(signataires.deletedAt)))
    .orderBy(asc(signataires.ordre));

async function zonesDe(tx: Transaction | typeof db, demandeId: string): Promise<Zone[]> {
  const lignes = await tx
    .select()
    .from(zonesSignature)
    .where(and(eq(zonesSignature.demandeId, demandeId), isNull(zonesSignature.deletedAt)))
    .orderBy(asc(zonesSignature.page), asc(zonesSignature.y), asc(zonesSignature.x));
  return lignes.map((z) => ({ id: z.id, signataireId: z.signataireId, type: z.type as TypeZone, page: z.page, x: z.x, y: z.y, largeur: z.largeur, hauteur: z.hauteur }));
}

const toucher = { updatedAt: sql`now()` };

// ------------------------------------------------------------- préparation

/**
 * Ouvre un brouillon sur un document de la bibliothèque, dont une copie PDF
 * est figée aussitôt : c'est elle que chacun lira et signera.
 */
export async function ouvrirDemandePour(organizationId: string, documentId: string, qui: Gestionnaire): Promise<{ id: string; reference: string }> {
  const [doc] = await db
    .select({ id: documents.id, nom: documents.nom, chemin: documents.chemin, typeMime: documents.typeMime })
    .from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.organizationId, organizationId), isNull(documents.deletedAt)));
  if (!doc) throw new Error("Document introuvable.");
  const contenu = doc.chemin ? await lireFichier(doc.chemin) : null;
  if (!contenu) throw new Error(`« ${doc.nom} » n'a pas de fichier joint : déposez son PDF pour le faire signer.`);

  const { pdf, pages } = await figerPdf(contenu, doc.typeMime ?? "");
  const id = newId();
  const depot = await deposer({ chemin: cheminDe(organizationId, id, "pdf"), contenu: new Uint8Array(pdf).buffer, typeMime: "application/pdf" });
  if (!depot.ok) throw new Error(depot.raison);

  try {
    return await db.transaction(async (tx) => {
      const exercice = String(new Date().getFullYear());
      const reference = await prochainNumero(tx, organizationId, { cle: "signature", prefix: `SIG-${exercice}-`, padding: 5, periode: exercice });
      const expireLe = new Date(Date.now() + 14 * 86_400_000);
      expireLe.setUTCHours(23, 59, 59, 0);
      await tx.insert(demandesSignature).values({
        id,
        organizationId,
        reference,
        documentId: doc.id,
        statut: "brouillon",
        expireLe,
        relanceJours: 3,
        userId: qui.userId,
        cheminOriginal: depot.chemin,
        empreinteOriginal: empreinteDe(pdf),
        pages,
      });
      await evenement(tx, { organizationId, id }, { type: "creation", acteur: qui.nom, detail: doc.nom });
      await tracer(tx, organizationId, qui.userId, "signature.preparer", id, { reference, document: doc.nom });
      return { id, reference };
    });
  } catch (erreur) {
    await supprimer(depot.chemin);
    throw erreur;
  }
}

export interface Preparation {
  mode: ModeSignature;
  expireLe: Date;
  relanceJours: number;
  codeSecurite: boolean;
  message: string | null;
  signataires: SignatairePrepare[];
  zones: Zone[];
}

/** Remplace l'équipe et les zones d'un brouillon par ce que montre l'éditeur. */
export async function enregistrerPreparationDans(tx: Transaction, organizationId: string, demandeId: string, p: Preparation, qui: Gestionnaire): Promise<void> {
  const d = await verrouillerPour(tx, organizationId, demandeId, qui);
  if (d.statut !== "brouillon") throw new Error("Cette demande est déjà partie : elle ne se modifie plus.");
  const ids = new Set(p.signataires.map((s) => s.id));
  if (ids.size !== p.signataires.length) throw new Error("Un signataire figure deux fois.");
  if (p.zones.some((z) => !ids.has(z.signataireId) || z.page > (d.pages ?? 0))) throw new Error("Une zone ne vise ni un signataire, ni une page du document.");

  const comptes = p.signataires.flatMap((s) => (s.userId ? [s.userId] : []));
  const noms = new Map<string, string>();
  if (comptes.length > 0) {
    const membres = await tx.execute<{ user_id: string; nom: string }>(sql`
      select m.user_id, u.full_name as nom from memberships m join users u on u.id = m.user_id
      where m.organization_id = ${organizationId} and m.status = 'actif' and ${inArray(sql`m.user_id`, comptes)}
    `);
    for (const m of membres) noms.set(m.user_id, m.nom);
    if (comptes.some((c) => !noms.has(c))) throw new Error("Un des collaborateurs choisis n'a plus de compte actif.");
  }

  // Un brouillon n'a engagé personne : ses lignes se remplacent pour de bon.
  await tx.delete(zonesSignature).where(eq(zonesSignature.demandeId, demandeId));
  await tx.delete(signataires).where(eq(signataires.demandeId, demandeId));
  if (p.signataires.length > 0) {
    await tx.insert(signataires).values(
      p.signataires.map((s, ordre) => ({
        id: s.id,
        organizationId,
        demandeId,
        // Un compte signe sous son nom, pas sous celui que l'éditeur enverrait.
        nom: s.userId ? noms.get(s.userId)! : s.nom.trim(),
        fonction: s.fonction,
        interne: s.userId !== null,
        userId: s.userId,
        email: s.userId ? null : s.email,
        telephone: s.userId ? null : s.telephone,
        ordre,
      })),
    );
  }
  if (p.zones.length > 0) await tx.insert(zonesSignature).values(p.zones.map((z) => ({ ...z, organizationId, demandeId })));
  await tx
    .update(demandesSignature)
    .set({ mode: p.mode, expireLe: p.expireLe, relanceJours: p.relanceJours, codeSecurite: p.codeSecurite, message: p.message, ...toucher })
    .where(eq(demandesSignature.id, demandeId));
}

/** Envoie le brouillon. Rend les signataires à prévenir maintenant. */
export async function envoyerDemandeDans(tx: Transaction, organizationId: string, demandeId: string, qui: Gestionnaire, origine?: Origine): Promise<{ reference: string; invites: string[] }> {
  const d = await verrouillerPour(tx, organizationId, demandeId, qui);
  if (d.statut !== "brouillon") throw new Error("Cette demande est déjà partie.");
  const [equipe, zones] = [await equipeDe(tx, demandeId), await zonesDe(tx, demandeId)];
  const refus = refusEnvoi(equipe, zones, d.expireLe);
  if (refus) throw new Error(refus);

  if (d.codeSecurite) {
    for (const s of equipe.filter((x) => !x.userId)) {
      await tx.update(signataires).set({ codeChiffre: chiffrer(nouveauCode(), USAGE_CODE) }).where(eq(signataires.id, s.id));
    }
  }
  await tx.update(demandesSignature).set({ statut: "envoyee", envoyeeLe: new Date(), ...toucher }).where(eq(demandesSignature.id, demandeId));
  await evenement(tx, d, { type: "envoi", acteur: qui.nom, detail: equipe.length === 1 ? "1 signataire" : `${equipe.length} signataires, ${d.mode === "sequentiel" ? "l'un après l'autre" : "tous en même temps"}`, origine });
  await tracer(tx, organizationId, qui.userId, "signature.demander", demandeId, { reference: d.reference, signataires: equipe.length });
  return { reference: d.reference, invites: await inviterDans(tx, d, equipe) };
}

async function inviterDans(tx: Transaction, d: DemandeSignature, equipe: Signataire[]): Promise<string[]> {
  const ids = aInviter(d.mode, equipe);
  if (ids.length > 0) await tx.update(signataires).set({ inviteLe: new Date(), ...toucher }).where(inArray(signataires.id, ids));
  return ids;
}

export async function supprimerBrouillonPour(organizationId: string, demandeId: string, qui: Gestionnaire): Promise<void> {
  const chemin = await db.transaction(async (tx) => {
    const d = await verrouillerPour(tx, organizationId, demandeId, qui);
    if (d.statut !== "brouillon") throw new Error("Une demande envoyée s'annule, elle ne se supprime pas.");
    await tx.update(demandesSignature).set({ deletedAt: new Date(), ...toucher }).where(eq(demandesSignature.id, demandeId));
    await tracer(tx, organizationId, qui.userId, "signature.supprimer_brouillon", demandeId, { reference: d.reference });
    return d.cheminOriginal;
  });
  if (chemin) await supprimer(chemin);
}

// ------------------------------------------------------------ gestes du demandeur

export async function annulerDemandeDans(tx: Transaction, organizationId: string, demandeId: string, motif: string, qui: Gestionnaire, origine?: Origine): Promise<{ reference: string; prevenir: string[] }> {
  const d = await verrouillerPour(tx, organizationId, demandeId, qui);
  if (!enCours(d.statut) && d.statut !== "expiree") throw new Error("Cette demande n'est plus en cours.");
  await tx.update(demandesSignature).set({ statut: "annulee", motifAnnulation: motif, ...toucher }).where(eq(demandesSignature.id, demandeId));
  await evenement(tx, d, { type: "annulation", acteur: qui.nom, detail: motif, origine });
  await tracer(tx, organizationId, qui.userId, "signature.annuler", demandeId, { reference: d.reference, motif });
  const equipe = await equipeDe(tx, demandeId);
  return { reference: d.reference, prevenir: equipe.flatMap((s) => (s.userId && s.inviteLe ? [s.userId] : [])) };
}

/** Reporte la date limite ; une demande expirée reprend là où elle en était. */
export async function prolongerDemandeDans(tx: Transaction, organizationId: string, demandeId: string, expireLe: Date, qui: Gestionnaire, origine?: Origine): Promise<void> {
  const d = await verrouillerPour(tx, organizationId, demandeId, qui);
  if (!enCours(d.statut) && d.statut !== "expiree") throw new Error("Cette demande n'est plus en cours.");
  if (!d.cheminOriginal) throw new Error("Cette ancienne demande ne se prolonge pas : préparez-en une nouvelle.");
  if (expireLe <= new Date()) throw new Error("Choisissez une date à venir.");
  const statut = statutDeduit(await equipeDe(tx, demandeId));
  await tx.update(demandesSignature).set({ expireLe, statut, ...toucher }).where(eq(demandesSignature.id, demandeId));
  await evenement(tx, d, { type: "prolongation", acteur: qui.nom, detail: `jusqu'au ${expireLe.toISOString().slice(0, 10).split("-").reverse().join("/")}`, origine });
}

/** Signataires dont on attend la signature : invités, ni signé ni refusé. */
const attendus = (equipe: Signataire[]) => equipe.filter((s) => s.inviteLe && !s.signeLe && !s.refuseLe);

/** Relance à la main, au plus une fois l'heure par signataire. */
export async function relancerDemandeDans(tx: Transaction, organizationId: string, demandeId: string, qui: Gestionnaire): Promise<string[]> {
  const d = await verrouillerPour(tx, organizationId, demandeId, qui);
  if (!enCours(d.statut) || d.expireLe <= new Date()) throw new Error("Cette demande n'est plus en cours.");
  const seuil = Date.now() - 3_600_000;
  const ids = attendus(await equipeDe(tx, demandeId))
    .filter((s) => (s.relanceLe ?? s.inviteLe)!.getTime() < seuil)
    .map((s) => s.id);
  if (ids.length === 0) throw new Error("Déjà prévenus il y a moins d'une heure : laissez-leur le temps d'ouvrir le document.");
  await tx.update(signataires).set({ relanceLe: new Date(), ...toucher }).where(inArray(signataires.id, ids));
  return ids;
}

/**
 * Corrige l'adresse ou le numéro d'un signataire extérieur qui n'a pas signé.
 * Le lien déjà parti cesse de valoir : il était peut-être chez quelqu'un d'autre.
 */
export async function corrigerSignataireDans(
  tx: Transaction,
  organizationId: string,
  signataireId: string,
  coordonnees: { email: string | null; telephone: string | null },
  qui: Gestionnaire,
  origine?: Origine,
): Promise<{ demandeId: string; renvoyer: boolean }> {
  const { d, s } = await signatairePour(tx, organizationId, signataireId, qui);
  await tx
    .update(signataires)
    .set({ ...coordonnees, lienVersion: s.lienVersion + 1, ...(s.codeChiffre ? { codeChiffre: chiffrer(nouveauCode(), USAGE_CODE), codeEchecs: 0 } : {}), ...toucher })
    .where(eq(signataires.id, s.id));
  await evenement(tx, d, { type: "coordonnees", acteur: qui.nom, signataireId: s.id, detail: `${s.nom} : ${[coordonnees.email, coordonnees.telephone].filter(Boolean).join(", ") || "aucune"} ; ancien lien annulé`, origine });
  return { demandeId: d.id, renvoyer: s.inviteLe !== null };
}

export async function renouvelerCodeDans(tx: Transaction, organizationId: string, signataireId: string, qui: Gestionnaire, origine?: Origine): Promise<{ demandeId: string }> {
  const { d, s } = await signatairePour(tx, organizationId, signataireId, qui);
  if (!s.codeChiffre) throw new Error("Cette demande n'exige pas de code.");
  await tx.update(signataires).set({ codeChiffre: chiffrer(nouveauCode(), USAGE_CODE), codeEchecs: 0, ...toucher }).where(eq(signataires.id, s.id));
  await evenement(tx, d, { type: "code", acteur: qui.nom, signataireId: s.id, detail: s.nom, origine });
  return { demandeId: d.id };
}

async function signatairePour(tx: Transaction, organizationId: string, signataireId: string, qui: Gestionnaire) {
  const [vise] = await tx.select({ demandeId: signataires.demandeId }).from(signataires).where(and(eq(signataires.id, signataireId), eq(signataires.organizationId, organizationId), isNull(signataires.deletedAt)));
  if (!vise) throw new Error("Signataire introuvable.");
  const d = await verrouillerPour(tx, organizationId, vise.demandeId, qui);
  const s = (await equipeDe(tx, d.id)).find((x) => x.id === signataireId)!;
  if (s.userId) throw new Error("Un collaborateur signe depuis son compte : il n'a ni lien ni code.");
  if (!enCours(d.statut) || s.signeLe || s.refuseLe) throw new Error("Ce signataire n'a plus à signer.");
  return { d, s };
}

// -------------------------------------------------------- accès du signataire

const OBJET_LIEN = "signature";
/** Le lien survit à la demande : le signataire y retrouve son exemplaire signé. La date limite, elle, se lit en base. */
const LIEN_JOURS = 730;

export function jetonSignataire(s: Pick<Signataire, "id" | "organizationId" | "lienVersion">): string {
  return signerLien([OBJET_LIEN, s.organizationId, s.id, String(s.lienVersion)], LIEN_JOURS);
}

export type Acces = { par: "lien"; jeton: string; code?: string | null } | { par: "compte"; organizationId: string; userId: string; signataireId: string };

interface Place {
  demande: DemandeSignature;
  signataire: Signataire;
}

/**
 * La place que cet accès ouvre, ou `null`. Le code n'est PAS vérifié ici :
 * voir `exigerCode`.
 */
async function placeDe(acces: Acces): Promise<Place | null> {
  let filtre;
  if (acces.par === "lien") {
    const parties = verifierLien(acces.jeton);
    if (!parties || parties.length !== 4 || parties[0] !== OBJET_LIEN) return null;
    const [, organizationId, id, version] = parties;
    filtre = and(eq(signataires.organizationId, organizationId), eq(signataires.id, id), eq(signataires.lienVersion, Number(version)), isNull(signataires.userId));
  } else {
    filtre = and(eq(signataires.organizationId, acces.organizationId), eq(signataires.id, acces.signataireId), eq(signataires.userId, acces.userId));
  }
  const [ligne] = await db
    .select({ demande: demandesSignature, signataire: signataires })
    .from(signataires)
    .innerJoin(demandesSignature, eq(demandesSignature.id, signataires.demandeId))
    .where(and(filtre, isNull(signataires.deletedAt), isNull(demandesSignature.deletedAt)));
  if (!ligne || ligne.demande.statut === "brouillon" || !ligne.demande.cheminOriginal) return null;
  return ligne;
}

export type VerdictCode = "ok" | "requis" | "faux" | "bloque";

/**
 * Le code à six chiffres, quand il y en a un. Cinq erreurs ferment la place
 * jusqu'à ce que le demandeur en donne un nouveau : un million de
 * combinaisons ne s'essaient pas à cinq coups.
 */
async function exigerCode(acces: Acces, place: Place, origine: Origine): Promise<VerdictCode> {
  if (acces.par === "compte" || !place.signataire.codeChiffre) return "ok";
  const saisi = (acces.code ?? "").replace(/\s/g, "");
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(signataires).where(eq(signataires.id, place.signataire.id)).for("update");
    if (!s?.codeChiffre) return "ok";
    if (s.codeEchecs >= CODE_ESSAIS_MAX) return "bloque";
    if (!saisi) return "requis";
    if (saisi === dechiffrer(s.codeChiffre, USAGE_CODE)) {
      if (s.codeEchecs > 0) await tx.update(signataires).set({ codeEchecs: 0 }).where(eq(signataires.id, s.id));
      return "ok";
    }
    await tx.update(signataires).set({ codeEchecs: s.codeEchecs + 1 }).where(eq(signataires.id, s.id));
    await evenement(tx, place.demande, { type: "code_errone", acteur: s.nom, signataireId: s.id, detail: `essai ${s.codeEchecs + 1} sur ${CODE_ESSAIS_MAX}`, origine });
    return s.codeEchecs + 1 >= CODE_ESSAIS_MAX ? "bloque" : "faux";
  });
}

const REFUS_CODE: Record<Exclude<VerdictCode, "ok">, string> = {
  requis: "Entrez le code de sécurité à six chiffres.",
  faux: "Code incorrect. Vérifiez-le auprès de la personne qui vous l'a donné.",
  bloque: "Trop d'essais : demandez un nouveau code à la personne qui vous a écrit.",
};

async function placeOuverte(acces: Acces, origine: Origine): Promise<Place> {
  const place = await placeDe(acces);
  if (!place) throw new Error("Ce lien n'est plus valable. Demandez-en un nouveau à la personne qui vous a écrit.");
  const verdict = await exigerCode(acces, place, origine);
  if (verdict !== "ok") throw new Error(REFUS_CODE[verdict]);
  return place;
}

/** Pourquoi cette place ne signe pas (encore, ou plus) ; `null` quand c'est à elle. */
export type Empechement = "signe" | "refuse" | "expiree" | "annulee" | "refusee" | "attente" | "terminee";

function empechement({ demande, signataire }: Place, maintenant = new Date()): Empechement | null {
  if (signataire.signeLe) return demande.statut === "signee" ? "terminee" : "signe";
  if (signataire.refuseLe) return "refuse";
  if (demande.statut === "annulee") return "annulee";
  if (demande.statut === "refusee") return "refusee";
  if (demande.statut === "expiree" || demande.expireLe <= maintenant) return "expiree";
  return signataire.inviteLe ? null : "attente";
}

export interface Seuil {
  entreprise: string;
  demandeur: string;
  nom: string;
  codeRequis: boolean;
}

/** Ce qu'on montre avant le code : qui écrit, à qui. Ni le titre du document, ni ses signataires. */
export async function seuilSignature(acces: Acces): Promise<Seuil | null> {
  const place = await placeDe(acces);
  if (!place) return null;
  const { entreprise, demandeur } = await presentation(place.demande);
  return { entreprise, demandeur, nom: place.signataire.nom, codeRequis: acces.par === "lien" && place.signataire.codeChiffre !== null };
}

async function presentation(d: DemandeSignature): Promise<{ entreprise: string; demandeur: string; document: string }> {
  const [l] = await db
    .select({ entreprise: organizations.name, demandeur: users.fullName, document: documents.nom })
    .from(demandesSignature)
    .innerJoin(organizations, eq(organizations.id, demandesSignature.organizationId))
    .innerJoin(documents, eq(documents.id, demandesSignature.documentId))
    .leftJoin(users, eq(users.id, demandesSignature.userId))
    .where(eq(demandesSignature.id, d.id));
  return { entreprise: l.entreprise, demandeur: l.demandeur ?? l.entreprise, document: l.document };
}

/** Une marque déjà posée par un autre, montrée au suivant à sa place sur la page. */
export interface MarquePosee {
  zone: Zone;
  nom: string;
  fonction: string | null;
  mode: ModeTrace;
  valeur: string | null;
  signeLe: string;
}

export interface VueSignataire {
  reference: string;
  document: string;
  entreprise: string;
  demandeur: string;
  message: string | null;
  nom: string;
  fonction: string | null;
  expireLe: string;
  pages: number;
  empechement: Empechement | null;
  zones: Zone[];
  marques: MarquePosee[];
  /** La signature gardée par ce compte ; jamais proposée à qui arrive par un lien. */
  gardee: { signature: string; paraphe: string | null } | null;
  /** PDF à lire : la copie figée, ou l'exemplaire signé une fois tout le monde passé. */
  url: string | null;
}

function marquesPosees(equipe: Signataire[], zones: Zone[]): MarquePosee[] {
  const parId = new Map(equipe.map((s) => [s.id, s]));
  return zones.flatMap((zone) => {
    const s = parId.get(zone.signataireId);
    if (!s?.signeLe) return [];
    const valeur = zone.type === "signature" ? s.signature : zone.type === "paraphe" ? s.paraphe : zone.type === "mention" ? (s.reponses[zone.id] ?? null) : null;
    return [{ zone, nom: s.nom, fonction: s.fonction, mode: (s.signatureMode ?? "tapee") as ModeTrace, valeur, signeLe: s.signeLe.toISOString() }];
  });
}

/** Ouvre le document au signataire et note sa première lecture. */
export async function ouvrirPourSigner(acces: Acces, origine: Origine): Promise<VueSignataire> {
  const place = await placeOuverte(acces, origine);
  const { demande: d, signataire: s } = place;
  const bloque = empechement(place);
  if (!bloque && !s.consulteLe) {
    await db.transaction(async (tx) => {
      const [premiere] = await tx.update(signataires).set({ consulteLe: new Date() }).where(and(eq(signataires.id, s.id), isNull(signataires.consulteLe))).returning({ id: signataires.id });
      if (premiere) await evenement(tx, d, { type: "consultation", acteur: s.nom, signataireId: s.id, origine });
    });
  }
  const [infos, equipe, zones] = await Promise.all([presentation(d), equipeDe(db, d.id), zonesDe(db, d.id)]);
  // Annulée, refusée, expirée, pas encore son tour : le document ne se montre pas (ou plus).
  const lisible = bloque === null || bloque === "signe" || bloque === "terminee";
  const chemin = bloque === "terminee" ? ((await produireFinal(d.organizationId, d.id).catch(() => null)) ?? d.cheminOriginal) : d.cheminOriginal;
  const gardee = acces.par === "compte" && bloque === null ? await signatureGardee(acces.organizationId, acces.userId) : null;
  return {
    reference: d.reference,
    ...infos,
    message: d.message,
    nom: s.nom,
    fonction: s.fonction,
    expireLe: d.expireLe.toISOString(),
    pages: d.pages ?? 1,
    empechement: bloque,
    zones: bloque === null ? zones.filter((z) => z.signataireId === s.id) : [],
    marques: lisible && bloque !== "terminee" ? marquesPosees(equipe, zones) : [],
    gardee,
    url: lisible && chemin ? await urlSignee(chemin) : null,
  };
}

const PHRASE_EMPECHEMENT: Record<Empechement, string> = {
  signe: "Vous avez déjà signé ce document.",
  terminee: "Vous avez déjà signé ce document.",
  refuse: "Vous avez refusé de signer ce document.",
  expiree: "La date limite est passée : demandez au demandeur de la reporter.",
  annulee: "Cette demande a été annulée.",
  refusee: "Un autre signataire a refusé : cette demande est close.",
  attente: "Ce n'est pas encore votre tour de signer.",
};

export interface Suite {
  organizationId: string;
  demandeId: string;
  reference: string;
  nom: string;
  demandeurUserId: string | null;
  invites: string[];
  complete: boolean;
}

/** Appose la signature. L'étape suivante — inviter, produire le PDF — revient à l'appelant, après la transaction. */
export async function signerPour(acces: Acces, saisie: SaisieSignature, garder: boolean, origine: Origine): Promise<Suite> {
  const ouverte = await placeOuverte(acces, origine);
  return db.transaction(async (tx) => {
    const d = await verrouiller(tx, ouverte.demande.organizationId, ouverte.demande.id);
    const equipe = await equipeDe(tx, d.id);
    const s = equipe.find((x) => x.id === ouverte.signataire.id);
    // Relu sous verrou : le lien a pu être annulé, la demande close, entre-temps.
    if (!s || s.lienVersion !== ouverte.signataire.lienVersion) throw new Error("Ce lien n'est plus valable.");
    const bloque = empechement({ demande: d, signataire: s });
    if (bloque) throw new Error(PHRASE_EMPECHEMENT[bloque]);
    const zones = (await zonesDe(tx, d.id)).filter((z) => z.signataireId === s.id);
    const v = verifierSaisie(saisie, zones);
    if (!v.ok) throw new Error(v.message);

    const maintenant = new Date();
    const pose = {
      signeLe: maintenant,
      signeDepuis: origine.adresseIp,
      appareil: origine.appareil?.slice(0, 300) ?? null,
      signatureMode: v.valeur.mode,
      signature: v.valeur.signature,
      paraphe: v.valeur.paraphe,
      reponses: v.valeur.mentions,
    };
    await tx.update(signataires).set({ ...pose, version: sql`${signataires.version} + 1`, ...toucher }).where(eq(signataires.id, s.id));
    await evenement(tx, d, { type: "signature", acteur: s.nom, signataireId: s.id, detail: v.valeur.mode === "dessinee" ? "signature dessinée, accord donné" : "nom tapé, accord donné", origine });

    // Seule une signature dessinée se garde : un nom tapé se retape.
    if (garder && acces.par === "compte" && v.valeur.mode === "dessinee") {
      const { signature, paraphe } = v.valeur;
      await tx
        .insert(signaturesEnregistrees)
        .values({ id: newId(), organizationId: d.organizationId, userId: acces.userId, signature, paraphe })
        .onConflictDoUpdate({
          target: [signaturesEnregistrees.organizationId, signaturesEnregistrees.userId],
          set: { signature, ...(paraphe ? { paraphe } : {}), deletedAt: null, version: sql`${signaturesEnregistrees.version} + 1`, ...toucher },
        });
    }

    const apres = equipe.map((x) => (x.id === s.id ? { ...x, ...pose } : x));
    const statut = statutDeduit(apres);
    const complete = statut === "signee";
    await tx
      .update(demandesSignature)
      .set({ statut, signeeLe: complete ? maintenant : null, version: sql`${demandesSignature.version} + 1`, ...toucher })
      .where(eq(demandesSignature.id, d.id));
    if (complete) await evenement(tx, d, { type: "achevement", acteur: nomApplication() });
    const invites = complete ? [] : await inviterDans(tx, d, apres);
    return { organizationId: d.organizationId, demandeId: d.id, reference: d.reference, nom: s.nom, demandeurUserId: d.userId, invites, complete };
  });
}

/** Refuse de signer, avec un motif : la demande s'arrête pour tout le monde. */
export async function refuserPour(acces: Acces, motif: string, origine: Origine): Promise<Suite> {
  const ouverte = await placeOuverte(acces, origine);
  return db.transaction(async (tx) => {
    const d = await verrouiller(tx, ouverte.demande.organizationId, ouverte.demande.id);
    const s = (await equipeDe(tx, d.id)).find((x) => x.id === ouverte.signataire.id);
    if (!s || s.lienVersion !== ouverte.signataire.lienVersion) throw new Error("Ce lien n'est plus valable.");
    const bloque = empechement({ demande: d, signataire: s });
    if (bloque) throw new Error(PHRASE_EMPECHEMENT[bloque]);
    await tx
      .update(signataires)
      .set({ refuseLe: new Date(), motifRefus: motif, signeDepuis: origine.adresseIp, appareil: origine.appareil?.slice(0, 300) ?? null, ...toucher })
      .where(eq(signataires.id, s.id));
    await tx.update(demandesSignature).set({ statut: "refusee", ...toucher }).where(eq(demandesSignature.id, d.id));
    await evenement(tx, d, { type: "refus", acteur: s.nom, signataireId: s.id, detail: motif, origine });
    return { organizationId: d.organizationId, demandeId: d.id, reference: d.reference, nom: s.nom, demandeurUserId: d.userId, invites: [], complete: false };
  });
}

export async function signatureGardee(organizationId: string, userId: string): Promise<{ signature: string; paraphe: string | null } | null> {
  const [g] = await db
    .select({ signature: signaturesEnregistrees.signature, paraphe: signaturesEnregistrees.paraphe })
    .from(signaturesEnregistrees)
    .where(and(eq(signaturesEnregistrees.organizationId, organizationId), eq(signaturesEnregistrees.userId, userId), isNull(signaturesEnregistrees.deletedAt)));
  return g ?? null;
}

/** Oublie la signature gardée. Celles déjà apposées restent sur leurs documents. */
export async function oublierSignature(organizationId: string, userId: string): Promise<void> {
  await db.delete(signaturesEnregistrees).where(and(eq(signaturesEnregistrees.organizationId, organizationId), eq(signaturesEnregistrees.userId, userId)));
}

// ---------------------------------------------------------------- PDF signé

/**
 * Produit le PDF signé et son certificat, puis l'archive chez le demandeur.
 * Rejouable : si le dépôt a échoué au moment de la dernière signature, la
 * première ouverture le refait. Rend sa clé, ou `null` tant que tous n'ont
 * pas signé.
 */
export async function produireFinal(organizationId: string, demandeId: string): Promise<string | null> {
  const [d] = await db.select().from(demandesSignature).where(and(eq(demandesSignature.id, demandeId), eq(demandesSignature.organizationId, organizationId), isNull(demandesSignature.deletedAt)));
  if (!d || d.statut !== "signee" || !d.cheminOriginal || !d.signeeLe) return null;
  if (d.cheminFinal) return d.cheminFinal;

  const original = await lireFichier(d.cheminOriginal);
  if (!original) throw new Error("La copie du document à signer est introuvable dans le dépôt.");
  if (empreinteDe(original) !== d.empreinteOriginal) throw new Error("La copie du document a changé depuis l'envoi : le PDF signé ne peut pas être produit.");

  const [infos, equipe, zones, evenements] = await Promise.all([presentation(d), equipeDe(db, d.id), zonesDe(db, d.id), evenementsDe(d.id)]);
  const pdf = await composerPdfSigne(original, {
    reference: d.reference,
    ...infos,
    envoyeeLe: d.envoyeeLe,
    acheveeLe: d.signeeLe,
    empreinteOriginal: d.empreinteOriginal,
    pages: d.pages ?? 1,
    zones,
    signataires: equipe.map((s) => ({
      id: s.id,
      nom: s.nom,
      fonction: s.fonction,
      interne: s.userId !== null,
      email: s.email,
      telephone: s.telephone,
      signeLe: s.signeLe!,
      mode: s.signatureMode as ModeTrace,
      signature: s.signature!,
      paraphe: s.paraphe,
      reponses: s.reponses,
      adresseIp: s.signeDepuis,
      appareil: s.appareil,
      parCode: s.codeChiffre !== null,
    })),
    evenements,
  });

  const contenu = new Uint8Array(pdf).buffer;
  const depot = await deposer({ chemin: cheminDe(organizationId, newId(), "pdf"), contenu, typeMime: "application/pdf" });
  if (!depot.ok) throw new Error(depot.raison);
  const [pose] = await db
    .update(demandesSignature)
    .set({ cheminFinal: depot.chemin, empreinteFinal: empreinteDe(pdf), ...toucher })
    .where(and(eq(demandesSignature.id, d.id), isNull(demandesSignature.cheminFinal)))
    .returning({ id: demandesSignature.id });
  if (!pose) {
    // Un autre passage l'a produit entre-temps : le sien fait foi.
    await supprimer(depot.chemin);
    const [autre] = await db.select({ chemin: demandesSignature.cheminFinal }).from(demandesSignature).where(eq(demandesSignature.id, d.id));
    return autre?.chemin ?? null;
  }

  if (d.userId) {
    // L'archive est un plus : un espace plein ne doit pas priver les signataires de leur exemplaire.
    try {
      const { numeros } = await archiverPour(organizationId, d.userId, {
        titre: `${infos.document} (signé, ${d.reference})`,
        dossier: "Documents signés",
        description: `Signé par ${equipe.map((s) => s.nom).join(", ")}. Certificat de preuve joint.`,
        fichiers: [{ nom: `${d.reference}-signe.pdf`, typeMime: "application/pdf", contenu }],
      });
      await db.update(demandesSignature).set({ archiveNumero: numeros[0] }).where(eq(demandesSignature.id, d.id));
    } catch (erreur) {
      console.error(`Signature ${d.reference} : archivage impossible`, erreur);
    }
  }
  return depot.chemin;
}

function evenementsDe(demandeId: string) {
  return db
    .select({ le: evenementsSignature.createdAt, type: evenementsSignature.type, acteur: evenementsSignature.acteur, detail: evenementsSignature.detail, adresseIp: evenementsSignature.adresseIp, appareil: evenementsSignature.appareil })
    .from(evenementsSignature)
    .where(eq(evenementsSignature.demandeId, demandeId))
    .orderBy(asc(evenementsSignature.createdAt), asc(evenementsSignature.id));
}

// ------------------------------------------------------------------ lectures

export interface DetailDemande {
  demande: DemandeSignature;
  document: string;
  demandeur: string;
  entreprise: string;
  /** Gère-t-on la demande, ou la lit-on parce qu'on la signe ? */
  gere: boolean;
  equipe: (Signataire & { code: string | null; jeton: string | null })[];
  zones: Zone[];
  marques: MarquePosee[];
  evenements: Awaited<ReturnType<typeof evenementsDe>>;
}

/** Une demande, à qui la gère ou la signe. Code et lien personnel ne descendent qu'à qui la gère. */
export async function detailDemande(organizationId: string, demandeId: string, qui: Gestionnaire): Promise<DetailDemande | null> {
  const [d] = await db.select().from(demandesSignature).where(and(eq(demandesSignature.id, demandeId), eq(demandesSignature.organizationId, organizationId), isNull(demandesSignature.deletedAt)));
  if (!d) return null;
  const equipe = await equipeDe(db, d.id);
  const gere = d.userId === qui.userId || qui.administre;
  if (!gere && (d.statut === "brouillon" || !equipe.some((s) => s.userId === qui.userId && s.inviteLe))) return null;
  const [infos, zones, evenements] = await Promise.all([presentation(d), zonesDe(db, d.id), evenementsDe(d.id)]);
  return {
    demande: d,
    ...infos,
    gere,
    equipe: equipe.map((s) => ({
      ...s,
      code: gere && s.codeChiffre && !s.signeLe ? dechiffrer(s.codeChiffre, USAGE_CODE) : null,
      jeton: gere && !s.userId ? jetonSignataire(s) : null,
    })),
    zones,
    marques: marquesPosees(equipe, zones),
    evenements,
  };
}

/** Adresse du PDF : l'exemplaire signé quand il existe, sinon la copie figée. */
export async function urlDemande(organizationId: string, demandeId: string, qui: Gestionnaire, original = false): Promise<string | null> {
  const detail = await detailDemande(organizationId, demandeId, qui);
  if (!detail) return null;
  const final = original ? null : await produireFinal(organizationId, demandeId);
  const chemin = final ?? detail.demande.cheminOriginal;
  return chemin ? urlSignee(chemin) : null;
}

export interface ASigner {
  signataireId: string;
  reference: string;
  document: string;
  demandeur: string | null;
  expireLe: Date;
}

/** Ce que ce compte doit signer maintenant. */
export async function aSignerPar(organizationId: string, userId: string): Promise<ASigner[]> {
  return db
    .select({ signataireId: signataires.id, reference: demandesSignature.reference, document: documents.nom, demandeur: users.fullName, expireLe: demandesSignature.expireLe })
    .from(signataires)
    .innerJoin(demandesSignature, eq(demandesSignature.id, signataires.demandeId))
    .innerJoin(documents, eq(documents.id, demandesSignature.documentId))
    .leftJoin(users, eq(users.id, demandesSignature.userId))
    .where(
      and(
        eq(signataires.organizationId, organizationId),
        eq(signataires.userId, userId),
        isNull(signataires.deletedAt),
        isNull(signataires.signeLe),
        isNull(signataires.refuseLe),
        sql`${signataires.inviteLe} is not null`,
        isNull(demandesSignature.deletedAt),
        inArray(demandesSignature.statut, ["envoyee", "partielle"]),
        sql`${demandesSignature.expireLe} > now()`,
      ),
    )
    .orderBy(asc(demandesSignature.expireLe));
}

/** Pour l'envoi : la demande et ces signataires, avec leur lien. */
export async function pourEnvoi(organizationId: string, ids: readonly string[]) {
  if (ids.length === 0) return [];
  const lignes = await db
    .select({ s: signataires, d: demandesSignature, document: documents.nom, entreprise: organizations.name, demandeur: users.fullName })
    .from(signataires)
    .innerJoin(demandesSignature, eq(demandesSignature.id, signataires.demandeId))
    .innerJoin(documents, eq(documents.id, demandesSignature.documentId))
    .innerJoin(organizations, eq(organizations.id, demandesSignature.organizationId))
    .leftJoin(users, eq(users.id, demandesSignature.userId))
    .where(and(eq(signataires.organizationId, organizationId), inArray(signataires.id, [...ids])));
  return lignes.map((l) => ({ ...l, jeton: l.s.userId ? null : jetonSignataire(l.s) }));
}

export async function signatairesDeDemande(demandeId: string): Promise<Signataire[]> {
  return equipeDe(db, demandeId);
}

export async function noterEvenement(
  organizationId: string,
  demandeId: string,
  e: { type: TypeEvenement; acteur: string; signataireId?: string | null; detail?: string | null },
): Promise<void> {
  await db.transaction((tx) => evenement(tx, { organizationId, id: demandeId }, e));
}

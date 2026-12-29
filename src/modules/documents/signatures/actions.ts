"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { contexteRequete } from "@/lib/audit";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut, refusDroit } from "@/lib/droits/garde";
import { stockageConfigure } from "@/lib/stockage";
import { refusTailleFichier } from "@/lib/taille-fichiers";
import { resoudreTeleversements } from "@/lib/televersements";
import { normaliserAdresseEmail, normaliserTelephone } from "@/modules/communication/calcul";
import { notifier } from "@/modules/communication/notifications";

import { creerDocumentPour } from "../creation";
import {
  annulerDemandeDans,
  corrigerSignataireDans,
  enregistrerPreparationDans,
  envoyerDemandeDans,
  oublierSignature,
  ouvrirDemandePour,
  prolongerDemandeDans,
  relancerDemandeDans,
  renouvelerCodeDans,
  supprimerBrouillonPour,
  urlDemande,
  type Gestionnaire,
  type Origine,
} from "./donnees";
import { prevenirSignataires } from "./envoi";
import { COTE_MIN, ECHELLE, motifValide, SIGNATAIRES_MAX, TYPES_ZONE, ZONES_MAX } from "./regles";

/** Gestes du demandeur : préparer, envoyer, relancer, prolonger, annuler. */

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Signatures : opération refusée", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

async function acteur(): Promise<{ organizationId: string; qui: Gestionnaire; origine: Origine }> {
  const session = await exigerEntreprise();
  const { ipAddress, userAgent } = await contexteRequete();
  return {
    organizationId: session.organizationId,
    qui: { userId: session.userId, nom: session.nom, administre: await peut("documents.gerer") },
    origine: { adresseIp: ipAddress, appareil: userAgent },
  };
}

function rafraichir() {
  revalidatePath("/documents", "layout");
  revalidatePath("/a-signer", "layout");
}

/** Ouvre un brouillon sur un document choisi ou joint, et mène à l'éditeur. */
export async function preparerDemande(_avant: { erreur?: string }, donnees: FormData): Promise<{ erreur?: string }> {
  const refus = await refusDroit("documents.signature.demander");
  if (refus) return refus;
  if (!stockageConfigure()) return { erreur: "Le dépôt de fichiers n'est pas configuré (STOCKAGE_LOCAL) : rien ne peut être signé." };
  const { organizationId, qui } = await acteur();

  const perdu = await resoudreTeleversements(donnees);
  if (perdu) return { erreur: perdu };
  const brut = donnees.get("fichier");
  let id: string;
  try {
    let documentId = String(donnees.get("documentId") ?? "");
    if (brut instanceof File && brut.size > 0) {
      const lourd = refusTailleFichier(brut.name, brut.size);
      if (lourd) return { erreur: lourd };
      if (!["application/pdf", "image/jpeg", "image/png"].includes(brut.type)) {
        return { erreur: "Seuls un PDF ou une image (JPEG, PNG) se signent. Depuis Word ou Excel : « Enregistrer sous », PDF." };
      }
      const nom = String(donnees.get("nom") ?? "").trim().slice(0, 200) || brut.name.replace(/\.[^.]+$/, "");
      const cree = await creerDocumentPour(
        organizationId,
        { nom, categorie: "À signer", visibilite: "restreint", fichier: { nom: brut.name, typeMime: brut.type, contenu: await brut.arrayBuffer() } },
        qui.userId,
      );
      documentId = cree.id;
    }
    if (!UUID.test(documentId)) return { erreur: "Joignez le document à faire signer, ou choisissez-le dans la bibliothèque." };
    ({ id } = await ouvrirDemandePour(organizationId, documentId, qui));
  } catch (erreur) {
    return { erreur: lisible(erreur) };
  }
  rafraichir();
  redirect(`/documents/signatures/${id}`);
}

const facultatif = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

const cote = z.number().int().min(COTE_MIN).max(ECHELLE);
const position = z.number().int().min(0).max(ECHELLE);

const schemaPreparation = z.object({
  mode: z.enum(["sequentiel", "parallele"]),
  echeance: z.string().regex(DATE_ISO, "Indiquez la date limite."),
  relanceJours: z.number().int().min(0).max(30),
  codeSecurite: z.boolean(),
  message: facultatif(500),
  signataires: z
    .array(
      z.object({
        id: z.string().regex(UUID),
        nom: z.string().trim().max(120),
        fonction: facultatif(120),
        userId: z.string().regex(UUID).nullable(),
        email: facultatif(200),
        telephone: facultatif(40),
      }),
    )
    .max(SIGNATAIRES_MAX, `Au plus ${SIGNATAIRES_MAX} signataires par demande.`),
  zones: z
    .array(
      z
        .object({ id: z.string().regex(UUID), signataireId: z.string().regex(UUID), type: z.enum(TYPES_ZONE), page: z.number().int().min(1), x: position, y: position, largeur: cote, hauteur: cote })
        .refine((v) => v.x + v.largeur <= ECHELLE && v.y + v.hauteur <= ECHELLE, "Une zone dépasse de la page."),
    )
    .max(ZONES_MAX, "Trop de zones sur ce document."),
});

export type SaisiePreparation = z.input<typeof schemaPreparation>;

/** Fin de la journée choisie, à Abidjan (UTC). */
const finDeJournee = (jour: string) => new Date(`${jour}T23:59:59Z`);

function coordonneesDe(s: { nom?: string; email: string | null; telephone: string | null }): { email: string | null; telephone: string | null } {
  const qui = s.nom ? ` de ${s.nom}` : "";
  const email = s.email ? normaliserAdresseEmail(s.email) : null;
  if (s.email && !email) throw new Error(`L'adresse e-mail${qui} est incorrecte.`);
  const telephone = s.telephone ? normaliserTelephone(s.telephone) : null;
  if (s.telephone && !telephone) throw new Error(`Le numéro${qui} est incorrect : dix chiffres, ou l'indicatif du pays.`);
  return { email, telephone: telephone && `+${telephone}` };
}

/** Enregistre le brouillon ; `envoyer` le fait partir dans la foulée. */
export async function enregistrerPreparation(demandeId: string, saisie: SaisiePreparation, envoyer: boolean): Promise<Resultat> {
  const refus = await refusDroit("documents.signature.demander");
  if (refus) return { ok: false, message: refus.erreur };
  const analyse = schemaPreparation.safeParse(saisie);
  if (!UUID.test(demandeId) || !analyse.success) return { ok: false, message: analyse.success ? "Demande introuvable." : analyse.error.issues[0].message };
  const { organizationId, qui, origine } = await acteur();
  const { echeance, ...p } = analyse.data;
  try {
    const preparation = { ...p, expireLe: finDeJournee(echeance), signataires: p.signataires.map((s) => ({ ...s, ...(s.userId ? { email: null, telephone: null } : coordonneesDe(s)) })) };
    const envoi = await db.transaction(async (tx) => {
      await enregistrerPreparationDans(tx, organizationId, demandeId, preparation, qui);
      return envoyer ? envoyerDemandeDans(tx, organizationId, demandeId, qui, origine) : null;
    });
    if (!envoi) {
      rafraichir();
      return { ok: true, message: "Brouillon enregistré." };
    }
    const { aTransmettre } = await prevenirSignataires(organizationId, envoi.invites, "invitation");
    rafraichir();
    return { ok: true, message: aTransmettre.length > 0 ? `${envoi.reference} est prête. Transmettez son lien à ${aTransmettre.join(", ")}.` : `${envoi.reference} est partie.` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function supprimerBrouillon(demandeId: string): Promise<Resultat> {
  if (!UUID.test(demandeId)) return { ok: false, message: "Demande introuvable." };
  const { organizationId, qui } = await acteur();
  try {
    await supprimerBrouillonPour(organizationId, demandeId, qui);
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
  rafraichir();
  redirect("/documents/signatures");
}

export async function annulerDemande(demandeId: string, motif: string): Promise<Resultat> {
  const propre = motifValide(motif);
  if (!UUID.test(demandeId)) return { ok: false, message: "Demande introuvable." };
  if (!propre) return { ok: false, message: "Dites en quelques mots pourquoi vous annulez." };
  const { organizationId, qui, origine } = await acteur();
  try {
    const { reference, prevenir } = await db.transaction((tx) => annulerDemandeDans(tx, organizationId, demandeId, propre, qui, origine));
    await notifier(organizationId, prevenir.filter((u) => u !== qui.userId), { categorie: "signature", titre: `Demande de signature annulée : ${reference}`, corps: propre, lien: `/documents/signatures/${demandeId}` });
    rafraichir();
    return { ok: true, message: "Demande annulée. Les liens envoyés ne permettent plus de signer." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function prolongerDemande(demandeId: string, echeance: string): Promise<Resultat> {
  if (!UUID.test(demandeId) || !DATE_ISO.test(echeance)) return { ok: false, message: "Choisissez la nouvelle date limite." };
  const { organizationId, qui, origine } = await acteur();
  try {
    await db.transaction((tx) => prolongerDemandeDans(tx, organizationId, demandeId, finDeJournee(echeance), qui, origine));
    rafraichir();
    return { ok: true, message: `Date limite reportée au ${echeance.split("-").reverse().join("/")}.` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function relancerDemande(demandeId: string): Promise<Resultat> {
  if (!UUID.test(demandeId)) return { ok: false, message: "Demande introuvable." };
  const { organizationId, qui } = await acteur();
  try {
    const ids = await db.transaction((tx) => relancerDemandeDans(tx, organizationId, demandeId, qui));
    const { aTransmettre } = await prevenirSignataires(organizationId, ids, "relance");
    rafraichir();
    return { ok: true, message: aTransmettre.length > 0 ? `Transmettez vous-même le lien à ${aTransmettre.join(", ")}.` : `${ids.length} signataire${ids.length > 1 ? "s relancés" : " relancé"}.` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function corrigerSignataire(signataireId: string, saisie: { email: string; telephone: string }): Promise<Resultat> {
  if (!UUID.test(signataireId)) return { ok: false, message: "Signataire introuvable." };
  const { organizationId, qui, origine } = await acteur();
  try {
    const coordonnees = coordonneesDe({ email: String(saisie.email).trim() || null, telephone: String(saisie.telephone).trim() || null });
    const { renvoyer } = await db.transaction((tx) => corrigerSignataireDans(tx, organizationId, signataireId, coordonnees, qui, origine));
    if (renvoyer) await prevenirSignataires(organizationId, [signataireId], "invitation");
    rafraichir();
    return { ok: true, message: "Coordonnées corrigées. L'ancien lien ne fonctionne plus." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function renouvelerCode(signataireId: string): Promise<Resultat> {
  if (!UUID.test(signataireId)) return { ok: false, message: "Signataire introuvable." };
  const { organizationId, qui, origine } = await acteur();
  try {
    await db.transaction((tx) => renouvelerCodeDans(tx, organizationId, signataireId, qui, origine));
    rafraichir();
    return { ok: true, message: "Nouveau code prêt : donnez-le de vive voix." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** URL signée, demandée au clic : l'exemplaire signé, sinon le document tel qu'envoyé. */
export async function ouvrirPdfDemande(demandeId: string, original = false): Promise<string | null> {
  if (!UUID.test(demandeId)) return null;
  const { organizationId, qui } = await acteur();
  return urlDemande(organizationId, demandeId, qui, original).catch((erreur) => {
    console.error("PDF de signature indisponible", erreur);
    return null;
  });
}

export async function oublierMaSignature(): Promise<Resultat> {
  const { organizationId, qui } = await acteur();
  await oublierSignature(organizationId, qui.userId);
  rafraichir();
  return { ok: true, message: "Votre signature gardée est effacée. Celles déjà apposées restent sur leurs documents." };
}

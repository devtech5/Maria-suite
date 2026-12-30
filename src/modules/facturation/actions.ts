"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut, refusDroit } from "@/lib/droits/garde";
import type { Droit } from "@/lib/droits/catalogue";
import { tracer } from "@/lib/audit";
import { fmt } from "@/lib/format";
import { symboleCourt, symboleDevise } from "@/lib/reglages";
import { NATURES_TIERS } from "@/modules/tiers/natures";

import { creerAvoirPartielDans } from "./avoirs-partiels";
import {
  annulerAvoirDans,
  annulerDevisDans,
  annulerFactureClientDans,
  corrigerFactureDans,
  modifierDevisDans,
  supprimerAvoirDans,
  supprimerDevisDans,
  supprimerFactureClientDans,
  type ActeurDevis,
  type ActeurFactureClient,
} from "./correction-factures";
import {
  convertirDevisDans,
  deciderDevisDans,
  emettreDans,
  encaisserDans,
  enregistrerBrouillonDans,
  supprimerBrouillonDans,
} from "./creation";
import { facturerSituationDans } from "./situations";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

export type Resultat =
  | { ok: true; id?: string; numero?: string; message?: string }
  | { ok: false; message: string };

function rafraichir() {
  revalidatePath("/commercial", "layout");
  revalidatePath("/projets", "layout");
  revalidatePath("/stock", "layout");
  revalidatePath("/comptabilite", "layout");
  revalidatePath("/");
}

/**
 * Exécute une opération sur les pièces, droit vérifié et erreurs traduites.
 *
 * Les messages que nos fonctions lèvent sont écrits pour l'utilisateur (« Seul
 * un brouillon se modifie ») et remontent tels quels. Le reste — erreurs de
 * base, de réseau — reste au serveur : un message SQL livre la structure
 * interne et n'apprend rien à celui qui facture.
 */
async function operer(
  droit: Droit | readonly Droit[],
  travail: (organizationId: string, userId: string) => Promise<Resultat>,
): Promise<Resultat> {
  const session = await exigerEntreprise();
  // Plusieurs droits : un seul suffit, le refus nomme le premier.
  const droits = typeof droit === "string" ? [droit] : droit;
  const refus = (await Promise.all(droits.map((d) => peut(d)))).some(Boolean) ? null : await refusDroit(droits[0]);
  if (refus) return { ok: false, message: refus.erreur };

  try {
    const resultat = await travail(session.organizationId, session.userId);
    if (resultat.ok) rafraichir();
    return resultat;
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible =
      message && !message.startsWith("Failed query") && message.length < 200;
    if (!lisible) console.error("Opération sur pièce refusée", erreur);
    return {
      ok: false,
      message: lisible ? message : "L'opération n'a pas abouti. Réessayez.",
    };
  }
}

// ---------------------------------------------------------------- brouillon

const schemaBrouillon = z.object({
  id: z.string().regex(UUID).optional(),
  nature: z.enum(["devis", "facture"]),
  clientId: z.string().regex(UUID).nullable().optional(),
  // Un client qui n'existe pas encore : enregistré avec la pièce, son type précisé.
  nouveauClient: z
    .object({
      nom: z.string().trim().min(2, "Indiquez le nom du nouveau client.").max(160),
      nature: z.enum(NATURES_TIERS, "Précisez le type du nouveau client."),
      telephone: z.string().trim().max(40).nullable().optional(),
      email: z.union([z.email("Adresse e-mail invalide."), z.literal("")]).nullable().optional(),
    })
    .nullable()
    .optional(),
  projetId: z.string().regex(UUID).nullable().optional(),
  datePiece: z.string().regex(DATE_ISO, "Date invalide."),
  echeance: z.string().regex(DATE_ISO).nullable().optional(),
  depotId: z.string().regex(UUID).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  commercialId: z.string().regex(UUID).nullable().optional(),
  contactId: z.string().regex(UUID).nullable().optional(),
  lignes: z
    .array(
      z.object({
        articleId: z.string().regex(UUID).nullable(),
        designation: z.string().trim().min(1, "Chaque ligne a besoin d'une désignation.").max(200),
        quantite: z.number().int().positive("La quantité doit être positive."),
        prixUnitaireHt: z.number().int().min(0),
        remise: z.number().int().min(0).optional(),
      }),
    )
    .min(1, "Ajoutez au moins une ligne.")
    .max(200),
});

export type BrouillonEntrant = z.input<typeof schemaBrouillon>;

/** Une pièce a son client : un client du fichier, ou un nouveau décrit sur place. */
const aSonClient = (b: z.infer<typeof schemaBrouillon>) => Boolean(b.clientId || b.nouveauClient);

/** Crée ou met à jour un brouillon de devis ou de facture. */
export async function enregistrerBrouillon(brouillon: BrouillonEntrant): Promise<Resultat> {
  return operer("commercial.piece.gerer", async (organizationId, userId) => {
    const analyse = schemaBrouillon.safeParse(brouillon);
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };

    if (!aSonClient(analyse.data)) return { ok: false, message: "Choisissez un client, ou enregistrez-le sur place." };

    // Chaque ligne est un service : un nouveau se range au catalogue de lui-même.
    const { id } = await db.transaction((tx) =>
      enregistrerBrouillonDans(tx, organizationId, { ...analyse.data, creerServices: true }, userId),
    );
    await tracer({
      action: analyse.data.id ? "brouillon.modifier" : "brouillon.creer",
      entite: "piece_commerciale",
      entiteId: id,
      apres: { nature: analyse.data.nature, lignes: analyse.data.lignes.length },
    });
    return { ok: true, id, message: "Brouillon enregistré." };
  });
}

export async function supprimerBrouillon(pieceId: string): Promise<Resultat> {
  return operer("commercial.piece.gerer", async (organizationId) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    const fait = await db.transaction((tx) => supprimerBrouillonDans(tx, organizationId, pieceId));
    if (fait) await tracer({ action: "brouillon.supprimer", entite: "piece_commerciale", entiteId: pieceId });
    return fait
      ? { ok: true, message: "Brouillon supprimé." }
      : { ok: false, message: "Seul un brouillon se supprime." };
  });
}

// ------------------------------------------------------------------ émission

export async function emettrePiece(pieceId: string): Promise<Resultat> {
  return operer("commercial.piece.gerer", async (organizationId, userId) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    const { numero, ecriture } = await db.transaction((tx) =>
      emettreDans(tx, organizationId, pieceId, userId),
    );
    return {
      ok: true,
      numero,
      message: ecriture ? `${numero} émise, écriture ${ecriture} passée.` : `${numero} émis.`,
    };
  });
}

export async function deciderDevis(
  pieceId: string,
  decision: "acceptee" | "refusee",
): Promise<Resultat> {
  return operer("commercial.piece.gerer", async (organizationId, userId) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    const fait = await db.transaction((tx) =>
      deciderDevisDans(tx, organizationId, pieceId, decision, userId),
    );
    return fait
      ? { ok: true, message: decision === "acceptee" ? "Devis accepté." : "Devis refusé." }
      : { ok: false, message: "Seul un devis émis s'accepte ou se refuse." };
  });
}

export async function convertirDevis(pieceId: string): Promise<Resultat> {
  return operer("commercial.piece.gerer", async (organizationId, userId) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    const { id } = await db.transaction((tx) =>
      convertirDevisDans(tx, organizationId, pieceId, userId),
    );
    await tracer({ action: "devis.convertir", entite: "piece_commerciale", entiteId: pieceId, apres: { facture: id } });
    return { ok: true, id, message: "Facture préparée en brouillon : relisez-la puis émettez-la." };
  });
}

/**
 * Facture une situation de travaux : facture émise aussitôt, retenue de
 * garantie et remboursement de l'avance déduits, net à payer à encaisser.
 */
export async function facturerSituation(situationId: string, datePiece: string): Promise<Resultat> {
  return operer("commercial.piece.gerer", async (organizationId, userId) => {
    if (!UUID.test(situationId)) return { ok: false, message: "Situation introuvable." };
    const { id, numero, netAPayer } = await db.transaction((tx) => facturerSituationDans(tx, organizationId, situationId, userId, datePiece));
    revalidatePath("/projets", "layout");
    return { ok: true, id, numero, message: `Facture ${numero} émise : ${fmt(netAPayer)} ${symboleCourt()} net à payer.` };
  });
}

// ----------------------------------------------------------- annulation

async function acteurFacture(userId: string): Promise<ActeurFactureClient> {
  const [annule, administre] = await Promise.all([peut("commercial.piece.annuler"), peut("commercial.facture.administrer")]);
  return { userId, annule, administre };
}

/** Annule par avoir : qui annule les factures tant qu'elle n'est pas réglée, qui administre même réglée. */
export async function annulerFacture(pieceId: string, motif: string): Promise<Resultat> {
  return operer(["commercial.piece.annuler", "commercial.facture.administrer"], async (organizationId, userId) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    if (motif.trim().length < 3) return { ok: false, message: "Indiquez le motif de l'annulation." };
    const acteur = await acteurFacture(userId);
    const { avoir, rembourse } = await db.transaction((tx) => annulerFactureClientDans(tx, organizationId, pieceId, motif, acteur));
    return {
      ok: true,
      numero: avoir,
      message: rembourse > 0
        ? `Facture annulée par l'avoir ${avoir} ; ${fmt(rembourse)} ${symboleCourt()} de règlements contrepassés, à rendre au client.`
        : `Facture annulée par l'avoir ${avoir}.`,
    };
  });
}

const schemaAvoirPartiel = z.object({
  motif: z.string().trim().min(3, "Indiquez le motif de l'avoir.").max(300),
  lignes: z.array(z.object({ ligneId: z.string().regex(UUID), quantite: z.number().int().min(0, "Quantité à reprendre invalide.") })).max(200),
});

/** Avoir partiel : reprend des quantités d'une facture qui reste due pour le reste. */
export async function creerAvoirPartiel(pieceId: string, demande: z.input<typeof schemaAvoirPartiel>): Promise<Resultat> {
  return operer(["commercial.piece.annuler", "commercial.facture.administrer"], async (organizationId, userId) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    const analyse = schemaAvoirPartiel.safeParse(demande);
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    const acteur = await acteurFacture(userId);
    const r = await db.transaction((tx) => creerAvoirPartielDans(tx, organizationId, pieceId, analyse.data, acteur));
    return {
      ok: true,
      numero: r.avoir,
      message: `Avoir ${r.avoir} de ${fmt(r.montant)} ${symboleDevise()} émis. ${r.reste === 0 ? `Plus rien n'est dû sur ${r.facture}.` : `Reste dû sur ${r.facture} : ${fmt(r.reste)} ${symboleDevise()}.`}`,
    };
  });
}

/** Rectifie une facture émise : avoir, puis facture rectificative émise, règlements reportés. */
export async function corrigerFacture(pieceId: string, brouillon: BrouillonEntrant): Promise<Resultat> {
  return operer("commercial.facture.administrer", async (organizationId, userId) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    const analyse = schemaBrouillon.safeParse(brouillon);
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    if (!analyse.data.clientId) return { ok: false, message: "Une facture rectificative reste adressée au même client." };
    const acteur = await acteurFacture(userId);
    const demande = { ...analyse.data, id: undefined, creerServices: true };
    const r = await db.transaction((tx) => corrigerFactureDans(tx, organizationId, pieceId, demande, acteur));
    return {
      ok: true,
      id: r.nouvelleId,
      numero: r.nouvelle,
      message: `${r.ancienne} annulée par l'avoir ${r.avoir}, remplacée par ${r.nouvelle}${r.reportes ? ` ; ${r.reportes} règlement${r.reportes > 1 ? "s" : ""} reporté${r.reportes > 1 ? "s" : ""}` : ""}.`,
    };
  });
}

/** Met une facture et son avoir à la corbeille : réservé à qui administre les factures. */
export async function supprimerFacture(pieceId: string): Promise<Resultat> {
  return operer("commercial.facture.administrer", async (organizationId, userId) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    const acteur = await acteurFacture(userId);
    const r = await db.transaction((tx) => supprimerFactureClientDans(tx, organizationId, pieceId, acteur));
    return { ok: true, message: r.avoir ? `${r.numero} annulée par l'avoir ${r.avoir}, puis supprimée.` : `${r.numero} supprimée avec son avoir.` };
  });
}

// ------------------------------------------------------------------- devis

const DROITS_DEVIS = ["commercial.piece.gerer", "commercial.devis.administrer"] as const;

async function acteurDevis(userId: string): Promise<ActeurDevis> {
  const [gere, administre] = await Promise.all([peut("commercial.piece.gerer"), peut("commercial.devis.administrer")]);
  return { userId, gere, administre };
}

/** Annule un devis : qui établit les pièces s'il n'est pas encore accepté, qui administre sinon. */
export async function annulerDevis(pieceId: string, motif: string): Promise<Resultat> {
  return operer(DROITS_DEVIS, async (organizationId, userId) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    const acteur = await acteurDevis(userId);
    const { numero } = await db.transaction((tx) => annulerDevisDans(tx, organizationId, pieceId, motif, acteur));
    return { ok: true, message: `Devis ${numero} annulé.` };
  });
}

/** Modifie un devis envoyé : nouvelle version émise, l'ancienne annulée. */
export async function modifierDevis(pieceId: string, brouillon: BrouillonEntrant): Promise<Resultat> {
  return operer("commercial.devis.administrer", async (organizationId, userId) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    const analyse = schemaBrouillon.safeParse(brouillon);
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    if (!aSonClient(analyse.data)) return { ok: false, message: "Choisissez un client, ou enregistrez-le sur place." };
    const acteur = await acteurDevis(userId);
    const demande = { ...analyse.data, id: undefined, creerServices: true };
    const r = await db.transaction((tx) => modifierDevisDans(tx, organizationId, pieceId, demande, acteur));
    return { ok: true, id: r.nouveauId, numero: r.nouveau, message: `${r.ancien} remplacé par ${r.nouveau}, émis. L'ancien reste visible, annulé.` };
  });
}

/** Met un devis non facturé à la corbeille : réservé à qui administre les devis. */
export async function supprimerDevis(pieceId: string): Promise<Resultat> {
  return operer("commercial.devis.administrer", async (organizationId, userId) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    const acteur = await acteurDevis(userId);
    const { numero } = await db.transaction((tx) => supprimerDevisDans(tx, organizationId, pieceId, acteur));
    return { ok: true, message: `Devis ${numero} supprimé.` };
  });
}

// ------------------------------------------------------------------ avoirs

/** Annule un avoir : sa facture redevient à encaisser. Réservé à qui administre les avoirs. */
export async function annulerAvoir(pieceId: string, motif: string): Promise<Resultat> {
  return operer("commercial.avoir.administrer", async (organizationId, userId) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    const r = await db.transaction((tx) => annulerAvoirDans(tx, organizationId, pieceId, motif, { userId, administre: true }));
    return { ok: true, message: r.facture ? `Avoir ${r.numero} annulé : la facture ${r.facture} est de nouveau à encaisser.` : `Avoir ${r.numero} annulé.` };
  });
}

/** Met un avoir à la corbeille, annulé d'abord s'il est émis. */
export async function supprimerAvoir(pieceId: string): Promise<Resultat> {
  return operer("commercial.avoir.administrer", async (organizationId, userId) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    const r = await db.transaction((tx) => supprimerAvoirDans(tx, organizationId, pieceId, { userId, administre: true }));
    return { ok: true, message: r.facture ? `Avoir ${r.numero} annulé puis supprimé : la facture ${r.facture} est de nouveau à encaisser.` : `Avoir ${r.numero} supprimé.` };
  });
}

// ------------------------------------------------------------------ règlement

const schemaReglement = z.object({
  pieceId: z.string().regex(UUID),
  montant: z.number().int().positive("Le montant doit être positif."),
  moyen: z.enum(["especes", "mobile_money", "banque"]),
  date: z.string().regex(DATE_ISO, "Date invalide."),
  reference: z.string().trim().max(80).nullable().optional(),
  compteTresorerieId: z.string().regex(UUID).nullable().optional(),
});

export async function encaisserFacture(
  reglement: z.input<typeof schemaReglement>,
): Promise<Resultat> {
  return operer("commercial.reglement.encaisser", async (organizationId, userId) => {
    const analyse = schemaReglement.safeParse(reglement);
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };

    const { numero, reste } = await db.transaction((tx) =>
      encaisserDans(tx, organizationId, analyse.data, userId),
    );
    return {
      ok: true,
      numero,
      message: reste === 0 ? `Règlement ${numero} : facture soldée.` : `Règlement ${numero} enregistré.`,
    };
  });
}

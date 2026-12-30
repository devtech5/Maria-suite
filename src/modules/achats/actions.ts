"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import type { Droit } from "@/lib/droits/catalogue";
import { peut, refusDroit } from "@/lib/droits/garde";
import { fmt } from "@/lib/format";
import { symboleCourt, symboleDevise } from "@/lib/reglages";
import { estDoublon } from "@/lib/erreurs-pg";
import { stockageConfigure, urlSignee } from "@/lib/stockage";
import { refusTailleFichier } from "@/lib/taille-fichiers";
import { resoudreTeleversements } from "@/lib/televersements";

import {
  annulerCommandeDans,
  supprimerCommandeDans,
  creerCommandeDans,
  enregistrerFacturePour,
  envoyerCommandeDans,
  modifierCommandeDans,
  preparerReassort,
  recevoirDans,
  reglerDans,
} from "./creation";
import { annulerReceptionDans, modifierReceptionDans, supprimerReceptionDans } from "./correction-receptions";
import { annulerFactureFournisseurDans, modifierFactureDans, supprimerFactureDans, type ActeurFacture } from "./correction-factures";
import { annulerAvoirFournisseurDans, enregistrerAvoirFournisseurDans } from "./avoirs";
import { facturesFournisseur } from "./schema";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

export type Resultat = { ok: true; message: string; id?: string } | { ok: false; message: string };

/** Un droit, ou plusieurs dont un suffit : le refus nomme le premier. */
async function operer(droit: Droit | readonly Droit[], travail: (organizationId: string, userId: string) => Promise<Resultat>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const droits = typeof droit === "string" ? [droit] : droit;
  const refus = (await Promise.all(droits.map((d) => peut(d)))).some(Boolean) ? null : await refusDroit(droits[0]);
  if (refus) return { ok: false, message: refus.erreur };
  try {
    const r = await travail(session.organizationId, session.userId);
    if (r.ok) {
      revalidatePath("/achats", "layout");
      revalidatePath("/stock", "layout");
      revalidatePath("/commercial", "layout");
      revalidatePath("/tresorerie", "layout");
      revalidatePath("/comptabilite", "layout");
      revalidatePath("/");
    }
    return r;
  } catch (erreur) {
    if (estDoublon(erreur)) return { ok: false, message: "Cette facture du fournisseur est déjà enregistrée (même numéro)." };
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible = message && !message.startsWith("Failed query") && message.length < 240;
    if (!lisible) console.error("Achats : opération refusée", erreur);
    return { ok: false, message: lisible ? message : "L'opération n'a pas abouti. Réessayez." };
  }
}

const ligne = z.object({
  articleId: z.string().regex(UUID).nullable().optional(),
  ligneCommandeId: z.string().regex(UUID).nullable().optional(),
  designation: z.string().trim().min(1, "Chaque ligne porte une désignation.").max(200),
  quantite: z.number().int().positive("Quantité invalide."),
  prixUnitaireHt: z.number().int().min(0, "Prix invalide."),
  tauxTva: z.number().int().min(0).max(10000),
  compteAchat: z.string().regex(/^6\d{1,5}$/, "Compte d'achat de classe 6 attendu."),
});

const schemaCommande = z.object({
  fournisseurId: z.string().regex(UUID, "Choisissez le fournisseur."),
  contactId: z.string().regex(UUID).nullable().optional(),
  depotId: z.string().regex(UUID).nullable().optional(),
  dateCommande: z.string().regex(DATE_ISO),
  livraisonPrevue: z.string().regex(DATE_ISO).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  lignes: z.array(ligne).min(1, "Ajoutez au moins une ligne.").max(200),
});

const DROITS_COMMANDE = ["achats.commande.gerer", "achats.commande.administrer"] as const;

export async function enregistrerCommande(commande: z.input<typeof schemaCommande>, id?: string | null): Promise<Resultat> {
  return operer(id ? DROITS_COMMANDE : "achats.commande.gerer", async (organizationId, userId) => {
    const analyse = schemaCommande.safeParse(commande);
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    if (id) {
      if (!UUID.test(id)) return { ok: false, message: "Commande introuvable." };
      const administre = await peut("achats.commande.administrer");
      const { numero } = await db.transaction((tx) => modifierCommandeDans(tx, organizationId, id, analyse.data, userId, administre));
      return { ok: true, message: `${numero} mise à jour.`, id };
    }
    const r = await db.transaction((tx) => creerCommandeDans(tx, organizationId, analyse.data, userId));
    return { ok: true, message: `Commande ${r.numero} préparée en brouillon.`, id: r.id };
  });
}

export async function envoyerCommande(id: string): Promise<Resultat> {
  return operer("achats.commande.gerer", async (organizationId, userId) => {
    if (!UUID.test(id)) return { ok: false, message: "Commande introuvable." };
    const { numero } = await db.transaction((tx) => envoyerCommandeDans(tx, organizationId, id, userId));
    return { ok: true, message: `${numero} envoyée : elle attend la livraison.` };
  });
}

export async function annulerCommande(id: string, motif: string): Promise<Resultat> {
  return operer(DROITS_COMMANDE, async (organizationId, userId) => {
    if (!UUID.test(id)) return { ok: false, message: "Commande introuvable." };
    if (motif.trim().length < 3) return { ok: false, message: "Indiquez le motif de l'annulation." };
    const administre = await peut("achats.commande.administrer");
    const { numero } = await db.transaction((tx) => annulerCommandeDans(tx, organizationId, id, motif.trim().slice(0, 300), userId, administre));
    return { ok: true, message: `${numero} annulée.` };
  });
}

/** Met une commande à la corbeille : son brouillon par qui la passe, toute commande sans suite par qui administre. */
export async function supprimerCommande(id: string): Promise<Resultat> {
  return operer(DROITS_COMMANDE, async (organizationId, userId) => {
    if (!UUID.test(id)) return { ok: false, message: "Commande introuvable." };
    const administre = await peut("achats.commande.administrer");
    const { numero } = await db.transaction((tx) => supprimerCommandeDans(tx, organizationId, id, userId, administre));
    return { ok: true, message: `${numero} supprimée.` };
  });
}

export async function preparerCommandesReassort(): Promise<Resultat> {
  return operer("achats.commande.gerer", async (organizationId, userId) => {
    const { commandes, sansFournisseur } = await preparerReassort(organizationId, userId);
    const note = sansFournisseur ? ` ${sansFournisseur} article${sansFournisseur > 1 ? "s" : ""} sous le seuil sans fournisseur attitré : à commander à la main.` : "";
    return commandes.length === 0
      ? { ok: true, message: `Aucune commande à préparer : rien sous le seuil, ou un brouillon existe déjà pour ce fournisseur.${note}` }
      : { ok: true, message: `${commandes.length} commande${commandes.length > 1 ? "s" : ""} préparée${commandes.length > 1 ? "s" : ""} en brouillon (${commandes.join(", ")}). Relisez-les avant de les envoyer.${note}` };
  });
}

const schemaReception = z.object({
  date: z.string().regex(DATE_ISO),
  depotId: z.string().regex(UUID).nullable().optional(),
  bordereau: z.string().max(80).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
  quantites: z.record(z.string().regex(UUID), z.number().int().min(0)),
});

export async function recevoir(commandeId: string, reception: z.input<typeof schemaReception>): Promise<Resultat> {
  return operer("achats.reception.saisir", async (organizationId, userId) => {
    if (!UUID.test(commandeId)) return { ok: false, message: "Commande introuvable." };
    const analyse = schemaReception.safeParse(reception);
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    const { numero, statut } = await db.transaction((tx) => recevoirDans(tx, organizationId, commandeId, analyse.data, userId));
    return { ok: true, message: `Réception ${numero} enregistrée : le stock est entré.${statut === "recue" ? " Commande entièrement reçue." : " Il reste à recevoir."}` };
  });
}

/** Corrige une réception : quantités, date, bordereau, notes. */
export async function modifierReception(id: string, reception: z.input<typeof schemaReception>): Promise<Resultat> {
  return operer("achats.reception.administrer", async (organizationId, userId) => {
    if (!UUID.test(id)) return { ok: false, message: "Réception introuvable." };
    const analyse = schemaReception.safeParse(reception);
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    const { numero } = await db.transaction((tx) => modifierReceptionDans(tx, organizationId, id, analyse.data, userId));
    return { ok: true, message: `${numero} corrigée : le stock et le reste à recevoir suivent.` };
  });
}

export async function annulerReception(id: string, motif: string): Promise<Resultat> {
  return operer("achats.reception.administrer", async (organizationId, userId) => {
    if (!UUID.test(id)) return { ok: false, message: "Réception introuvable." };
    const { numero } = await db.transaction((tx) => annulerReceptionDans(tx, organizationId, id, motif, userId));
    return { ok: true, message: `${numero} annulée : la marchandise ressort du stock, la commande attend de nouveau sa livraison.` };
  });
}

export async function supprimerReception(id: string): Promise<Resultat> {
  return operer("achats.reception.administrer", async (organizationId, userId) => {
    if (!UUID.test(id)) return { ok: false, message: "Réception introuvable." };
    const { numero } = await db.transaction((tx) => supprimerReceptionDans(tx, organizationId, id, userId));
    return { ok: true, message: `${numero} supprimée.` };
  });
}

const schemaFacture = z.object({
  fournisseurId: z.string().regex(UUID, "Choisissez le fournisseur."),
  commandeId: z.string().regex(UUID).nullable().optional(),
  referenceFournisseur: z.string().trim().min(1, "Indiquez le numéro de la facture du fournisseur.").max(80),
  dateFacture: z.string().regex(DATE_ISO, "Date de facture invalide."),
  echeance: z.string().regex(DATE_ISO, "Échéance invalide."),
  notes: z.string().max(1000).nullable().optional(),
  lignes: z.array(ligne).min(1, "Ajoutez au moins une ligne.").max(200),
});

const TYPES_JUSTIFICATIF = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"]);

/** Facture fournisseur : les lignes arrivent en JSON, le justificatif en fichier. */
export async function enregistrerFacture(donnees: FormData): Promise<Resultat> {
  return operer("achats.facture.saisir", async (organizationId, userId) => {
    let brut: unknown;
    try {
      brut = JSON.parse(String(donnees.get("facture") ?? "{}"));
    } catch {
      return { ok: false, message: "Facture illisible." };
    }
    const analyse = schemaFacture.safeParse(brut);
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };

    const perdu = await resoudreTeleversements(donnees);
    if (perdu) return { ok: false, message: perdu };
    const fichier = donnees.getAll("fichier").find((v): v is File => v instanceof File && v.size > 0);
    let justificatif = null;
    if (fichier) {
      if (!stockageConfigure()) return { ok: false, message: "Le dépôt de fichiers n'est pas configuré : enregistrez sans justificatif." };
      const tropLourd = refusTailleFichier(fichier.name, fichier.size);
      if (tropLourd) return { ok: false, message: tropLourd };
      if (!TYPES_JUSTIFICATIF.has(fichier.type)) return { ok: false, message: "Justificatif : photo ou PDF." };
      justificatif = { nom: fichier.name, typeMime: fichier.type, contenu: await fichier.arrayBuffer() };
    }
    const { numero, ecriture } = await enregistrerFacturePour(organizationId, analyse.data, justificatif, userId);
    return { ok: true, message: `Facture ${numero} enregistrée — écriture ${ecriture}. La dette est au compte du fournisseur.` };
  });
}

const DROITS_FACTURE = ["achats.facture.saisir", "achats.facture.administrer"] as const;

async function acteurFacture(userId: string): Promise<ActeurFacture> {
  const [saisit, administre] = await Promise.all([peut("achats.facture.saisir"), peut("achats.facture.administrer")]);
  return { userId, saisit, administre };
}

/** Annule une facture : qui la saisit tant qu'elle n'est pas réglée, qui administre même réglée. */
export async function annulerFacture(id: string, motif: string): Promise<Resultat> {
  return operer(DROITS_FACTURE, async (organizationId, userId) => {
    if (!UUID.test(id)) return { ok: false, message: "Facture introuvable." };
    if (motif.trim().length < 3) return { ok: false, message: "Indiquez le motif de l'annulation." };
    const acteur = await acteurFacture(userId);
    const r = await db.transaction((tx) => annulerFactureFournisseurDans(tx, organizationId, id, motif, acteur));
    return {
      ok: true,
      message: r.reglements > 0
        ? `${r.numero} annulée : ${r.reglements} règlement${r.reglements > 1 ? "s" : ""} et l'écriture de la facture contrepassés, l'argent revient aux comptes qui l'avaient payé.`
        : `${r.numero} annulée : l'écriture ${r.contrepassee} contrepasse la facture.`,
    };
  });
}

const schemaCorrectionFacture = schemaFacture.pick({ referenceFournisseur: true, dateFacture: true, echeance: true, notes: true, lignes: true });

/** Modifie une facture fournisseur : réservé à qui administre les factures. */
export async function modifierFacture(id: string, donnees: FormData): Promise<Resultat> {
  return operer("achats.facture.administrer", async (organizationId, userId) => {
    if (!UUID.test(id)) return { ok: false, message: "Facture introuvable." };
    let brut: unknown;
    try {
      brut = JSON.parse(String(donnees.get("facture") ?? "{}"));
    } catch {
      return { ok: false, message: "Facture illisible." };
    }
    const analyse = schemaCorrectionFacture.safeParse(brut);
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    const acteur = await acteurFacture(userId);
    const r = await db.transaction((tx) => modifierFactureDans(tx, organizationId, id, analyse.data, acteur));
    return {
      ok: true,
      message: r.correction
        ? `${r.numero} modifiée : écriture ${r.correction.contrepassee} contrepassée, nouvelle écriture ${r.correction.nouvelle}. Reste dû ${fmt(r.reste)} ${symboleCourt()}.`
        : `${r.numero} modifiée, sans toucher à la comptabilité.`,
    };
  });
}

/** Met une facture à la corbeille : réservé à qui administre les factures. */
export async function supprimerFacture(id: string): Promise<Resultat> {
  return operer("achats.facture.administrer", async (organizationId, userId) => {
    if (!UUID.test(id)) return { ok: false, message: "Facture introuvable." };
    const acteur = await acteurFacture(userId);
    const r = await db.transaction((tx) => supprimerFactureDans(tx, organizationId, id, acteur));
    return { ok: true, message: r.contrepassee ? `${r.numero} supprimée : ses écritures sont contrepassées.` : `${r.numero} supprimée.` };
  });
}

const schemaAvoir = z.object({
  referenceFournisseur: z.string().trim().min(1, "Indiquez le numéro de l'avoir du fournisseur.").max(80),
  dateAvoir: z.string().regex(DATE_ISO, "Date de l'avoir invalide."),
  motif: z.string().trim().min(3, "Indiquez le motif de l'avoir.").max(300),
  lignes: z.array(z.object({ ordre: z.number().int().min(0), montantHt: z.number().int().min(0, "Montant repris invalide.") })).max(200),
});

/** Avoir reçu du fournisseur : réduit la dette de la facture, ligne par ligne. */
export async function enregistrerAvoirFournisseur(factureId: string, avoir: z.input<typeof schemaAvoir>): Promise<Resultat> {
  return operer(DROITS_FACTURE, async (organizationId, userId) => {
    if (!UUID.test(factureId)) return { ok: false, message: "Facture introuvable." };
    const analyse = schemaAvoir.safeParse(avoir);
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    const acteur = await acteurFacture(userId);
    const r = await db.transaction((tx) => enregistrerAvoirFournisseurDans(tx, organizationId, factureId, analyse.data, acteur));
    return { ok: true, message: `Avoir ${r.numero} de ${fmt(r.montant)} ${symboleDevise()} enregistré, écriture ${r.ecriture}. ${r.reste === 0 ? `${r.facture} est soldée.` : `Reste dû sur ${r.facture} : ${fmt(r.reste)} ${symboleDevise()}.`}` };
  });
}

export async function annulerAvoirFournisseur(id: string, motif: string): Promise<Resultat> {
  return operer("achats.facture.administrer", async (organizationId, userId) => {
    if (!UUID.test(id)) return { ok: false, message: "Avoir introuvable." };
    const acteur = await acteurFacture(userId);
    const r = await db.transaction((tx) => annulerAvoirFournisseurDans(tx, organizationId, id, motif, acteur));
    return { ok: true, message: `Avoir ${r.numero} annulé. Reste dû sur ${r.facture} : ${fmt(r.reste)} ${symboleDevise()}.` };
  });
}

const schemaReglement = z.object({
  montant: z.number().int().positive("Indiquez le montant."),
  compteTresorerieId: z.string().regex(UUID, "Choisissez le compte qui paie."),
  date: z.string().regex(DATE_ISO),
  reference: z.string().max(80).nullable().optional(),
});

export async function regler(factureId: string, reglement: z.input<typeof schemaReglement>): Promise<Resultat> {
  return operer("achats.reglement.payer", async (organizationId, userId) => {
    if (!UUID.test(factureId)) return { ok: false, message: "Facture introuvable." };
    const analyse = schemaReglement.safeParse(reglement);
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    const { numero, reste } = await db.transaction((tx) => reglerDans(tx, organizationId, factureId, analyse.data, userId));
    return { ok: true, message: reste === 0 ? `Règlement ${numero} : facture soldée et lettrée.` : `Règlement ${numero} : reste ${fmt(reste)} ${symboleCourt()} à payer.` };
  });
}

export async function ouvrirJustificatifFacture(id: string): Promise<string | null> {
  const session = await exigerEntreprise();
  if (!UUID.test(id) || (await refusDroit("achats.consulter"))) return null;
  const [f] = await db
    .select({ chemin: facturesFournisseur.justificatifChemin })
    .from(facturesFournisseur)
    .where(and(eq(facturesFournisseur.id, id), eq(facturesFournisseur.organizationId, session.organizationId), isNull(facturesFournisseur.deletedAt)));
  return f?.chemin ? urlSignee(f.chemin) : null;
}

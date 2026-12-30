"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import type { Droit } from "@/lib/droits/catalogue";
import { peut, refusDroit } from "@/lib/droits/garde";
import { fmt } from "@/lib/format";
import { stockageConfigure, urlSignee } from "@/lib/stockage";
import { refusTailleFichiers } from "@/lib/taille-fichiers";

import {
  approuverDepenseDans,
  cloreDepenseDans,
  creerProjetDans,
  demanderDepenseDans,
  joindrePiece,
  modifierProjetDans,
  payerDepenseDans,
  retirerPiece,
  type FichierJoint,
} from "./creation";
import { annulerDepensePayeeDans, modifierDepenseDans, supprimerDepenseDans, type ActeurDepense } from "./correction-depenses";
import { rattacherDepensePour } from "./budget";
import { depenses, piecesProjet } from "./schema";
import { resoudreTeleversements } from "@/lib/televersements";
import { notifierDetenteurs } from "@/modules/communication/notifications";
import { symboleCourt, symboleDevise, tauxTvaDefaut } from "@/lib/reglages";
import { montantSaisi } from "@/lib/saisie-montant";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

type Contexte = { organizationId: string; userId: string; estProprietaire: boolean };

/** Un droit, ou plusieurs dont un suffit : le refus nomme le premier. */
async function operer(droit: Droit | readonly Droit[], travail: (ctx: Contexte) => Promise<Resultat>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const droits = typeof droit === "string" ? [droit] : droit;
  const refus = (await Promise.all(droits.map((d) => peut(d)))).some(Boolean) ? null : await refusDroit(droits[0]);
  if (refus) return { ok: false, message: refus.erreur };

  try {
    const resultat = await travail({
      organizationId: session.organizationId,
      userId: session.userId,
      estProprietaire: session.estProprietaire,
    });
    if (resultat.ok) {
      revalidatePath("/projets", "layout");
      revalidatePath("/comptabilite", "layout");
      revalidatePath("/");
    }
    return resultat;
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible = message && !message.startsWith("Failed query") && message.length < 240;
    if (!lisible) console.error("Projets : opération refusée", erreur);
    return { ok: false, message: lisible ? message : "L'opération n'a pas abouti. Réessayez." };
  }
}

const texte = (donnees: FormData, champ: string) => {
  const v = donnees.get(champ);
  return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
};
const montant = (v: string | undefined) => montantSaisi(v ?? "");
const id = (donnees: FormData, champ: string) => {
  const v = texte(donnees, champ);
  return v && UUID.test(v) ? v : null;
};

const TYPES_ACCEPTES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"]);

/** Au plus dix pièces par envoi : le recto, le verso, les captures d'un transfert en plusieurs fois. */
const NOMBRE_MAX = 10;

/**
 * Lit les fichiers joints au formulaire. Tous sont contrôlés AVANT le premier
 * dépôt : un lot refusé à mi-chemin laisserait des pièces orphelines de leur
 * explication.
 */
async function lireFichiers(donnees: FormData): Promise<FichierJoint[] | string> {
  // Fichiers déjà envoyés (barre de progression) : repris par leur jeton.
  const perdu = await resoudreTeleversements(donnees);
  if (perdu) return perdu;
  const bruts = donnees.getAll("fichier").filter((v): v is File => v instanceof File && v.size > 0);
  if (bruts.length === 0) return [];
  if (!stockageConfigure()) return "Le dépôt de fichiers n'est pas configuré : la pièce ne peut pas être enregistrée.";
  if (bruts.length > NOMBRE_MAX) return `${NOMBRE_MAX} fichiers au plus par envoi.`;
  // 15 Mo par fichier, l'envoi sous le plafond des requêtes.
  const tropLourd = refusTailleFichiers(bruts);
  if (tropLourd) return tropLourd;
  for (const brut of bruts) {
    if (!TYPES_ACCEPTES.has(brut.type)) return `« ${brut.name} » : format non accepté (${brut.type || "inconnu"}), photo ou PDF.`;
  }
  return Promise.all(bruts.map(async (b) => ({ nom: b.name, typeMime: b.type, contenu: await b.arrayBuffer() })));
}

async function joindreTout(
  organizationId: string,
  cible: { projetId?: string | null; depenseId?: string | null },
  nature: "photo" | "preuve_paiement" | "facture" | "autre",
  fichiers: FichierJoint[],
  userId: string,
  legende?: string,
) {
  for (const fichier of fichiers) await joindrePiece(organizationId, cible, { nature, legende, fichier }, userId);
}

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

// ------------------------------------------------------------------ projets

const schemaProjet = z.object({
  nom: z.string().trim().min(2, "Indiquez le nom du projet."),
  description: z.string().max(1000).optional(),
  budget: z.number().int().min(0).nullable(),
  prixVente: z.number().int().min(0).nullable(),
  debut: z.string().regex(DATE_ISO).optional(),
  fin: z.string().regex(DATE_ISO).optional(),
});

export async function creerProjet(donnees: FormData): Promise<Resultat> {
  return operer("projet.gerer", async ({ organizationId, userId }) => {
    const analyse = schemaProjet.safeParse({
      nom: donnees.get("nom"),
      description: texte(donnees, "description"),
      budget: montant(texte(donnees, "budget")),
      prixVente: montant(texte(donnees, "prixVente")),
      debut: texte(donnees, "debut"),
      fin: texte(donnees, "fin"),
    });
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    const { code } = await db.transaction((tx) =>
      creerProjetDans(
        tx,
        organizationId,
        { ...analyse.data, responsableUserId: id(donnees, "responsableUserId"), clientId: id(donnees, "clientId") },
        userId,
      ),
    );
    return { ok: true, message: `Projet ${code} créé.` };
  });
}

const schemaModification = z.object({
  responsableUserId: z.string().regex(UUID).nullable().optional(),
  statut: z.enum(["preparation", "en_cours", "suspendu", "termine", "annule"]).optional(),
  budget: z.number().int().min(0).nullable().optional(),
  prixVente: z.number().int().min(0).nullable().optional(),
  fin: z.string().regex(DATE_ISO).nullable().optional(),
  termineLe: z.iso.date().optional(),
});

export async function modifierProjet(projetId: string, modification: unknown): Promise<Resultat> {
  return operer("projet.gerer", async ({ organizationId, userId }) => {
    const analyse = schemaModification.safeParse(modification);
    if (!UUID.test(projetId) || !analyse.success) return { ok: false, message: "Modification invalide." };
    const { code } = await db.transaction((tx) => modifierProjetDans(tx, organizationId, projetId, analyse.data, userId));
    return { ok: true, message: `${code} mis à jour.` };
  });
}

// ----------------------------------------------------------------- dépenses

const schemaDepense = z.object({
  objet: z.string().trim().min(3, "Décrivez l'achat : quoi, pour quoi."),
  categorie: z.string().min(1),
  montant: z.number({ error: "Indiquez le montant." }).int().positive("Le montant doit être positif."),
  tauxTva: z.number().int().min(0).max(5000),
  fournisseurLibelle: z.string().max(120).optional(),
});

/**
 * Demande de dépense, avec en option la facture ou le devis du fournisseur.
 */
export async function demanderDepense(donnees: FormData): Promise<Resultat> {
  return operer("depense.demander", async ({ organizationId, userId }) => {
    const analyse = schemaDepense.safeParse({
      objet: donnees.get("objet"),
      categorie: donnees.get("categorie"),
      montant: montant(texte(donnees, "montant")) ?? undefined,
      tauxTva: donnees.get("avecTva") === "on" ? tauxTvaDefaut() : 0,
      fournisseurLibelle: texte(donnees, "fournisseurLibelle"),
    });
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    const fichiers = await lireFichiers(donnees);
    if (typeof fichiers === "string") return { ok: false, message: fichiers };

    const { id: depenseId, numero } = await db.transaction((tx) =>
      demanderDepenseDans(
        tx,
        organizationId,
        { ...analyse.data, projetId: id(donnees, "projetId"), fournisseurId: id(donnees, "fournisseurId") },
        userId,
      ),
    );
    await joindreTout(organizationId, { depenseId }, "facture", fichiers, userId);
    // Le poste du DQE se vérifie contre le projet de la dépense : un poste d'un autre chantier est refusé.
    const posteDqeId = id(donnees, "posteDqeId");
    if (posteDqeId) await rattacherDepensePour(organizationId, userId, depenseId, posteDqeId);
    await notifierDetenteurs(
      organizationId,
      "depense.approuver",
      { categorie: "depense", titre: `Dépense ${numero} à approuver`, corps: `${analyse.data.objet} — ${fmt(analyse.data.montant)} ${symboleDevise()}`, lien: "/projets/depenses" },
      userId,
    );
    return {
      ok: true,
      message: `Demande ${numero} enregistrée${fichiers.length ? `, ${pluriel(fichiers.length, "pièce")} jointe${fichiers.length > 1 ? "s" : ""}` : ""} — en attente d'approbation.`,
    };
  });
}

export async function approuverDepense(depenseId: string, accepterDepassement = false): Promise<Resultat> {
  return operer("depense.approuver", async ({ organizationId, userId, estProprietaire }) => {
    if (!UUID.test(depenseId)) return { ok: false, message: "Dépense introuvable." };
    const { numero } = await db.transaction((tx) =>
      approuverDepenseDans(tx, organizationId, depenseId, { userId, estProprietaire }, accepterDepassement),
    );
    return { ok: true, message: `${numero} approuvée.` };
  });
}

export async function refuserDepense(depenseId: string, vers: string, motif: string): Promise<Resultat> {
  const cible = vers === "rejetee" ? "rejetee" : "annulee";
  return operer(cible === "rejetee" ? "depense.approuver" : ["depense.demander", "depense.administrer"], async ({ organizationId, userId, estProprietaire }) => {
    if (!UUID.test(depenseId) || motif.trim().length < 3) return { ok: false, message: "Indiquez le motif." };
    // Une dépense payée ne s'annule que par qui administre : contre-passation du paiement.
    if (cible === "annulee") {
      const [d] = await db.select({ statut: depenses.statut }).from(depenses).where(and(eq(depenses.id, depenseId), eq(depenses.organizationId, organizationId), isNull(depenses.deletedAt)));
      if (d?.statut === "payee") {
        const acteur = await acteurDepense(userId, estProprietaire);
        const r = await db.transaction((tx) => annulerDepensePayeeDans(tx, organizationId, depenseId, motif, acteur));
        return { ok: true, message: `${r.numero} annulée : écriture ${r.contrepassee} de contre-passation, ${fmt(r.montant)} ${symboleCourt()} reviennent au compte.` };
      }
    }
    const { numero } = await db.transaction((tx) => cloreDepenseDans(tx, organizationId, depenseId, cible, motif.trim(), userId));
    return { ok: true, message: `${numero} ${cible === "rejetee" ? "rejetée" : "annulée"}.` };
  });
}

async function acteurDepense(userId: string, estProprietaire: boolean): Promise<ActeurDepense> {
  const [approuve, administre] = await Promise.all([peut("depense.approuver"), peut("depense.administrer")]);
  return { userId, approuve, administre, estProprietaire };
}

/** Modifie une dépense : son demandeur tant qu'elle attend, ou qui administre les dépenses. */
export async function modifierDepense(donnees: FormData): Promise<Resultat> {
  return operer(["depense.demander", "depense.administrer"], async ({ organizationId, userId, estProprietaire }) => {
    const depenseId = id(donnees, "depenseId");
    if (!depenseId) return { ok: false, message: "Dépense introuvable." };
    const analyse = schemaDepense.safeParse({
      objet: donnees.get("objet"),
      categorie: donnees.get("categorie"),
      montant: montant(texte(donnees, "montant")) ?? undefined,
      tauxTva: donnees.get("avecTva") === "on" ? tauxTvaDefaut() : 0,
      fournisseurLibelle: texte(donnees, "fournisseurLibelle"),
    });
    if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
    const acteur = await acteurDepense(userId, estProprietaire);
    const r = await db.transaction((tx) =>
      modifierDepenseDans(
        tx,
        organizationId,
        depenseId,
        {
          ...analyse.data,
          fournisseurLibelle: analyse.data.fournisseurLibelle ?? null,
          projetId: id(donnees, "projetId"),
          fournisseurId: id(donnees, "fournisseurId"),
        },
        acteur,
      ),
    );
    if (r.approbationRetiree) {
      await notifierDetenteurs(organizationId, "depense.approuver", { categorie: "depense", titre: `Dépense ${r.numero} modifiée, à approuver de nouveau`, corps: analyse.data.objet, lien: "/projets/depenses" }, userId);
    }
    return {
      ok: true,
      message: r.correction
        ? `${r.numero} modifiée : écriture ${r.correction.contrepassee} contrepassée, nouvelle écriture ${r.correction.nouvelle}.`
        : r.approbationRetiree
          ? `${r.numero} modifiée : elle attend de nouveau une approbation.`
          : `${r.numero} modifiée.`,
    };
  });
}

/** Met une dépense à la corbeille : son demandeur tant qu'elle n'est ni approuvée ni payée, ou qui administre. */
export async function supprimerDepense(depenseId: string): Promise<Resultat> {
  return operer(["depense.demander", "depense.administrer"], async ({ organizationId, userId, estProprietaire }) => {
    if (!UUID.test(depenseId)) return { ok: false, message: "Dépense introuvable." };
    const acteur = await acteurDepense(userId, estProprietaire);
    const r = await db.transaction((tx) => supprimerDepenseDans(tx, organizationId, depenseId, acteur));
    return { ok: true, message: r.contrepassee ? `${r.numero} supprimée : écriture ${r.contrepassee} de contre-passation, ${fmt(r.montant)} ${symboleCourt()} reviennent au compte.` : `${r.numero} supprimée.` };
  });
}

/** Paiement, avec la preuve (reçu, capture du transfert) jointe dans le même geste. */
export async function payerDepense(donnees: FormData): Promise<Resultat> {
  return operer("depense.payer", async ({ organizationId, userId }) => {
    const depenseId = id(donnees, "depenseId");
    const moyen = z.enum(["especes", "mobile_money", "banque"]).safeParse(donnees.get("moyen"));
    if (!depenseId || !moyen.success) return { ok: false, message: "Choisissez le moyen de paiement." };
    const fichiers = await lireFichiers(donnees);
    if (typeof fichiers === "string") return { ok: false, message: fichiers };

    const { numero, ecriture } = await db.transaction((tx) =>
      payerDepenseDans(
        tx,
        organizationId,
        depenseId,
        { moyen: moyen.data, reference: texte(donnees, "reference"), compteTresorerieId: id(donnees, "compteTresorerieId") },
        userId,
      ),
    );
    await joindreTout(organizationId, { depenseId }, "preuve_paiement", fichiers, userId);
    return {
      ok: true,
      message: `${numero} payée (écriture ${ecriture})${
        fichiers.length ? `, ${pluriel(fichiers.length, "preuve")} jointe${fichiers.length > 1 ? "s" : ""}` : " — pensez à joindre la preuve de paiement"
      }.`,
    };
  });
}

// ------------------------------------------------------------------ pièces

/**
 * Ajoute une photo ou une preuve à un projet ou à une dépense. Joindre la
 * preuve d'une dépense est ouvert à tout le circuit ; enrichir un projet
 * revient à qui le gère.
 */
export async function ajouterPiece(donnees: FormData): Promise<Resultat> {
  return operer(id(donnees, "depenseId") ? "depense.demander" : "projet.gerer", async ({ organizationId, userId }) => {
    const nature = z.enum(["photo", "preuve_paiement", "facture", "autre"]).safeParse(donnees.get("nature"));
    if (!nature.success) return { ok: false, message: "Choisissez la nature de la pièce." };
    const fichiers = await lireFichiers(donnees);
    if (typeof fichiers === "string") return { ok: false, message: fichiers };
    if (fichiers.length === 0) return { ok: false, message: "Choisissez au moins un fichier." };

    await joindreTout(
      organizationId,
      { projetId: id(donnees, "projetId"), depenseId: id(donnees, "depenseId") },
      nature.data,
      fichiers,
      userId,
      texte(donnees, "legende"),
    );
    const mot = nature.data === "photo" ? "photo" : nature.data === "preuve_paiement" ? "preuve" : "pièce";
    return { ok: true, message: `${pluriel(fichiers.length, mot)} ajoutée${fichiers.length > 1 ? "s" : ""}.` };
  });
}

/**
 * URL signées des pièces que l'écran affiche, demandées par le navigateur
 * une fois la page montée. Jamais au rendu : posée dans le HTML, une adresse
 * signée resterait valable pour qui retrouve la page en cache.
 */
export async function signerPiecesProjet(ids: string[]): Promise<Record<string, string>> {
  const session = await exigerEntreprise();
  if (await refusDroit("projet.consulter")) return {};
  const valides = ids.filter((id) => UUID.test(id)).slice(0, 200);
  if (valides.length === 0) return {};
  const lignes = await db
    .select({ id: piecesProjet.id, chemin: piecesProjet.chemin })
    .from(piecesProjet)
    .where(and(eq(piecesProjet.organizationId, session.organizationId), inArray(piecesProjet.id, valides), isNull(piecesProjet.deletedAt)));
  const signees = await Promise.all(lignes.map(async (l) => [l.id, await urlSignee(l.chemin)] as const));
  return Object.fromEntries(signees.filter((s): s is readonly [string, string] => s[1] !== null));
}

/** URL signée d'une seule pièce, demandée au clic par l'aperçu. */
export async function ouvrirPieceProjet(id: string): Promise<string | null> {
  return (await signerPiecesProjet([id]))[id] ?? null;
}

export async function supprimerPiece(pieceId: string): Promise<Resultat> {
  return operer("projet.gerer", async ({ organizationId, userId }) => {
    if (!UUID.test(pieceId)) return { ok: false, message: "Pièce introuvable." };
    await retirerPiece(organizationId, pieceId, userId);
    return { ok: true, message: "Pièce retirée." };
  });
}

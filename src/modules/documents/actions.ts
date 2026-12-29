"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { exigerEntreprise } from "@/lib/auth/dal";
import { refusDroit } from "@/lib/droits/garde";
import { stockageConfigure } from "@/lib/stockage";
import { refusTailleFichier } from "@/lib/taille-fichiers";
import { resoudreTeleversements } from "@/lib/televersements";

import { creerDocumentPour, supprimerDocumentPour } from "./creation";
import { urlDocument } from "./requetes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;


/**
 * Types acceptés.
 *
 * Liste fermée, et non liste noire : accepter tout sauf quelques extensions
 * laisse toujours passer ce qu'on n'a pas prévu. Les bureautiques y figurent
 * parce qu'un client envoie son devis en .docx, qu'on le veuille ou non.
 */
const TYPES_ACCEPTES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/msword",
  "application/vnd.ms-excel",
]);

function texte(donnees: FormData, champ: string): string | undefined {
  const valeur = donnees.get(champ);
  if (typeof valeur !== "string") return undefined;
  const propre = valeur.trim();
  return propre === "" ? undefined : propre;
}

/** Un identifiant facultatif venu d'un `select` : la valeur vide vaut « aucun ». */
function reference(donnees: FormData, champ: string): string | undefined {
  const valeur = texte(donnees, champ);
  return valeur && UUID.test(valeur) ? valeur : undefined;
}

// ------------------------------------------------------------------ documents

export interface EtatDocument {
  erreur?: string;
  message?: string;
}

const schemaDocument = z.object({
  nom: z.string().trim().min(2, "Indiquez le nom du document."),
  categorie: z.string().trim().max(60).optional(),
  entiteType: z
    .enum([
      "tiers",
      "employe",
      "intervenant",
      "actif",
      "article",
      "vente",
      "ecriture",
      "contrat",
      "mission",
      "organisation",
    ])
    .optional(),
  entiteLibelle: z.string().trim().max(120).optional(),
  visibilite: z.enum(["prive", "restreint", "equipe"]),
  expireLe: z.string().regex(DATE_ISO).optional(),
});

export async function deposerDocument(
  _precedent: EtatDocument,
  donnees: FormData,
): Promise<EtatDocument> {
  const session = await exigerEntreprise();

  const refus = await refusDroit("documents.gerer");
  if (refus) return refus;

  const analyse = schemaDocument.safeParse({
    nom: donnees.get("nom"),
    categorie: texte(donnees, "categorie"),
    entiteType: texte(donnees, "entiteType"),
    entiteLibelle: texte(donnees, "entiteLibelle"),
    visibilite: donnees.get("visibilite") ?? "equipe",
    expireLe: texte(donnees, "expireLe"),
  });

  if (!analyse.success) return { erreur: analyse.error.issues[0].message };

  const valeurs = analyse.data;
  const entiteId = reference(donnees, "entiteId");

  if (valeurs.entiteType && !entiteId) {
    return { erreur: "Choisissez l'élément auquel rattacher ce document." };
  }

  // ------------------------------------------------------------- le fichier
  const perdu = await resoudreTeleversements(donnees);
  if (perdu) return { erreur: perdu };
  const brut = donnees.get("fichier");
  let fichier: { nom: string; typeMime: string; contenu: ArrayBuffer } | null = null;

  if (brut instanceof File && brut.size > 0) {
    if (!stockageConfigure()) {
      return {
        erreur:
          "Le dépôt de fichiers n'est pas configuré. La fiche peut être créée " +
          "sans pièce jointe, ou renseignez STOCKAGE_LOCAL.",
      };
    }
    // 15 Mo par fichier, comme partout (`src/lib/taille-fichiers.ts`).
    const tropLourd = refusTailleFichier(brut.name, brut.size);
    if (tropLourd) return { erreur: tropLourd };
    if (!TYPES_ACCEPTES.has(brut.type)) {
      return {
        erreur: `Format non accepté (${brut.type || "inconnu"}). PDF, image ou document bureautique.`,
      };
    }

    fichier = {
      nom: brut.name,
      typeMime: brut.type,
      contenu: await brut.arrayBuffer(),
    };
  }

  try {
    const { avecFichier } = await creerDocumentPour(
      session.organizationId,
      {
        nom: valeurs.nom,
        categorie: valeurs.categorie ?? null,
        entiteType: valeurs.entiteType ?? null,
        entiteId: entiteId ?? null,
        entiteLibelle: valeurs.entiteLibelle ?? null,
        visibilite: valeurs.visibilite,
        expireLe: valeurs.expireLe ?? null,
        fichier,
      },
      session.userId,
    );

    revalidatePath("/documents", "layout");
    return {
      message: avecFichier
        ? `« ${valeurs.nom} » déposé.`
        : `« ${valeurs.nom} » enregistré, sans pièce jointe.`,
    };
  } catch (erreur) {
    if (erreur instanceof Error) return { erreur: erreur.message };
    throw erreur;
  }
}

export async function supprimerDocument(donnees: FormData): Promise<void> {
  const session = await exigerEntreprise();

  const refus = await refusDroit("documents.gerer");
  if (refus) return;

  const id = texte(donnees, "id");
  if (!id || !UUID.test(id)) return;

  await supprimerDocumentPour(session.organizationId, id, session.userId);
  revalidatePath("/documents", "layout");
}

/**
 * Rend une URL de lecture, valable cinq minutes.
 *
 * Signée à la demande, jamais rendue dans le HTML de la page : une URL de
 * bucket privé posée dans une page en cache resterait valable pour qui la
 * retrouve, alors que ce module existe précisément pour que les pièces
 * personnelles ne circulent pas.
 */
export async function ouvrirDocument(documentId: string): Promise<string | null> {
  const session = await exigerEntreprise();

  const refus = await refusDroit("documents.consulter");
  if (refus) return null;

  if (!UUID.test(documentId)) return null;

  return urlDocument(session.organizationId, documentId);
}

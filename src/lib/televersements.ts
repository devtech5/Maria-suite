import "server-only";

import { after } from "next/server";

import { session } from "@/lib/auth/dal";
import { signerLien, verifierLien } from "@/lib/liens-publics";
import { cheminTeleversement, lireFichier, purgerTeleversements } from "@/lib/stockage";

import { DUREE_TELEVERSEMENT_HEURES, estJeton, PREFIXE_JETON } from "./televersements-commun";

/**
 * Côté serveur de l'envoi préalable (`src/lib/televersements-commun.ts`).
 *
 * Le jeton est signé (HMAC, `AUTH_SECRET`) et porte l'entreprise, le compte,
 * l'identifiant du fichier gardé de côté, son nom, son type et sa taille :
 * rien en base. Il ne vaut que pour le compte qui a envoyé le fichier, et
 * jamais au-delà d'un jour.
 */

const OBJET = "televersement";

export interface FichierEnAttente {
  organizationId: string;
  userId: string;
  id: string;
  nom: string;
  typeMime: string;
  taille: number;
}

export function signerTeleversement(f: FichierEnAttente, maintenant = Date.now()): string {
  return signerLien(
    [OBJET, f.organizationId, f.userId, f.id, Buffer.from(f.nom).toString("base64url"), f.typeMime, String(f.taille)],
    DUREE_TELEVERSEMENT_HEURES / 24,
    maintenant,
  );
}

/** Ce que désigne le jeton, s'il est intact, non expiré et bien de ce compte. */
export function lireJeton(
  jeton: string,
  qui: { organizationId: string; userId: string },
  maintenant = Date.now(),
): FichierEnAttente | null {
  const parties = verifierLien(jeton, maintenant);
  if (!parties || parties.length !== 7 || parties[0] !== OBJET) return null;
  const [, organizationId, userId, id, nom, typeMime, taille] = parties;
  if (organizationId !== qui.organizationId || userId !== qui.userId) return null;
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const octets = Number(taille);
  if (!Number.isInteger(octets) || octets < 0) return null;
  return { organizationId, userId, id, nom: Buffer.from(nom, "base64url").toString(), typeMime, taille: octets };
}

/**
 * Remplace, dans le formulaire reçu par une action, chaque jeton par le
 * fichier qu'il désigne : la suite de l'action lit un `File`, comme avant.
 * À appeler en tête de toute action dont le formulaire envoie des fichiers
 * avec `data-televersement` (ou `ChoixFichiers`, ou `versJeton`).
 *
 * Rend le motif du refus si un jeton ne mène plus à rien (expiré, effacé, ou
 * d'un autre compte), `null` sinon.
 */
export async function resoudreTeleversements(donnees: FormData): Promise<string | null> {
  const cles = [...new Set([...donnees.keys()])].filter((cle) => donnees.getAll(cle).some(estJeton));
  if (cles.length === 0) return null;

  const active = await session();
  if (!active?.organizationId) return "Votre session a pris fin : reconnectez-vous, puis joignez le fichier à nouveau.";
  const qui = { organizationId: active.organizationId, userId: active.userId };

  for (const cle of cles) {
    const valeurs = donnees.getAll(cle);
    const resolues: (string | File)[] = [];
    for (const valeur of valeurs) {
      if (!estJeton(valeur)) {
        resolues.push(valeur);
        continue;
      }
      const fichier = lireJeton(valeur.slice(PREFIXE_JETON.length), qui);
      const contenu = fichier ? await lireFichier(cheminTeleversement(fichier.organizationId, fichier.id)) : null;
      if (!fichier || !contenu || contenu.byteLength !== fichier.taille) {
        return `${fichier ? `« ${fichier.nom} »` : "Un fichier"} n'est plus disponible : joignez-le à nouveau.`;
      }
      resolues.push(new File([new Uint8Array(contenu)], fichier.nom, { type: fichier.typeMime }));
    }
    donnees.delete(cle);
    for (const v of resolues) donnees.append(cle, v);
  }
  return null;
}

/** Plus d'une purge par heure et par processus ne servirait à rien. */
const PAS_PURGE_MS = 60 * 60 * 1000;
let dernierePurge = 0;

/**
 * Efface, après la réponse, les fichiers envoyés et jamais repris (formulaire
 * abandonné, onglet fermé) : au-delà de leur jour de validité, plus aucun
 * jeton ne les désigne.
 */
export function purgerTeleversementsApresReponse(): void {
  const maintenant = Date.now();
  if (maintenant - dernierePurge < PAS_PURGE_MS) return;
  dernierePurge = maintenant;
  after(async () => {
    try {
      await purgerTeleversements(new Date(maintenant - DUREE_TELEVERSEMENT_HEURES * 3600 * 1000));
    } catch (erreur) {
      console.error("Purge des envois en attente", erreur);
    }
  });
}

import "server-only";

import { peut } from "@/lib/droits/garde";
import { moduleOuvert } from "@/lib/modules/garde";
import { cheminMasque } from "@/lib/navigation";
import { EN_TETE_SYNCHRO, sessionSynchro } from "@/modules/synchro/garde";

import type { ActeurVisite } from "./visites-regles";

/**
 * Portes des appels de la saisie des rapports de visite. Par des routes et
 * non des actions serveur : l'écran hors ligne, gardé sur l'appareil, survit
 * à un déploiement, pas l'adresse d'une action. Mêmes droits que les écrans.
 */

const SANS_CACHE = { "Cache-Control": "no-store, private" };
export const repondre = (corps: object, status = 200) => Response.json(corps, { status, headers: SANS_CACHE });

export async function surVisite(requete: Request, travail: (organizationId: string, acteur: ActeurVisite) => Promise<Response>): Promise<Response> {
  // Un autre site ne peut pas poser cet en-tête sans permission du navigateur.
  if (requete.headers.get(EN_TETE_SYNCHRO) !== "1") return repondre({ message: "Appel incomplet." }, 400);
  const garde = await sessionSynchro();
  if (!garde.ok) return repondre({ message: garde.refus.message }, garde.refus.status);
  const s = garde.session;
  const [consulter, relecteur] = await Promise.all([peut("projet.consulter"), peut("projet.gerer")]);
  if (!moduleOuvert("projet") || !consulter || cheminMasque("/projets/visites", s.entreesMasquees)) return repondre({ message: "Votre compte n'ouvre pas les rapports de visite." }, 403);
  try {
    return await travail(s.organizationId, { userId: s.userId, relecteur });
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    if (message && !message.startsWith("Failed query") && message.length < 260) return repondre({ message }, 422);
    console.error("Rapport de visite", erreur);
    return repondre({ message: "L'enregistrement n'a pas abouti. Réessayez." }, 500);
  }
}

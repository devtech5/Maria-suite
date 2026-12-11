import { session } from "@/lib/auth/dal";
import { newId } from "@/lib/ids";
import { cheminTeleversement, deposer, stockageConfigure } from "@/lib/stockage";
import { refusTailleFichier, TAILLE_MAX_TELEVERSEMENT } from "@/lib/taille-fichiers";
import { purgerTeleversementsApresReponse, signerTeleversement } from "@/lib/televersements";
import { EN_TETE_NOM } from "@/lib/televersements-commun";

/**
 * Envoi d'un fichier avant son formulaire (`src/lib/televersements-commun.ts`).
 *
 * Le corps est le fichier, brut : le navigateur en suit la progression. Le
 * fichier est gardé de côté sous l'entreprise ; la réponse est un jeton signé
 * que le formulaire enverra à sa place. Rien n'est encore rattaché à quoi que
 * ce soit : l'action qui reprend le jeton contrôle format, droits et taille
 * comme pour un fichier reçu directement.
 */
export const dynamic = "force-dynamic";

const refus = (status: number, message: string) => Response.json({ message }, { status });

export async function POST(requete: Request) {
  // Un en-tête maison : un autre site ne peut pas l'envoyer sans permission
  // préalable du navigateur, qui ne la donne pas.
  const nomCode = requete.headers.get(EN_TETE_NOM);
  if (!nomCode) return refus(400, "Envoi incomplet.");

  const active = await session();
  if (!active?.organizationId || active.verrouillee) return refus(401, "Votre session a pris fin : reconnectez-vous.");
  if (!stockageConfigure()) return refus(503, "Le dépôt de fichiers n'est pas configuré.");

  let nom: string;
  try {
    nom = decodeURIComponent(nomCode).slice(0, 255) || "fichier";
  } catch {
    return refus(400, "Nom de fichier illisible.");
  }

  // Refusé avant de lire le corps : rien de trop lourd ne part en mémoire.
  const annonce = Number(requete.headers.get("content-length"));
  if (Number.isFinite(annonce) && annonce > TAILLE_MAX_TELEVERSEMENT) return refus(413, refusTailleFichier(nom, annonce, TAILLE_MAX_TELEVERSEMENT)!);

  const contenu = await requete.arrayBuffer();
  // Le plus grand des plafonds : l'action qui reprend le fichier applique le sien.
  const tropLourd = refusTailleFichier(nom, contenu.byteLength, TAILLE_MAX_TELEVERSEMENT);
  if (tropLourd) return refus(413, tropLourd);
  if (contenu.byteLength === 0) return refus(400, `« ${nom} » est vide.`);

  const id = newId();
  const typeMime = (requete.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase() || "application/octet-stream";
  const depot = await deposer({ chemin: cheminTeleversement(active.organizationId, id), contenu, typeMime });
  if (!depot.ok) return refus(500, depot.raison);

  purgerTeleversementsApresReponse();
  const jeton = signerTeleversement({
    organizationId: active.organizationId,
    userId: active.userId,
    id,
    nom,
    typeMime,
    taille: contenu.byteLength,
  });
  return Response.json({ jeton });
}

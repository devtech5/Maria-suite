import { aujourdhuiLocal } from "@/modules/projets/journal";
import { enregistrerVisitePour } from "@/modules/projets/visites";
import { repondre, surVisite } from "@/modules/projets/visites-api";
import { estIdentifiant, lireVisite } from "@/modules/projets/visites-regles";

export const dynamic = "force-dynamic";

/** Enregistre la saisie d'un rapport de visite ; rend sa version et les photos dont le fichier manque. */
export async function POST(requete: Request) {
  return surVisite(requete, async (org, acteur) => {
    const corps = (await requete.json().catch(() => null)) as { id?: unknown; version?: unknown; forcer?: unknown; appareil?: unknown; donnees?: unknown } | null;
    const donnees = lireVisite(corps?.donnees);
    if (!corps || !donnees || !estIdentifiant(corps.id)) return repondre({ message: "Rapport illisible." }, 400);
    const version = Number.isInteger(corps.version) ? (corps.version as number) : null;
    const r = await enregistrerVisitePour(org, acteur, corps.id, donnees, version, aujourdhuiLocal(), { forcer: corps.forcer === true, appareil: estIdentifiant(corps.appareil) ? corps.appareil : null });
    return repondre(r, r.issue === "conflit" ? 409 : 200);
  });
}

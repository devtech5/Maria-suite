import { aujourdhuiLocal } from "@/modules/projets/journal";
import { transmettreVisitePour } from "@/modules/projets/visites";
import { repondre, surVisite } from "@/modules/projets/visites-api";
import { estIdentifiant } from "@/modules/projets/visites-regles";

export const dynamic = "force-dynamic";

export async function POST(requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return surVisite(requete, async (org, acteur) => {
    if (!estIdentifiant(id)) return repondre({ message: "Rapport inconnu." }, 400);
    return repondre({ issue: "transmis", ...(await transmettreVisitePour(org, acteur, id, aujourdhuiLocal())) });
  });
}

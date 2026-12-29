import { TAILLE_MAX_FICHIER } from "@/lib/taille-fichiers";
import { deposerPhotoVisitePour } from "@/modules/projets/visites";
import { repondre, surVisite } from "@/modules/projets/visites-api";
import { estIdentifiant } from "@/modules/projets/visites-regles";

export const dynamic = "force-dynamic";

/** Le fichier d'une photo, réduite par l'appareil. */
export async function PUT(requete: Request, { params }: { params: Promise<{ id: string; photo: string }> }) {
  const { id, photo } = await params;
  return surVisite(requete, async (org, acteur) => {
    if (!estIdentifiant(id) || !estIdentifiant(photo)) return repondre({ message: "Photo inconnue." }, 400);
    if (Number(requete.headers.get("content-length") ?? 0) > TAILLE_MAX_FICHIER) return repondre({ message: "Photo trop lourde." }, 413);
    const contenu = new Uint8Array(await requete.arrayBuffer());
    if (contenu.byteLength > TAILLE_MAX_FICHIER) return repondre({ message: "Photo trop lourde." }, 413);
    await deposerPhotoVisitePour(org, acteur, id, photo, contenu);
    return repondre({ issue: "recue" });
  });
}

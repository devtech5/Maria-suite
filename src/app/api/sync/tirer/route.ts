import { EN_TETE_SYNCHRO, sessionSynchro } from "@/modules/synchro/garde";
import { instantanePour } from "@/modules/synchro/tirer";

/**
 * Ce que l'appareil emporte pour travailler sans réseau
 * (`src/modules/synchro/tirer.ts`). Jamais mis en cache, ni par le service
 * worker ni par un intermédiaire : données de l'entreprise.
 */
export const dynamic = "force-dynamic";

const SANS_CACHE = { "Cache-Control": "no-store, private" };

export async function GET(requete: Request) {
  if (requete.headers.get(EN_TETE_SYNCHRO) !== "1") return Response.json({ message: "Appel incomplet." }, { status: 400, headers: SANS_CACHE });
  const garde = await sessionSynchro();
  if (!garde.ok) return Response.json({ message: garde.refus.message }, { status: garde.refus.status, headers: SANS_CACHE });
  try {
    return Response.json(await instantanePour(garde.session), { headers: SANS_CACHE });
  } catch (erreur) {
    console.error("Synchronisation : instantané en échec", erreur);
    return Response.json({ message: "Les données n'ont pas pu être préparées. Réessayez." }, { status: 500, headers: SANS_CACHE });
  }
}

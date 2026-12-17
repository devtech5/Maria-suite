import { LOT_MAX, lireMutation, type Mutation } from "@/lib/hors-ligne/regles";
import { EN_TETE_SYNCHRO, sessionSynchro } from "@/modules/synchro/garde";
import { appliquerLot } from "@/modules/synchro/pousser";

/**
 * Reçoit les saisies faites hors ligne (`src/modules/synchro/pousser.ts`).
 * Idempotent par l'identifiant de chaque saisie, produit par l'appareil.
 */
export const dynamic = "force-dynamic";

const SANS_CACHE = { "Cache-Control": "no-store, private" };
const refus = (status: number, message: string) => Response.json({ message }, { status, headers: SANS_CACHE });

export async function POST(requete: Request) {
  if (requete.headers.get(EN_TETE_SYNCHRO) !== "1") return refus(400, "Appel incomplet.");
  const garde = await sessionSynchro();
  if (!garde.ok) return refus(garde.refus.status, garde.refus.message);

  let corps: { appareil?: unknown; mutations?: unknown };
  try {
    corps = await requete.json();
  } catch {
    return refus(400, "Envoi illisible.");
  }
  const appareil = typeof corps.appareil === "string" && /^[0-9a-z-]{8,64}$/i.test(corps.appareil) ? corps.appareil : null;
  if (!appareil || !Array.isArray(corps.mutations)) return refus(400, "Envoi illisible.");
  if (corps.mutations.length > LOT_MAX) return refus(413, `${LOT_MAX} saisies au plus par envoi.`);

  const lues: Mutation[] = [];
  const illisibles: { id: string; issue: "rejetee"; message: string }[] = [];
  for (const brut of corps.mutations) {
    const m = lireMutation(brut);
    if (m) lues.push(m);
    else {
      const id = (brut as { id?: unknown })?.id;
      if (typeof id === "string") illisibles.push({ id, issue: "rejetee", message: "Saisie illisible : ressaisissez-la." });
    }
  }
  const reponses = await appliquerLot(garde.session, appareil, lues);
  return Response.json({ reponses: [...reponses, ...illisibles] }, { headers: SANS_CACHE });
}

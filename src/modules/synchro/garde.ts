import "server-only";

import { exigerEntreprise, session } from "@/lib/auth/dal";
import type { SessionActive } from "@/lib/auth/session";

export { EN_TETE_SYNCHRO } from "@/lib/hors-ligne/regles";

export type Refus = { status: number; message: string };

/**
 * Session d'un appel de synchronisation. Ne redirige jamais : un appareil
 * attend une réponse JSON. Mêmes portes que les écrans (session vivante, non
 * verrouillée, mot de passe définitif, règlement accepté), reprises de
 * `exigerEntreprise`.
 */
export async function sessionSynchro(): Promise<{ ok: true; session: SessionActive & { organizationId: string } } | { ok: false; refus: Refus }> {
  const active = await session();
  if (!active?.organizationId || active.verrouillee) {
    return { ok: false, refus: { status: 401, message: "Votre session a pris fin : reconnectez-vous pour synchroniser." } };
  }
  try {
    // Redirige (lève) si le mot de passe est provisoire ou le règlement à accepter.
    return { ok: true, session: await exigerEntreprise() };
  } catch {
    return { ok: false, refus: { status: 403, message: "Ouvrez l'application en ligne : une étape vous y attend avant de synchroniser." } };
  }
}

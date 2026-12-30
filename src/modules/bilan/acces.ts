import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";

/** Qui lit le bilan général, et qui en saisit les chiffres de référence : la direction qui tient aussi les écritures, pas un associé. */
export const accesBilan = cache(async () => {
  const [session, droits] = await Promise.all([exigerEntreprise(), droitsActifs()]);
  const consulter = droits.has("bilan.consulter");
  return { session, droits, consulter, saisir: consulter && droits.has("comptabilite.ecriture.enregistrer") };
});

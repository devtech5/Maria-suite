import "server-only";

import { cache } from "react";

import { peut } from "@/lib/droits/garde";
import { accesCrm } from "@/modules/crm/acces";

/**
 * Qui voit quoi : la Gérance (`commercial.prospection.superviser`), toute
 * l'équipe ; un commercial, son activité. Mêmes droits que la prospection et
 * les affaires. Les passations s'ouvrent aussi aux travaux
 * (`projet.consulter`), qui les reçoivent.
 */
export const accesActivite = cache(async () => {
  const [a, consulterProjets, gererProjets] = await Promise.all([accesCrm(), peut("projet.consulter"), peut("projet.gerer")]);
  return { ...a, consulterProjets, gererProjets };
});

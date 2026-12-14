import "server-only";

import { cache } from "react";

import { peut } from "@/lib/droits/garde";
import { accesProspection } from "@/modules/prospection/acces";

import type { Affaire } from "./schema";

/**
 * Qui voit et fait avancer quelle affaire : la supervision, toutes ; un
 * commercial, celles qui lui sont attribuées et celles qu'il a ouvertes.
 * Mêmes droits que la prospection, dont les affaires sont la suite.
 *
 * Les échanges notés sur une fiche client suivent la fiche : qui gère les
 * clients, ou prospecte, en note.
 */
export const accesCrm = cache(async () => {
  const p = await accesProspection();
  const gererClients = await peut("tiers.fiche.gerer");
  const voit = (a: Pick<Affaire, "commercialId" | "creePar">) =>
    p.superviser || (p.planifier && ((p.monCommercialId !== null && a.commercialId === p.monCommercialId) || a.creePar === p.session.userId));
  return {
    session: p.session,
    /** Ouvrir une affaire. */
    affaires: p.planifier,
    superviser: p.superviser,
    monCommercialId: p.monCommercialId,
    voit,
    /** Noter un échange ou planifier un suivi sur une fiche client. */
    noterEchanges: gererClients || p.planifier,
    gererClients,
  };
});

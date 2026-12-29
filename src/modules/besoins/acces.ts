import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";

import type { ActeurBesoin } from "./regles";
import { departementsDuCompte } from "./requetes";

/** La session, ses départements et ce qu'elle peut faire des besoins. */
export const accesBesoins = cache(async () => {
  const session = await exigerEntreprise();
  const [droits, departements] = await Promise.all([droitsActifs(), departementsDuCompte(session.organizationId, session.userId)]);
  const acteur: ActeurBesoin = {
    userId: session.userId,
    estProprietaire: session.estProprietaire,
    serviceIds: departements.map((d) => d.id),
    superviser: droits.has("besoins.superviser"),
  };
  return { session, acteur, departements, exprimer: droits.has("besoins.exprimer") };
});

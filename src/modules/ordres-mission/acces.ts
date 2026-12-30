import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { categorieDuRole } from "@/lib/droits/rubriques";

import { departementEmetteur } from "./ordres";
import type { ActeurOrdre } from "./regles";

/** La session, son département et ce qu'elle peut faire des ordres de mission. */
export const accesOrdres = cache(async () => {
  const session = await exigerEntreprise();
  const [droits, departement] = await Promise.all([droitsActifs(), departementEmetteur(session.organizationId, session.userId)]);
  const acteur: ActeurOrdre = {
    userId: session.userId,
    estProprietaire: session.estProprietaire,
    dirigeant: session.estProprietaire || categorieDuRole(session.roleCle) === "pdg",
    serviceId: departement?.id ?? null,
    serviceEmetteur: departement?.emetteur ?? false,
    reviser: droits.has("missions.ordre.reviser"),
    valider: droits.has("missions.ordre.valider"),
    regler: droits.has("missions.ordre.regler"),
  };
  return { session, acteur, departement, consulter: droits.has("missions.ordre.emettre") };
});

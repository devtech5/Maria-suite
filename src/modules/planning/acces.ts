import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { departementDuCompte } from "@/modules/budgets/budgets";

import type { ActeurAgenda } from "./agenda";
import { titulaireAgenda } from "./agenda-titulaire";
import type { ActeurDepartement } from "./departement-regles";

/** La session et ce qu'elle peut faire de l'agenda, des semaines types et des plannings de département. */
export const accesPlanning = cache(async () => {
  const session = await exigerEntreprise();
  const [droits, titulaire, departement] = await Promise.all([droitsActifs(), titulaireAgenda(session.organizationId), departementDuCompte(session.organizationId, session.userId)]);
  const agenda: ActeurAgenda = {
    userId: session.userId,
    tient: droits.has("planning.direction.gerer") || (titulaire !== null && titulaire.userId === session.userId && droits.has("planning.utiliser")),
    gereEquipe: droits.has("planning.gerer"),
  };
  const departemental: ActeurDepartement = {
    userId: session.userId,
    estProprietaire: session.estProprietaire,
    serviceId: departement?.id ?? null,
    valide: droits.has("planning.departement.valider"),
  };
  return { session, droits, titulaire, departement, agenda, departemental };
});

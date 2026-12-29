import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { cheminMasque } from "@/lib/navigation";

import { departementDuCompte } from "./budgets";
import type { ActeurBudget } from "./regles";

/** La session, son département et ce qu'elle peut faire des budgets. */
export const accesBudgets = cache(async () => {
  const session = await exigerEntreprise();
  const [droits, departement] = await Promise.all([droitsActifs(), departementDuCompte(session.organizationId, session.userId)]);
  const acteur: ActeurBudget = {
    userId: session.userId,
    estProprietaire: session.estProprietaire,
    serviceId: departement?.id ?? null,
    preparer: droits.has("budgets.preparer"),
    direction: droits.has("budgets.direction.valider"),
    comptabilite: droits.has("budgets.comptabilite.valider"),
  };
  // Budgets masqués au rôle ou au compte : fermés aussi à une action appelée depuis un autre écran.
  const consulter = droits.has("budgets.consulter") && !cheminMasque("/budgets", session.entreesMasquees);
  return { session, acteur, departement, consulter };
});

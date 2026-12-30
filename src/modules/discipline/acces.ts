import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { equipeDe } from "@/modules/personnes/equipe";
import { salarieDuCompte } from "@/modules/presences/creation";

import type { ActeurDiscipline } from "./regles";

/** La session, sa place dans l'organigramme et ce qu'elle peut faire de la discipline. */
export const accesDiscipline = cache(async () => {
  const session = await exigerEntreprise();
  const [droits, equipe, moi] = await Promise.all([droitsActifs(), equipeDe(session.organizationId, session.userId), salarieDuCompte(session.organizationId, session.userId)]);
  const acteur: ActeurDiscipline = {
    userId: session.userId,
    employeeId: moi?.id ?? null,
    equipe: equipe.fiches,
    consulter: droits.has("discipline.consulter"),
    prononcer: droits.has("discipline.prononcer"),
    avertir: droits.has("discipline.avertir"),
  };
  return { session, acteur, utiliser: droits.has("discipline.utiliser"), suit: acteur.consulter || acteur.prononcer || acteur.equipe.size > 0 };
});

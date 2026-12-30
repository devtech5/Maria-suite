import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { equipeDe } from "@/modules/personnes/equipe";
import { salarieDuCompte } from "@/modules/presences/creation";

import { comptesQuiDecident } from "./direction";
import type { ActeurDiscipline } from "./regles";

/** La session, sa place dans l'organigramme et ce qu'elle peut faire de la discipline. */
export const accesDiscipline = cache(async () => {
  const session = await exigerEntreprise();
  const [droits, equipe, moi, decideurs] = await Promise.all([droitsActifs(), equipeDe(session.organizationId, session.userId), salarieDuCompte(session.organizationId, session.userId), comptesQuiDecident(session.organizationId)]);
  const acteur: ActeurDiscipline = {
    userId: session.userId,
    employeeId: moi?.id ?? null,
    equipe: equipe.fiches,
    consulter: droits.has("discipline.consulter"),
    prononcer: decideurs.includes(session.userId),
    // Une délégation se donne à quelqu'un : un rôle qui détient tous les droits ne la reçoit pas d'office.
    avertir: droits.has("discipline.avertir") && !droits.has("discipline.prononcer"),
  };
  return { session, acteur, decideurs, utiliser: droits.has("discipline.utiliser"), suit: acteur.consulter || acteur.prononcer || acteur.equipe.size > 0 };
});

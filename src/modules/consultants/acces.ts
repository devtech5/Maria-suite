import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";

import type { ActeurConsultants } from "./regles";

/** La session et ce qu'elle peut faire des cabinets. Sans droit, il reste ses propres recommandations. */
export const accesConsultants = cache(async () => {
  const [session, droits] = await Promise.all([exigerEntreprise(), droitsActifs()]);
  const gerer = droits.has("consultants.gerer");
  const acteur: ActeurConsultants = { userId: session.userId, gerer, consulter: gerer || droits.has("consultants.consulter") };
  return { session, acteur };
});

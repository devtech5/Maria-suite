import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";

import type { ActeurVisite } from "./visites-regles";

/** Qui consulte les projets rédige des rapports de visite ; qui les gère les relit. */
export const accesVisites = cache(async () => {
  const [session, consulter, relecteur] = await Promise.all([exigerEntreprise(), peut("projet.consulter"), peut("projet.gerer")]);
  const acteur: ActeurVisite = { userId: session.userId, relecteur };
  return { session, consulter, acteur };
});

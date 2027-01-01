import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";

import { estEditeur, estReliee } from "./donnees";

export const accesSupport = cache(async () => {
  const session = await exigerEntreprise();
  const droits = await droitsActifs();
  return {
    session,
    ecrire: droits.has("support.utiliser"),
    traiter: droits.has("support.traiter"),
    /** Retours des entreprises clientes, chez l'éditeur : le propriétaire et l'administrateur. */
    clients: estEditeur() && droits.has("support.clients"),
    /** Créer ou couper la clé d'un client : le propriétaire seul. */
    relier: estEditeur() && session.estProprietaire,
    reliee: estReliee(),
  };
});

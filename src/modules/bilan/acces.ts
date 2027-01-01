import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { comptesDecides, deciderAccesModule, tientLesAcces } from "@/lib/droits/acces-pdg";
import { droitsActifs } from "@/lib/droits/garde";

/** Qui lit le bilan général, et qui en saisit les chiffres de référence : la direction qui tient aussi les écritures, pas un associé. */
export const sessionBilan = cache(async () => {
  const [session, droits] = await Promise.all([exigerEntreprise(), droitsActifs()]);
  const consulter = droits.has("bilan.consulter");
  return { session, droits, consulter, regler: consulter && (await tientLesAcces(session)), saisir: consulter && droits.has("comptabilite.ecriture.enregistrer") };
});

/** Tous les comptes actifs, et ce que chacun voit du bilan. */
export const comptesBilan = (org: string) => comptesDecides(org, "bilan");

/** Ouvre ou ferme le bilan à un compte. L'appelant a vérifié que l'auteur tient l'accès. */
export const deciderAccesPour = (org: string, auteurId: string, userId: string, ouvert: boolean) => deciderAccesModule(org, auteurId, "bilan", userId, ouvert);

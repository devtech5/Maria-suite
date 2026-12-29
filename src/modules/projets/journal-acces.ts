import "server-only";

import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";

import { equipeDuProjet, projetDuTerrain } from "./terrain";
import { estChef, peutExaminer, type Acteur } from "./terrain-regles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Qui agit sur le chantier, et ce qu'il peut y faire :
 * - rédiger le journal : tout membre en poste de l'équipe, le chef de projet, l'encadrement (`projet.gerer`) ;
 * - valider le journal : le conducteur de travaux (superviseur), le chef de projet, l'encadrement ;
 * - pointer arrivées et départs : les mêmes que la validation, ou qui saisit les pointages du Personnel ;
 * - verser : qui règle les intervenants (`personnes.paiement.regler`).
 */
export async function accesChantier(projetId: string) {
  const session = await exigerEntreprise();
  if (!UUID.test(projetId)) return null;
  const [projet, equipe, gestionnaire, consulter, saisirPointage, regler] = await Promise.all([
    projetDuTerrain(session.organizationId, projetId),
    equipeDuProjet(session.organizationId, projetId),
    peut("projet.gerer"),
    peut("projet.consulter"),
    peut("personnes.pointage.saisir"),
    peut("personnes.paiement.regler"),
  ]);
  if (!projet) return null;
  const acteur: Acteur = { userId: session.userId, gestionnaire };
  const valider = peutExaminer(acteur, projet, equipe);
  const enPoste = equipe.some((m) => m.actif && m.userId === session.userId);
  return {
    session,
    gestionnaire,
    projet,
    equipe,
    voir: consulter || enPoste || estChef(acteur, projet),
    rediger: valider || enPoste,
    valider,
    pointer: valider || saisirPointage,
    regler,
    /** Ceux qu'on prévient quand une page attend sa validation. */
    valideurs: [equipe.find((m) => m.actif && m.role === "superviseur")?.userId ?? null, projet.responsableUserId].filter((u): u is string => Boolean(u)),
  };
}


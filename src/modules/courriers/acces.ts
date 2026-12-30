import "server-only";

import { cache } from "react";

import { exigerEntreprise } from "@/lib/auth/dal";
import { estRolePdg } from "@/lib/droits/catalogue";
import { droitsActifs } from "@/lib/droits/garde";
import { departementsDuCompte } from "@/modules/besoins/requetes";
import { attenduSur } from "@/modules/documents/visas/ecran";
import { ficheCourrier } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

import { ficheDe, voitFiche, vuDe } from "./donnees";
import type { ActeurCourrier } from "./regles";

/** La session, ses départements et ce qu'elle peut faire des courriers. */
export const accesCourriers = cache(async () => {
  const session = await exigerEntreprise();
  const [droits, departements] = await Promise.all([droitsActifs(), departementsDuCompte(session.organizationId, session.userId)]);
  const acteur: ActeurCourrier = {
    userId: session.userId,
    estProprietaire: session.estProprietaire,
    serviceIds: departements.map((d) => d.id),
    gerer: droits.has("documents.courrier.rediger"),
    consulter: droits.has("documents.consulter"),
    imputer: droits.has("courrier.imputer"),
    // Qui valide n'a pas à déclarer conforme : il valide, même un courrier pas encore vérifié.
    verifier: droits.has("courrier.verifier") && !droits.has("courrier.valider"),
    valider: droits.has("courrier.valider"),
    estPdg: estRolePdg(session.roleCle),
  };
  return { session, acteur, rediger: droits.has("courrier.rediger"), voitTout: acteur.estProprietaire || acteur.gerer || acteur.consulter || acteur.imputer };
});

/** Un courrier que la session peut lire, et sa fiche à signer ; `null` sinon. */
export async function courrierLisible(id: string) {
  const a = await accesCourriers();
  const org = a.session.organizationId;
  const fiche = await ficheDe(org, id);
  if (!fiche) return null;
  const visee = ficheCourrier(await titulairesVisas(org), fiche.courrier);
  const signataire = await attenduSur(visee);
  if (!voitFiche(a.acteur, fiche, signataire)) return null;
  return { ...a, org, fiche, visee, vu: vuDe(a.acteur, fiche, signataire) };
}

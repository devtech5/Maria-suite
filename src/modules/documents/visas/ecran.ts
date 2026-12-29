import "server-only";

import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { moduleOuvert } from "@/lib/modules/garde";

import { signatureGardee } from "../signatures/donnees";
import { casesDuCircuit, comptesDe, etatVisas, type EtatVisas, type FicheAViser } from "./donnees";

export interface VisasEcran extends EtatVisas {
  /** Ma signature gardée, proposée d'office. */
  gardee: string | null;
}

/**
 * Pour une page de fiche : ses signatures, et celles que la session peut
 * poser. À n'appeler qu'APRÈS avoir vérifié le droit de lire la fiche.
 */
export async function visasDeFiche(fiche: FicheAViser): Promise<VisasEcran> {
  const session = await exigerEntreprise();
  const droits = await droitsActifs();
  const etat = await etatVisas(session.organizationId, { userId: session.userId, nom: session.nom, droits }, fiche);
  const signer = moduleOuvert("documents") && droits.has("documents.signature.signer");
  const aSigner = signer ? etat.aSigner : [];
  const gardee = aSigner.some((a) => a.facon === "compte") ? await signatureGardee(session.organizationId, session.userId) : null;
  return { ...etat, aSigner, gardee: gardee?.signature ?? null };
}

/**
 * La session est-elle attendue sur cette fiche ? Le supérieur hiérarchique,
 * le bénéficiaire, le titulaire d'un poste ajouté au circuit : qui doit
 * signer une fiche peut la lire, même sans le droit de son module.
 */
export async function attenduSur(fiche: FicheAViser): Promise<boolean> {
  if (fiche.fermee) return false;
  const session = await exigerEntreprise();
  const { cases } = await casesDuCircuit(session.organizationId, fiche.type, fiche.cases);
  return cases.some((c) => comptesDe(c).includes(session.userId));
}

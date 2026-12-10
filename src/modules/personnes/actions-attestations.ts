"use server";

import { revalidatePath } from "next/cache";

import { exigerEntreprise } from "@/lib/auth/dal";
import { refusDroit } from "@/lib/droits/garde";

import { annulerAttestationPour, delivrerAttestationPour } from "./attestations-donnees";

export type EtatAttestation = { ok?: boolean; message?: string; id?: string; numero?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function texte(donnees: FormData, champ: string): string {
  const v = donnees.get(champ);
  return typeof v === "string" ? v.trim() : "";
}

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Attestation de travail", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

/** Délivrer une attestation de travail : droit `personnes.dossier.gerer`, celui des RH. */
export async function delivrerAttestation(_precedent: EtatAttestation, donnees: FormData): Promise<EtatAttestation> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("personnes.dossier.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  const employeeId = texte(donnees, "employeeId");
  if (!UUID.test(employeeId)) return { ok: false, message: "Choisissez le collaborateur." };
  try {
    const cree = await delivrerAttestationPour(session.organizationId, session.userId, {
      employeeId,
      signataireNom: texte(donnees, "signataireNom"),
      signataireQualite: texte(donnees, "signataireQualite"),
    });
    revalidatePath("/rh/attestations");
    return { ok: true, message: `Attestation ${cree.numero} délivrée.`, ...cree };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function annulerAttestation(id: string, motif: string): Promise<{ ok: boolean; message: string }> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("personnes.dossier.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(id)) return { ok: false, message: "Attestation inconnue." };
  try {
    await annulerAttestationPour(session.organizationId, session.userId, id, motif);
    revalidatePath("/rh/attestations");
    return { ok: true, message: "Attestation annulée." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

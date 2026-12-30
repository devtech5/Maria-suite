"use server";

import { revalidatePath } from "next/cache";

import { accesOrdres } from "./acces";
import { agirSurOrdrePour, choisirDepartementsPour, creerOrdrePour, modifierOrdrePour, supprimerOrdrePour } from "./ordres";
import { ACTIONS_ORDRE, actionConnue, estUuid, lireSaisieOrdre } from "./regles";

export type Resultat = { ok: true; message: string; id?: string; version?: number } | { ok: false; message: string };

async function operer(travail: (a: Awaited<ReturnType<typeof accesOrdres>>) => Promise<{ message: string; id?: string; version?: number }>): Promise<Resultat> {
  // Les droits se vérifient dans chaque opération, sur l'acteur : le geste dépend de l'étape de l'ordre.
  const acces = await accesOrdres();
  if (!acces.consulter) return { ok: false, message: "Ordre de mission introuvable." };
  try {
    const r = await travail(acces);
    revalidatePath("/ordres-mission", "layout");
    return { ok: true, ...r };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible = message && !message.startsWith("Failed query") && message.length < 240;
    if (!lisible) console.error("Ordres de mission : opération refusée", erreur);
    return { ok: false, message: lisible ? message : "L'opération n'a pas abouti. Réessayez." };
  }
}

const exiger = (id: string) => {
  if (!estUuid(id)) throw new Error("Ordre de mission introuvable.");
};

/** Sans identifiant, ouvre un brouillon pour le département ; sinon enregistre l'ordre. */
export async function enregistrerOrdre(id: string | null, version: number, serviceId: string, saisie: unknown): Promise<Resultat> {
  return operer(async ({ session, acteur }) => {
    const s = lireSaisieOrdre(saisie);
    if (id === null) {
      if (!estUuid(serviceId)) throw new Error("Choisissez le département.");
      return { message: "Brouillon enregistré.", ...(await creerOrdrePour(session.organizationId, acteur, serviceId, s)) };
    }
    exiger(id);
    return { message: "Ordre de mission enregistré.", ...(await modifierOrdrePour(session.organizationId, acteur, id, version, s)) };
  });
}

export async function agirSurOrdre(id: string, version: number, action: string, commentaire: string | null, caisseId: string | null = null): Promise<Resultat> {
  return operer(async ({ session, acteur }) => {
    exiger(id);
    if (!actionConnue(action)) throw new Error("Opération inconnue.");
    await agirSurOrdrePour(session.organizationId, acteur, id, version, action, { commentaire, caisseId: estUuid(caisseId) ? caisseId : null });
    if (action === "regler") {
      revalidatePath("/perdiem", "layout");
      revalidatePath("/tresorerie", "layout");
    }
    return { message: `${ACTIONS_ORDRE[action]}.` };
  });
}

export async function supprimerOrdre(id: string, version: number): Promise<Resultat> {
  return operer(async ({ session, acteur }) => {
    exiger(id);
    await supprimerOrdrePour(session.organizationId, acteur, id, version);
    return { message: "Brouillon supprimé." };
  });
}

export async function choisirDepartements(donnees: FormData): Promise<Resultat> {
  return operer(async ({ session, acteur }) => {
    await choisirDepartementsPour(session.organizationId, acteur, donnees.getAll("service").filter(estUuid));
    return { message: "Départements enregistrés." };
  });
}

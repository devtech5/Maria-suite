"use server";

import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { db } from "@/db";
import { organizations } from "@/db/schema";
import { tracer } from "@/lib/audit";
import { exigerEntreprise } from "@/lib/auth/dal";
import { refusDroit } from "@/lib/droits/garde";
import { chargerReglages } from "@/lib/reglages-serveur";
import { modeValide } from "@/lib/version";

import { accesSupport } from "./acces";
import { ajouterClientPour, basculerClientPour, creerRetourPour, estReliee, repondrePour } from "./donnees";
import { demanderMiseAJourPour, echangerApresReponse, echangerPour } from "./echange";
import { STATUTS } from "./regles";

export type Resultat = { ok: boolean; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function agir<R extends Resultat>(geste: () => Promise<R>): Promise<R | Resultat> {
  try {
    const r = await geste();
    revalidatePath("/support", "layout");
    return r;
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    if (message && !message.startsWith("Failed query") && message.length < 240) return { ok: false, message };
    console.error("Support", erreur);
    return { ok: false, message: "L'opération n'a pas abouti. Réessayez." };
  }
}

export async function envoyerRetour(d: FormData): Promise<Resultat> {
  const a = await accesSupport();
  if (!a.ecrire) return { ok: false, message: "Le support n'est pas ouvert à votre compte." };
  return agir(async () => {
    const { numero } = await creerRetourPour(a.session.organizationId, a.session.userId, { nature: d.get("nature"), titre: d.get("titre"), description: d.get("description"), ecran: d.get("ecran") ?? "" });
    echangerApresReponse(a.session.organizationId, true);
    return { ok: true, message: `${numero} envoyé. La réponse arrivera ici et dans la cloche.` };
  });
}

export async function repondreRetour(id: string, statut: string, reponse: string): Promise<Resultat> {
  const a = await accesSupport();
  if (!a.traiter && !a.clients) return { ok: false, message: "Vous ne traitez pas les retours." };
  return agir(async () => {
    if (!UUID.test(id)) throw new Error("Retour introuvable.");
    const s = await repondrePour(a.session.organizationId, { userId: a.session.userId, interne: a.traiter, clients: a.clients }, id, statut, reponse);
    return { ok: true, message: `Enregistré : ${STATUTS[s].toLowerCase()}.` };
  });
}

export async function ajouterClient(nom: string): Promise<Resultat & { cle?: string }> {
  const a = await accesSupport();
  if (!a.relier) return { ok: false, message: "Réservé au propriétaire." };
  return agir(async () => {
    const { cle } = await ajouterClientPour(a.session.organizationId, a.session.userId, String(nom));
    return { ok: true, message: "Client ajouté.", cle };
  });
}

export async function basculerClient(id: string, actif: boolean): Promise<Resultat> {
  const a = await accesSupport();
  if (!a.relier) return { ok: false, message: "Réservé au propriétaire." };
  return agir(async () => {
    if (!UUID.test(id)) throw new Error("Client introuvable.");
    await basculerClientPour(a.session.organizationId, a.session.userId, id, actif === true);
    return { ok: true, message: actif ? "Liaison rétablie." : "Liaison coupée." };
  });
}

/** Comment une nouvelle version arrive aux utilisateurs de cette installation. */
export async function choisirModeMiseAJour(mode: string): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("organisation.parametres.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!modeValide(mode)) return { ok: false, message: "Choisissez un des trois modes." };
  await db
    .update(organizations)
    .set({ modeMiseAJour: mode, updatedAt: new Date(), version: sql`${organizations.version} + 1` })
    .where(eq(organizations.id, session.organizationId));
  await chargerReglages();
  await tracer({ action: "organisation.mises_a_jour", entite: "organisation", entiteId: session.organizationId, apres: { mode } });
  revalidatePath("/", "layout");
  return { ok: true, message: "Enregistré pour tout le monde." };
}

export async function demanderMiseAJour(): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("organisation.parametres.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!estReliee()) return { ok: false, message: "Cette installation n'est pas reliée à l'éditeur." };
  return agir(async () => {
    await demanderMiseAJourPour(session.organizationId, session.userId);
    const parti = await echangerPour(session.organizationId);
    revalidatePath("/entreprise/mises-a-jour");
    return { ok: true, message: parti ? "Demande envoyée. L'éditeur sauvegarde vos données puis installe la nouvelle version." : "Demande enregistrée. Elle partira dès que l'éditeur sera joignable." };
  });
}

"use server";

import { revalidatePath } from "next/cache";

import { accesBesoins } from "./acces";
import { GESTES, LIBELLE_STATUT, type Geste } from "./regles";
import { annulerLignePour, creerBesoinPour, reorienterLignePour, traiterLignePour } from "./requetes";

export type Resultat = { ok: boolean; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FERME: Resultat = { ok: false, message: "L'expression de besoins n'est pas ouverte à votre compte." };

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Besoins", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

async function agir(geste: (a: Awaited<ReturnType<typeof accesBesoins>>) => Promise<string>): Promise<Resultat> {
  const a = await accesBesoins();
  if (!a.exprimer) return FERME;
  try {
    const message = await geste(a);
    revalidatePath("/besoins", "layout");
    return { ok: true, message };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function envoyerBesoins(d: FormData): Promise<Resultat> {
  return agir(async (a) => {
    let lignes: unknown = null;
    try {
      lignes = JSON.parse(String(d.get("lignes") ?? "[]"));
    } catch {
      lignes = null;
    }
    const r = await creerBesoinPour(a.session.organizationId, a.session.userId, { objet: String(d.get("objet") ?? ""), lignes });
    return `${r.numero} envoyé à : ${r.departements.join(", ")}.`.slice(0, 400);
  });
}

export async function traiterLigne(ligneId: string, geste: Geste, reponse: string): Promise<Resultat> {
  return agir(async (a) => {
    if (!UUID.test(ligneId) || !GESTES.includes(geste)) throw new Error("Besoin introuvable.");
    return `Besoin ${LIBELLE_STATUT[await traiterLignePour(a.session.organizationId, a.acteur, ligneId, geste, String(reponse ?? ""))].toLowerCase()}.`;
  });
}

export async function reorienterLigne(ligneId: string, serviceId: string): Promise<Resultat> {
  return agir(async (a) => {
    if (!UUID.test(ligneId) || !UUID.test(serviceId)) throw new Error("Département introuvable.");
    return `Transmis à ${await reorienterLignePour(a.session.organizationId, a.acteur, ligneId, serviceId)}.`;
  });
}

export async function annulerLigne(ligneId: string): Promise<Resultat> {
  return agir(async (a) => {
    if (!UUID.test(ligneId)) throw new Error("Besoin introuvable.");
    await annulerLignePour(a.session.organizationId, a.session.userId, ligneId);
    return "Besoin annulé.";
  });
}

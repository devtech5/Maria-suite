"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut, refusDroit } from "@/lib/droits/garde";
import { aujourdhuiPour } from "@/modules/reglement/requetes";

import { basculerRecurrenceDans, creerRecurrenceDans, creerTachesDuesPour, supprimerRecurrenceDans } from "./recurrences";
import { FREQUENCES, type Frequence } from "./recurrences-regles";
import type { Acteur } from "./calcul";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

export type Resultat = { ok: boolean; message: string };

async function operer(travail: (organizationId: string, acteur: Acteur, aujourdhui: string) => Promise<string>): Promise<Resultat> {
  const refus = await refusDroit("taches.executer");
  if (refus) return { ok: false, message: refus.erreur };
  const session = await exigerEntreprise();
  try {
    const acteur = { userId: session.userId, attribue: await peut("taches.attribuer") };
    const message = await travail(session.organizationId, acteur, await aujourdhuiPour(session.organizationId));
    revalidatePath("/taches", "layout");
    return { ok: true, message };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    if (message && !message.startsWith("Failed query") && message.length < 240) return { ok: false, message };
    console.error("Tâches répétées : opération refusée", erreur);
    return { ok: false, message: "L'opération n'a pas abouti. Réessayez." };
  }
}

const jour = (iso: string) => iso.split("-").reverse().join("/");

const schema = z.object({
  titre: z.string().trim().min(3, "Indiquez ce qu'il faut faire.").max(160, "Titre trop long : 160 caractères au plus."),
  description: z.string().max(4000, "Précisions trop longues.").nullable(),
  priorite: z.enum(["basse", "normale", "haute", "urgente"]),
  frequence: z.enum(FREQUENCES as [Frequence, ...Frequence[]], "Choisissez la fréquence."),
  premiereEcheance: z.string().regex(DATE_ISO, "Indiquez la première échéance."),
  finLe: z.string().regex(DATE_ISO).nullable(),
  avanceJours: z.coerce.number().int().min(0).max(60, "Soixante jours d'avance au plus."),
  employeId: z.string().regex(UUID).nullable(),
});

export async function creerRecurrence(donnees: FormData): Promise<Resultat> {
  const texte = (cle: string) => String(donnees.get(cle) ?? "").trim() || null;
  const analyse = schema.safeParse({
    titre: texte("titre") ?? "",
    description: texte("description"),
    priorite: texte("priorite") ?? "normale",
    frequence: texte("frequence") ?? "",
    premiereEcheance: texte("premiereEcheance") ?? "",
    finLe: texte("finLe"),
    avanceJours: texte("avanceJours") ?? 0,
    employeId: texte("employeId"),
  });
  if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
  return operer(async (organizationId, acteur, aujourdhui) => {
    const { prochaine } = await db.transaction((tx) => creerRecurrenceDans(tx, organizationId, analyse.data, acteur, aujourdhui));
    // Une échéance proche n'attend pas le prochain passage du serveur.
    const creees = await creerTachesDuesPour(organizationId);
    return creees > 0 ? "Tâche répétée enregistrée ; la première est déjà dans la liste." : `Tâche répétée enregistrée. Première échéance le ${jour(prochaine)}.`;
  });
}

export async function basculerRecurrence(id: string, actif: boolean): Promise<Resultat> {
  if (!UUID.test(id)) return { ok: false, message: "Tâche répétée introuvable." };
  return operer(async (organizationId, acteur, aujourdhui) => {
    const r = await db.transaction((tx) => basculerRecurrenceDans(tx, organizationId, id, actif === true, acteur, aujourdhui));
    return actif ? `« ${r.titre} » reprend. Prochaine échéance le ${jour(r.prochaine)}.` : `« ${r.titre} » est suspendue.`;
  });
}

export async function supprimerRecurrence(id: string): Promise<Resultat> {
  if (!UUID.test(id)) return { ok: false, message: "Tâche répétée introuvable." };
  return operer(async (organizationId, acteur) => {
    const r = await db.transaction((tx) => supprimerRecurrenceDans(tx, organizationId, id, acteur));
    return `« ${r.titre} » ne se répétera plus. Les tâches déjà créées restent.`;
  });
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { deciderAccesModule } from "@/lib/droits/acces-pdg";
import { jourLocal } from "@/modules/presences/calcul";

import { sessionAudit } from "./acces";
import { REPONSES, STATUTS_CORRECTION, TEXTE_MAX, estCle, type Reponse, type StatutCorrection } from "./regles";
import { arreterAuditPour, creerCorrectionPour, declarerPointPour, justifierPour, repondreCorrectionPour, replanifierCorrectionPour, retirerJustificationPour } from "./requetes";

export type Resultat = { ok: boolean; message: string; id?: string };
type Acces = Awaited<ReturnType<typeof sessionAudit>>;

const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const long = z.string().max(TEXTE_MAX, `${TEXTE_MAX} caractères au plus.`);
const identifiant = z.uuid("Élément introuvable.");
const responsable = z.uuid("Choisissez la personne qui s'en charge.");
const jourSaisi = z.iso.date("Indiquez la date limite.");
const cle = z.string().min(1).max(400);

function lire<S extends z.ZodType>(schema: S, valeurs: unknown): z.infer<S> {
  const r = schema.safeParse(valeurs);
  if (!r.success) throw new Error(r.error.issues[0].message);
  return r.data;
}

async function agir(geste: (a: Acces, org: string, moi: string) => Promise<string | { message: string; id: string }>, { auditer = true } = {}): Promise<Resultat> {
  const a = await sessionAudit();
  if (auditer && !a.acteur.auditer) return { ok: false, message: "L'audit interne ne vous est pas ouvert." };
  try {
    const r = await geste(a, a.session.organizationId, a.session.userId);
    revalidatePath("/audit", "layout");
    return typeof r === "string" ? { ok: true, message: r } : { ok: true, ...r };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    if (message && !message.startsWith("Failed query") && message.length < 240) return { ok: false, message };
    console.error("Audit interne", erreur);
    return { ok: false, message: "L'opération n'a pas abouti. Réessayez." };
  }
}

export async function declarerPoint(point: string, reponse: Reponse, precision: string): Promise<Resultat> {
  return agir(async (_, org, moi) => {
    if (!estCle(REPONSES, reponse)) throw new Error("Réponse inconnue.");
    await declarerPointPour(org, moi, lire(cle, point), reponse, lire(long.nullable(), texte(precision)), jourLocal(new Date()));
    return `Réponse enregistrée : ${REPONSES[reponse].toLowerCase()}.`;
  });
}

export async function justifier(controle: string, cible: string, motif: string): Promise<Resultat> {
  return agir(async (_, org, moi) => `${await justifierPour(org, moi, lire(cle, controle), lire(cle, cible), lire(long, String(motif ?? "").trim()), jourLocal(new Date()))} : justifié.`);
}

export async function retirerJustification(controle: string, cible: string): Promise<Resultat> {
  return agir(async (_, org, moi) => {
    await retirerJustificationPour(org, moi, lire(cle, controle), lire(cle, cible));
    return "Justification retirée : l'élément est de nouveau à corriger.";
  });
}

export async function creerCorrection(d: FormData): Promise<Resultat> {
  return agir(async (_, org, moi) => {
    const s = lire(z.object({ sujet: cle.nullable(), texte: long.min(3, "Décrivez la correction attendue."), responsableUserId: responsable, echeance: jourSaisi }), {
      sujet: texte(d.get("sujet")),
      texte: texte(d.get("texte")) ?? "",
      responsableUserId: d.get("responsableUserId"),
      echeance: d.get("echeance"),
    });
    return `Correction ${await creerCorrectionPour(org, moi, s)} confiée.`;
  });
}

export async function replanifierCorrection(id: string, d: FormData): Promise<Resultat> {
  return agir(async (_, org, moi) => {
    const s = lire(z.object({ responsableUserId: responsable, echeance: jourSaisi }), { responsableUserId: d.get("responsableUserId"), echeance: d.get("echeance") });
    return `Correction ${await replanifierCorrectionPour(org, moi, lire(identifiant, id), s, jourLocal(new Date()))} modifiée.`;
  });
}

/** Ouvert au responsable de la correction, même sans droit sur l'audit. */
export async function repondreCorrection(id: string, vers: StatutCorrection, reponse: string): Promise<Resultat> {
  return agir(
    async (a, org) => {
      if (!estCle(STATUTS_CORRECTION, vers)) throw new Error("Geste inconnu.");
      const numero = await repondreCorrectionPour(org, a.acteur, lire(identifiant, id), vers, lire(long.nullable(), texte(reponse)));
      return `${numero} : ${STATUTS_CORRECTION[vers].toLowerCase()}.`;
    },
    { auditer: false },
  );
}

export async function arreterAudit(d: FormData): Promise<Resultat> {
  return agir(async (a, org, moi) => {
    const { id, numero } = await arreterAuditPour(org, { userId: moi, nom: a.session.nom }, lire(long.nullable(), texte(d.get("conclusion"))));
    return { message: `Audit ${numero} arrêté.`, id };
  });
}

/** La PDG ouvre ou ferme l'audit à un compte. */
export async function deciderAccesAudit(userId: string, ouvert: boolean): Promise<Resultat> {
  return agir(async (a, org, moi) => {
    if (!a.regler) throw new Error("Seule la PDG ouvre ou ferme l'accès à l'audit.");
    const nom = await deciderAccesModule(org, moi, "audit", lire(identifiant, userId), ouvert === true);
    return ouvert ? `${nom} tient maintenant l'audit.` : `${nom} ne voit plus l'audit.`;
  });
}

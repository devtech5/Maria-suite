"use server";

import { revalidatePath } from "next/cache";

import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";

import { annulerNotePour, demanderPublication, enregistrerNotePour, publierNotePour, supprimerNotePour } from "./notes";
import { prepareNotes, publieNotes } from "./notes-regles";

type Resultat = { ok: boolean; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function executer(decide: boolean, geste: (org: string, userId: string, publie: boolean) => Promise<string>): Promise<Resultat> {
  const s = await exigerEntreprise();
  const droits = await droitsActifs();
  if (decide ? !publieNotes(droits) : !prepareNotes(droits)) return { ok: false, message: decide ? "Seule la direction décide d'un jour férié." : "Vous ne pouvez pas préparer de note de service." };
  try {
    const message = await geste(s.organizationId, s.userId, publieNotes(droits));
    // Le calendrier des fériés se lit dans tout l'ERP : registre, planning, paie, tableaux de bord.
    revalidatePath("/", "layout");
    return { ok: true, message };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    if (message && !message.startsWith("Failed query") && message.length < 240) return { ok: false, message };
    console.error("Notes de service", erreur);
    return { ok: false, message: "L'opération n'a pas abouti. Réessayez." };
  }
}

const saisie = (d: FormData) => {
  const lire = (cle: string) => String(d.get(cle) ?? "").replaceAll("\r\n", "\n").trim();
  return { du: lire("du"), au: lire("au") || lire("du"), libelle: lire("libelle"), objet: lire("objet"), corps: lire("corps") };
};

export async function enregistrerNote(id: string | null, d: FormData): Promise<Resultat> {
  if (id !== null && !UUID.test(id)) return { ok: false, message: "Note de service introuvable." };
  return executer(false, async (org, userId, publie) => {
    const s = saisie(d);
    await enregistrerNotePour(org, userId, s, id ?? undefined);
    if (publie) return "Note enregistrée. Relisez-la, puis publiez-la.";
    if (id === null) await demanderPublication(org, userId, s);
    return "Note enregistrée. La direction la relit et la publie.";
  });
}

export async function publierNote(id: string): Promise<Resultat> {
  if (!UUID.test(id)) return { ok: false, message: "Note de service introuvable." };
  return executer(true, async (org, userId) => {
    const { numero, conges } = await publierNotePour(org, userId, id);
    return `Note ${numero} publiée : le jour est férié et tout le monde est prévenu.${conges > 0 ? ` ${conges} congé(s) payé(s) déjà accordé(s) couvrent cette période et gardent leur décompte : modifiez-les pour les recompter.` : ""}`;
  });
}

export async function annulerNote(id: string, motif: string): Promise<Resultat> {
  if (!UUID.test(id)) return { ok: false, message: "Note de service introuvable." };
  return executer(true, async (org, userId) => `Note ${(await annulerNotePour(org, userId, id, String(motif))).numero} annulée. Tout le monde est prévenu.`);
}

export async function supprimerNote(id: string): Promise<Resultat> {
  if (!UUID.test(id)) return { ok: false, message: "Note de service introuvable." };
  return executer(false, async (org, userId) => {
    await supprimerNotePour(org, userId, id);
    return "Note supprimée.";
  });
}

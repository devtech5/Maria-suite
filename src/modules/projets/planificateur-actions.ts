"use server";

import { revalidatePath } from "next/cache";

import { lireFrancs } from "./dqe-regles";
import {
  avancerLignePour,
  aujourdhuiDe,
  deplacerLignePour,
  enregistrerLignePour,
  figerReferencePour,
  genererDepuisDqePour,
  importerPlanningPour,
  reglerPlanningPour,
  supprimerLignePour,
  type SensDeplacement,
} from "./planificateur";
import { accesPlanificateur } from "./planificateur-acces";
import { decoderFichierProject, lireMspdi } from "./planificateur-mspdi";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FICHIER_MAX = 20 * 1024 * 1024;

export type Resultat = { ok: boolean; message: string };

async function operer(projetId: string, geste: "planifier" | "avancer", travail: (organizationId: string, userId: string) => Promise<string>): Promise<Resultat> {
  const acces = await accesPlanificateur(projetId);
  if (!acces || !acces.voir) return { ok: false, message: "Projet introuvable." };
  if (!acces[geste]) return { ok: false, message: geste === "planifier" ? "Seuls le chef de projet et l'encadrement modifient le planning." : "Seule l'équipe du projet relève l'avancement." };
  try {
    const message = await travail(acces.session.organizationId, acces.session.userId);
    revalidatePath(`/projets/${projetId}`, "layout");
    return { ok: true, message };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible = message && !message.startsWith("Failed query") && message.length < 400;
    if (!lisible) console.error("Planning : opération refusée", erreur);
    return { ok: false, message: lisible ? message : "L'opération n'a pas abouti. Réessayez." };
  }
}

const texte = (d: FormData, champ: string) => {
  const v = d.get(champ);
  return typeof v === "string" ? v.trim() : "";
};
const entier = (v: string) => (/^-?\d{1,6}$/.test(v) ? Number(v) : NaN);
const exigerId = (id: string) => {
  if (!UUID.test(id)) throw new Error("Cette ligne n'existe plus.");
};

export async function enregistrerLigne(projetId: string, id: string | null, d: FormData): Promise<Resultat> {
  return operer(projetId, "planifier", async (org, user) => {
    if (id !== null) exigerId(id);
    const parentId = texte(d, "parentId") || null;
    if (parentId) exigerId(parentId);
    const montant = texte(d, "cout");
    const cout = montant === "" ? null : lireFrancs(montant);
    if (montant !== "" && cout === null) throw new Error("Montant prévu : un montant en francs entiers.");
    const jalon = texte(d, "nature") === "jalon";
    const types = d.getAll("lienType").map(String);
    const decalages = d.getAll("lienDecalage").map(String);
    const predecesseurs = d.getAll("lienId").map((v, i) => ({ id: String(v), type: types[i] ?? "fd", decalage: entier(decalages[i]?.trim() || "0") }));
    const charges = d.getAll("quiCharge").map(String);
    const noms = d.getAll("quiNom").map(String);
    const affectations = d.getAll("quiMembre").map((v, i) => {
      const membre = String(v);
      return { membreId: UUID.test(membre) ? membre : null, nom: noms[i] ?? "", charge: entier(charges[i]?.trim() || "100") };
    });
    await enregistrerLignePour(org, user, projetId, id, {
      titre: texte(d, "titre"),
      jalon,
      duree: jalon ? 1 : entier(texte(d, "duree") || "1"),
      pasAvant: texte(d, "pasAvant") || null,
      cout,
      notes: texte(d, "notes"),
      parentId,
      predecesseurs: predecesseurs.filter((p) => p.id !== ""),
      affectations,
    });
    return id ? "Ligne enregistrée, dates recalculées." : "Ligne ajoutée au planning.";
  });
}

export async function avancerLigne(projetId: string, id: string, d: FormData): Promise<Resultat> {
  return operer(projetId, "avancer", async (org, user) => {
    exigerId(id);
    await avancerLignePour(org, user, projetId, id, {
      avancement: entier(texte(d, "avancement")),
      debutReel: texte(d, "debutReel") || null,
      finReelle: texte(d, "finReelle") || null,
    });
    return "Avancement relevé.";
  });
}

export async function deplacerLigne(projetId: string, id: string, sens: SensDeplacement): Promise<Resultat> {
  return operer(projetId, "planifier", async (org, user) => {
    exigerId(id);
    if (!["haut", "bas", "droite", "gauche"].includes(sens)) throw new Error("Déplacement inconnu.");
    await deplacerLignePour(org, user, projetId, id, sens);
    return "Ligne déplacée.";
  });
}

export async function supprimerLigne(projetId: string, id: string): Promise<Resultat> {
  return operer(projetId, "planifier", async (org, user) => {
    exigerId(id);
    const { retirees } = await supprimerLignePour(org, user, projetId, id);
    return retirees > 1 ? `${retirees} lignes retirées du planning.` : "Ligne retirée du planning.";
  });
}

export async function reglerPlanning(projetId: string, d: FormData): Promise<Resultat> {
  return operer(projetId, "planifier", async (org, user) => {
    await reglerPlanningPour(org, user, projetId, texte(d, "debut"), d.getAll("jour").map(Number));
    return "Calendrier enregistré, dates recalculées.";
  });
}

export async function figerReference(projetId: string): Promise<Resultat> {
  return operer(projetId, "planifier", async (org, user) => {
    const { lignes } = await figerReferencePour(org, user, projetId);
    return `Référence figée sur ${lignes} ligne${lignes > 1 ? "s" : ""}.`;
  });
}

export async function genererDepuisDqe(projetId: string, d: FormData): Promise<Resultat> {
  return operer(projetId, "planifier", async (org, user) => {
    const { taches } = await genererDepuisDqePour(org, user, projetId, d.get("remplacer") === "on");
    return `${taches} tâche${taches > 1 ? "s" : ""} reprise${taches > 1 ? "s" : ""} du DQE : ajustez les durées.`;
  });
}

export async function importerPlanning(projetId: string, d: FormData): Promise<Resultat> {
  return operer(projetId, "planifier", async (org, user) => {
    const fichier = d.get("fichier");
    if (!(fichier instanceof File) || fichier.size === 0) throw new Error("Choisissez un fichier XML enregistré depuis MS Project.");
    if (fichier.size > FICHIER_MAX) throw new Error("Ce fichier dépasse 20 Mo.");
    const importe = lireMspdi(decoderFichierProject(new Uint8Array(await fichier.arrayBuffer())), await aujourdhuiDe(org));
    const { lignes } = await importerPlanningPour(org, user, projetId, importe, d.get("remplacer") === "on");
    return [`${lignes} ligne${lignes > 1 ? "s" : ""} importée${lignes > 1 ? "s" : ""} de MS Project.`, ...importe.remarques].join(" ");
  });
}

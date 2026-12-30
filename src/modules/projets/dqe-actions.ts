"use server";

import { revalidatePath } from "next/cache";

import { exigerEntreprise } from "@/lib/auth/dal";
import type { Droit } from "@/lib/droits/catalogue";
import { refusDroit } from "@/lib/droits/garde";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";

import {
  ajouterPostePour,
  basculerOuvragePour,
  collerPostesPour,
  enregistrerOuvragePour,
  modifierPostePour,
  preparerDevisDepuisDqePour,
  supprimerPostePour,
} from "./dqe";
import { rattacherDepensePour } from "./budget";
import { chargerBibliothequeDepartPour, genererDqePour } from "./generateur";
import { lireCoefficientBp, lirePrix, lireQuantite } from "./dqe-regles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Resultat = { ok: true; message: string; id?: string } | { ok: false; message: string };

async function operer(
  droits: Droit[],
  chemin: string | null,
  travail: (ctx: { organizationId: string; userId: string }) => Promise<{ message: string; id?: string; chemin?: string }>,
): Promise<Resultat> {
  const session = await exigerEntreprise();
  for (const droit of droits) {
    const refus = await refusDroit(droit);
    if (refus) return { ok: false, message: refus.erreur };
  }
  try {
    const r = await travail({ organizationId: session.organizationId, userId: session.userId });
    const aRafraichir = r.chemin ?? chemin;
    if (aRafraichir) revalidatePath(aRafraichir, "layout");
    return { ok: true, message: r.message, id: r.id };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible = message && !message.startsWith("Failed query") && message.length < 400;
    if (!lisible) console.error("DQE : opération refusée", erreur);
    return { ok: false, message: lisible ? message : "L'opération n'a pas abouti. Réessayez." };
  }
}

const texte = (donnees: FormData, champ: string) => {
  const v = donnees.get(champ);
  return typeof v === "string" ? v.trim() : "";
};

function francs(donnees: FormData, champ: string, libelle: string, vide = 0): number {
  const t = texte(donnees, champ);
  if (t === "") return vide;
  const v = lirePrix(t);
  if (v === null) throw new Error(`${libelle} : un montant en chiffres.`);
  return v;
}

function quantite(donnees: FormData): number {
  const v = lireQuantite(texte(donnees, "quantite"));
  if (v === null) throw new Error("Quantité : un nombre, trois décimales au plus (ex. 12,5).");
  return v;
}

// ------------------------------------------------------------------ ouvrages

export async function enregistrerOuvrage(id: string | null, donnees: FormData): Promise<Resultat> {
  return operer(["projet.ouvrages.gerer"], "/projets/ouvrages", async ({ organizationId, userId }) => {
    if (id !== null && !UUID.test(id)) throw new Error("Ouvrage introuvable.");
    const coefficient = lireCoefficientBp(texte(donnees, "coefficient") || "1,30");
    if (coefficient === null) throw new Error("Coefficient de vente : un nombre comme 1,30.");
    const r = await enregistrerOuvragePour(organizationId, userId, id, {
      code: texte(donnees, "code"),
      lot: texte(donnees, "lot"),
      designation: texte(donnees, "designation"),
      unite: texte(donnees, "unite"),
      materiaux: francs(donnees, "materiaux", "Matériaux"),
      mainOeuvre: francs(donnees, "mainOeuvre", "Main-d'œuvre"),
      materiel: francs(donnees, "materiel", "Matériel"),
      coefficientBp: coefficient,
      prixUnitaire: francs(donnees, "prixUnitaire", "Prix unitaire"),
      description: texte(donnees, "description"),
    });
    return { message: id ? "Ouvrage corrigé." : "Ouvrage ajouté à la bibliothèque.", id: r.id };
  });
}

export async function basculerOuvrage(id: string, actif: boolean): Promise<Resultat> {
  return operer(["projet.ouvrages.gerer"], "/projets/ouvrages", async ({ organizationId, userId }) => {
    if (!UUID.test(id)) throw new Error("Ouvrage introuvable.");
    await basculerOuvragePour(organizationId, userId, id, actif);
    return { message: actif ? "Ouvrage réactivé." : "Ouvrage désactivé : il ne se propose plus aux DQE." };
  });
}

// ----------------------------------------------------------------------- DQE

const cheminDqe = (projetId: string) => `/projets/${projetId}`;

export async function ajouterPosteOuvrage(projetId: string, donnees: FormData): Promise<Resultat> {
  return operer(["projet.dqe.gerer"], cheminDqe(projetId), async ({ organizationId, userId }) => {
    if (!UUID.test(projetId)) throw new Error("Projet introuvable.");
    const ouvrageId = texte(donnees, "ouvrageId");
    if (!UUID.test(ouvrageId)) throw new Error("Choisissez un ouvrage de la bibliothèque.");
    await ajouterPostePour(organizationId, userId, projetId, { source: "ouvrage", ouvrageId, quantiteMilliemes: quantite(donnees) });
    return { message: "Poste ajouté au DQE." };
  });
}

export async function ajouterPosteLibre(projetId: string, donnees: FormData): Promise<Resultat> {
  return operer(["projet.dqe.gerer"], cheminDqe(projetId), async ({ organizationId, userId }) => {
    if (!UUID.test(projetId)) throw new Error("Projet introuvable.");
    await ajouterPostePour(organizationId, userId, projetId, {
      source: "libre",
      lot: texte(donnees, "lot"),
      designation: texte(donnees, "designation"),
      unite: texte(donnees, "unite"),
      quantiteMilliemes: quantite(donnees),
      prixUnitaire: francs(donnees, "prixUnitaire", "Prix unitaire"),
    });
    return { message: "Poste ajouté au DQE." };
  });
}

export async function modifierPoste(posteId: string, donnees: FormData): Promise<Resultat> {
  return operer(["projet.dqe.gerer"], null, async ({ organizationId, userId }) => {
    if (!UUID.test(posteId)) throw new Error("Poste introuvable.");
    const { projetId } = await modifierPostePour(organizationId, userId, posteId, {
      lot: texte(donnees, "lot"),
      designation: texte(donnees, "designation"),
      unite: texte(donnees, "unite"),
      quantiteMilliemes: quantite(donnees),
      prixUnitaire: francs(donnees, "prixUnitaire", "Prix unitaire"),
      debourseUnitaire: francs(donnees, "debourseUnitaire", "Déboursé sec unitaire"),
    });
    return { message: "Poste corrigé.", chemin: cheminDqe(projetId) };
  });
}

export async function supprimerPoste(posteId: string): Promise<Resultat> {
  return operer(["projet.dqe.gerer"], null, async ({ organizationId, userId }) => {
    if (!UUID.test(posteId)) throw new Error("Poste introuvable.");
    const { projetId } = await supprimerPostePour(organizationId, userId, posteId);
    return { message: "Poste retiré du DQE.", chemin: cheminDqe(projetId) };
  });
}

export async function collerPostes(projetId: string, donnees: FormData): Promise<Resultat> {
  return operer(["projet.dqe.gerer"], cheminDqe(projetId), async ({ organizationId, userId }) => {
    if (!UUID.test(projetId)) throw new Error("Projet introuvable.");
    const { ajoutes } = await collerPostesPour(organizationId, userId, projetId, texte(donnees, "lot"), texte(donnees, "texte"));
    return { message: `${ajoutes} poste${ajoutes > 1 ? "s" : ""} ajouté${ajoutes > 1 ? "s" : ""} au DQE.` };
  });
}

export async function preparerDevisDepuisDqe(projetId: string): Promise<Resultat> {
  return operer(["projet.dqe.gerer", "commercial.piece.gerer"], cheminDqe(projetId), async ({ organizationId, userId }) => {
    if (!UUID.test(projetId)) throw new Error("Projet introuvable.");
    const devis = await preparerDevisDepuisDqePour(organizationId, userId, projetId);
    return { message: "Devis brouillon préparé dans la facturation.", id: devis.id };
  });
}

export async function rattacherDepense(depenseId: string, posteId: string): Promise<Resultat> {
  return operer(["projet.dqe.gerer"], null, async ({ organizationId, userId }) => {
    if (!UUID.test(depenseId)) throw new Error("Dépense introuvable.");
    if (posteId !== "" && !UUID.test(posteId)) throw new Error("Poste introuvable.");
    const { projetId } = await rattacherDepensePour(organizationId, userId, depenseId, posteId || null);
    return { message: posteId ? "Dépense rattachée au poste." : "Dépense détachée du DQE.", chemin: cheminDqe(projetId) };
  });
}

export async function genererDqe(donnees: FormData): Promise<Resultat> {
  const projetId = texte(donnees, "projetId");
  return operer(["projet.dqe.gerer"], UUID.test(projetId) ? cheminDqe(projetId) : null, async ({ organizationId, userId }) => {
    if (!UUID.test(projetId)) throw new Error("Choisissez le projet qui reçoit le DQE.");
    const { postes, generation } = await genererDqePour(
      organizationId,
      userId,
      projetId,
      {
        type: texte(donnees, "type"),
        finition: texte(donnees, "finition"),
        emprise: Number(texte(donnees, "emprise").replace(/[\s  ]/g, "")),
        niveaux: Number(texte(donnees, "niveaux")),
      },
      donnees.get("completer") === "on",
    );
    return { message: `${postes} postes versés au DQE (${fmt(generation.totalHt)} ${symboleCourt()} HT).`, id: projetId };
  });
}

export async function chargerBibliothequeDepart(): Promise<Resultat> {
  return operer(["projet.ouvrages.gerer"], "/projets", async ({ organizationId, userId }) => {
    const { ajoutes } = await chargerBibliothequeDepartPour(organizationId, userId);
    return { message: ajoutes === 0 ? "La bibliothèque a déjà tous les ouvrages de départ." : `${ajoutes} ouvrages de départ ajoutés : vérifiez et ajustez leurs prix.` };
  });
}

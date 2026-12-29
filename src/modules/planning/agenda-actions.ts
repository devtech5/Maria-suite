"use server";

import { revalidatePath } from "next/cache";

import { heureLocale, instantLocal, jourLocal } from "@/modules/presences/calcul";

import { accesPlanning } from "./acces";
import { titreJour } from "./affichage";
import {
  annulerEvenementPour,
  appliquerProgrammePour,
  arreterSemaineTypePour,
  attribuerSemaineTypePour,
  choisirTitulairePour,
  enregistrerEvenementPour,
  enregistrerProgrammePour,
  replacerEvenementPour,
  supprimerProgrammePour,
} from "./agenda";
import { genreConnu, lireProgramme, modeConnu } from "./agenda-regles";
import { agirSurPlanningPour, creerPlanningPour, enregistrerPlanningPour, supprimerPlanningPour } from "./departement";
import { gesteConnu, jourReel } from "./departement-regles";
import { fuseauEntreprise } from "./requetes";
import { heureEnMinutes } from "./calcul";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Resultat = { ok: true; message: string; id?: string; version?: number } | { ok: false; message: string };
type Reussite = { message: string; id?: string; version?: number };

/** Les droits se vérifient dans chaque opération, sur l'acteur. */
async function operer(travail: (a: Awaited<ReturnType<typeof accesPlanning>>) => Promise<Reussite>): Promise<Resultat> {
  try {
    const acces = await accesPlanning();
    if (!acces.droits.has("planning.utiliser")) return { ok: false, message: "Votre rôle n'ouvre pas le planning." };
    const r = await travail(acces);
    revalidatePath("/planning", "layout");
    return { ok: true, ...r };
  } catch (erreur) {
    // Une redirection de session (compte déconnecté) passe par une exception : elle doit remonter.
    if (erreur instanceof Error && "digest" in erreur) throw erreur;
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible = message && !message.startsWith("Failed query") && message.length < 300;
    if (!lisible) console.error("Planning : opération refusée", erreur);
    return { ok: false, message: lisible ? message : "L'opération n'a pas abouti. Réessayez." };
  }
}

const texte = (d: FormData, champ: string, max: number): string => {
  const v = d.get(champ);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
};
const uuid = (v: unknown, quoi: string): string => {
  if (typeof v !== "string" || !UUID.test(v)) throw new Error(`${quoi} introuvable.`);
  return v;
};
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Rendez-vous ordinaire ou imprévu : `urgent` vient du bouton qui a ouvert le formulaire. */
export async function enregistrerEvenement(d: FormData): Promise<Resultat> {
  return operer(async ({ session, agenda }) => {
    const fuseau = await fuseauEntreprise(session.organizationId);
    const instant = (jour: string, heure: string) => {
      if (!jourReel(jour) || heure === "24:00" || heureEnMinutes(heure) === null) throw new Error("Indiquez le jour et les heures.");
      return instantLocal(jour, heure, fuseau);
    };
    const jour = texte(d, "jour", 10);
    const [genre, mode] = [texte(d, "genre", 20), texte(d, "mode", 20)];
    if (!genreConnu(genre) || !modeConnu(mode)) throw new Error("Type de rendez-vous inconnu.");
    const urgent = d.get("urgent") === "1";
    const id = texte(d, "id", 36) || undefined;
    const r = await enregistrerEvenementPour(session.organizationId, agenda, {
      id: id && uuid(id, "Rendez-vous"),
      version: Number(d.get("version")),
      titre: texte(d, "titre", 160),
      genre,
      mode,
      debut: instant(jour, texte(d, "debut", 5)),
      fin: instant(texte(d, "jourFin", 10) || jour, texte(d, "fin", 5)),
      lieu: texte(d, "lieu", 160) || null,
      lien: mode === "sur_place" ? null : texte(d, "lien", 500) || null,
      participants: d.getAll("participants").map((p) => uuid(p, "Participant")),
      invites: texte(d, "invites", 500) || null,
      projetId: texte(d, "projetId", 36) ? uuid(texte(d, "projetId", 36), "Projet") : null,
      note: texte(d, "note", 1000) || null,
      confidentiel: d.get("confidentiel") === "on",
      urgent,
      decaler: d.get("effet") === "decaler",
    });
    const effets = [
      r.aReplacer > 0 ? `${r.aReplacer} rendez-vous à replacer` : null,
      r.decales > 0 ? `${r.decales} rendez-vous ${r.decales > 1 ? "décalés" : "décalé"}` : null,
      r.ecourtes > 0 ? "le rendez-vous en cours s'arrête" : null,
    ].filter(Boolean);
    return { id: r.id, message: urgent ? `Imprévu placé en priorité${effets.length ? ` : ${effets.join(", ")}` : ""}.` : id ? "Rendez-vous modifié." : "Rendez-vous ajouté." };
  });
}

export async function replacerEvenement(id: string, version: number): Promise<Resultat> {
  return operer(async ({ session, agenda }) => {
    const place = await replacerEvenementPour(session.organizationId, agenda, uuid(id, "Rendez-vous"), version);
    const fuseau = await fuseauEntreprise(session.organizationId);
    return { message: `Replacé ${titreJour(jourLocal(place.debut, fuseau))} à ${heureLocale(place.debut, fuseau)}.` };
  });
}

export async function annulerEvenement(id: string, version: number): Promise<Resultat> {
  return operer(async ({ session, agenda }) => {
    await annulerEvenementPour(session.organizationId, agenda, uuid(id, "Rendez-vous"), version);
    return { message: "Rendez-vous annulé." };
  });
}

export async function choisirTitulaire(userId: string): Promise<Resultat> {
  return operer(async ({ session, agenda }) => {
    await choisirTitulairePour(session.organizationId, agenda, uuid(userId, "Membre"));
    return { message: "Titulaire de l'agenda enregistré." };
  });
}

export async function enregistrerProgramme(s: { id: string | null; version: number; nom: string; portee: string; lignes: unknown }): Promise<Resultat> {
  return operer(async ({ session, agenda }) => {
    if (s.portee !== "direction" && s.portee !== "equipe") throw new Error("Programme inconnu.");
    const id = await enregistrerProgrammePour(session.organizationId, agenda, {
      id: s.id ? uuid(s.id, "Programme") : undefined,
      version: s.version,
      nom: String(s.nom ?? ""),
      portee: s.portee,
      lignes: lireProgramme(s.lignes),
    });
    return { id, message: "Programme enregistré." };
  });
}

export async function supprimerProgramme(id: string): Promise<Resultat> {
  return operer(async ({ session, agenda }) => {
    await supprimerProgrammePour(session.organizationId, agenda, uuid(id, "Programme"));
    return { message: "Programme supprimé." };
  });
}

export async function appliquerProgramme(id: string, lundi: string, semaines: number): Promise<Resultat> {
  return operer(async ({ session, agenda }) => {
    const r = await appliquerProgrammePour(session.organizationId, agenda, uuid(id, "Programme"), lundi, semaines);
    const suite = [r.deja > 0 ? `${r.deja} déjà posé${r.deja > 1 ? "s" : ""}` : null, r.conflits.length > 0 ? `${pluriel(r.conflits.length, "place")} déjà prise${r.conflits.length > 1 ? "s" : ""}` : null].filter(Boolean);
    const detail = r.conflits.slice(0, 2).join(" ; ");
    return { message: `${r.poses} rendez-vous posé${r.poses > 1 ? "s" : ""}${suite.length ? `, ${suite.join(", ")}` : ""}.${detail ? ` ${detail}${r.conflits.length > 2 ? "…" : "."}` : ""}` };
  });
}

export async function attribuerSemaineType(d: FormData): Promise<Resultat> {
  return operer(async ({ session, agenda }) => {
    await attribuerSemaineTypePour(session.organizationId, agenda, {
      userId: uuid(texte(d, "userId", 36) || session.userId, "Membre"),
      programmeId: uuid(texte(d, "programmeId", 36), "Semaine type"),
      debut: texte(d, "debut", 10),
      fin: texte(d, "fin", 10) || null,
    });
    return { message: "Semaine type inscrite au planning." };
  });
}

export async function arreterSemaineType(id: string): Promise<Resultat> {
  return operer(async ({ session, agenda }) => {
    await arreterSemaineTypePour(session.organizationId, agenda, uuid(id, "Semaine type"));
    return { message: "Semaine type retirée du planning." };
  });
}

// --------------------------------------------------------- départements

export async function creerPlanning(d: FormData): Promise<Resultat> {
  return operer(async ({ session, departemental }) => ({
    message: "Planning ouvert.",
    id: await creerPlanningPour(session.organizationId, departemental, {
      serviceId: uuid(texte(d, "serviceId", 36), "Département"),
      titre: texte(d, "titre", 160),
      debut: texte(d, "debut", 10),
      fin: texte(d, "fin", 10),
      projetIds: d.getAll("projetIds").map((p) => uuid(p, "Projet")),
    }),
  }));
}

export async function enregistrerPlanning(id: string, version: number, s: { titre: string; debut: string; fin: string; projetIds: string[]; lignes: unknown }): Promise<Resultat> {
  return operer(async ({ session, departemental }) => ({
    message: "Planning enregistré.",
    version: await enregistrerPlanningPour(session.organizationId, departemental, uuid(id, "Planning"), version, {
      titre: String(s.titre ?? ""),
      debut: String(s.debut ?? ""),
      fin: String(s.fin ?? ""),
      projetIds: (Array.isArray(s.projetIds) ? s.projetIds : []).map((p) => uuid(p, "Projet")),
      lignes: s.lignes,
    }),
  }));
}

export async function agirSurPlanning(id: string, version: number, geste: string, commentaire: string | null): Promise<Resultat> {
  return operer(async ({ session, departemental }) => {
    if (!gesteConnu(geste)) throw new Error("Opération inconnue.");
    await agirSurPlanningPour(session.organizationId, departemental, uuid(id, "Planning"), version, geste, commentaire);
    return { message: { proposer: "Planning proposé à la direction.", valider: "Planning validé : il s'inscrit au planning commun.", renvoyer: "Planning renvoyé au département." }[geste] };
  });
}

export async function supprimerPlanning(id: string, version: number): Promise<Resultat> {
  return operer(async ({ session, departemental }) => {
    await supprimerPlanningPour(session.organizationId, departemental, uuid(id, "Planning"), version);
    return { message: "Brouillon supprimé." };
  });
}

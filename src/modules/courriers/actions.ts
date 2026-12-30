"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { identiteEntreprise } from "@/lib/identite";
import { newId } from "@/lib/ids";
import { signerLien, urlAbsolue } from "@/lib/liens-publics";
import { cheminDe, deposer, supprimer } from "@/lib/stockage";
import { refusTailleFichier } from "@/lib/taille-fichiers";
import { resoudreTeleversements } from "@/lib/televersements";
import { boiteConnectee, envoyerCourriel } from "@/modules/boite-mail/actions";
import { normaliserDestinataire } from "@/modules/communication/calcul";
import { envoyerMessage } from "@/modules/communication/envoi";
import { creerCourrierDans } from "@/modules/documents/courriers";
import {
  LONGUEUR_MAX_CORPS,
  LONGUEUR_MAX_OBJET,
  paragraphesDe,
  POLICE_PAR_DEFAUT,
  POLICES_COURRIER,
  TAILLE_MAX,
  TAILLE_MIN,
  TAILLE_PAR_DEFAUT,
  type PoliceCourrier,
} from "@/modules/documents/courriers-calcul";

import { accesCourriers, courrierLisible } from "./acces";
import { accuserPour, consignerEnvoi, examinerPour, ficheDe, imputerPour, modifierPour, PAS_VALIDE, reorienterPour, reprendreCourrierPour, reprendrePour, retirerPour, soumettrePour, traiterPour, urlOriginal, voitFiche } from "./donnees";
import { gestesCourrier, typeImporte, type CanalEnvoi } from "./regles";
import { parametre } from "@/lib/parametres";

export type Resultat = { ok: boolean; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FERME: Resultat = { ok: false, message: "Les courriers ne sont pas ouverts à votre compte." };
const INTROUVABLE = "Ce courrier n'existe plus.";
/** Durée du lien envoyé à l'extérieur. */
const joursLien = (): number => parametre("lienCourrierJours");

export interface EtatCourrier {
  erreur?: string;
  message?: string;
}

const facultatif = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable();

const schemaCourrier = z.object({
  lieu: z.string().trim().min(2, "Indiquez le lieu : la ville d'où part le courrier.").max(80),
  dateCourrier: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Indiquez la date du courrier.")
    .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Date invalide."),
  destinataire: facultatif(600),
  objet: z.string().trim().min(3, "Indiquez l'objet du courrier.").max(LONGUEUR_MAX_OBJET, "Objet trop long."),
  corps: z
    .string()
    .max(LONGUEUR_MAX_CORPS, "Corps trop long pour une lettre.")
    .refine((v) => paragraphesDe(v).length > 0, "Le courrier n'a pas de corps."),
  signataire: z.string().trim().min(2, "Indiquez le signataire.").max(120),
  fonction: facultatif(120),
  police: z.enum(Object.keys(POLICES_COURRIER) as [PoliceCourrier, ...PoliceCourrier[]], "Police inconnue."),
  taillePolice: z.coerce
    .number()
    .int("Taille de police invalide.")
    .min(TAILLE_MIN, "Taille de police trop petite.")
    .max(TAILLE_MAX, "Taille de police trop grande."),
  confidentiel: z.boolean(),
});

function lire(donnees: FormData, champ: string): string {
  const valeur = donnees.get(champ);
  return typeof valeur === "string" ? valeur : "";
}

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Courriers", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

/**
 * Enregistre un courrier, saisi ou importé. Sans `id`, c'est une création :
 * il reçoit son numéro et l'écran passe sur sa fiche, d'où il s'imprime,
 * s'envoie ou s'impute. Le fichier importé (`original`) est gardé avec lui.
 */
export async function enregistrerCourrier(_precedent: EtatCourrier, donnees: FormData): Promise<EtatCourrier> {
  const perdu = await resoudreTeleversements(donnees);
  const a = await accesCourriers();
  if (!a.rediger) return { erreur: FERME.message };
  if (perdu) return { erreur: perdu };
  const org = a.session.organizationId;

  const analyse = schemaCourrier.safeParse({
    lieu: lire(donnees, "lieu"),
    dateCourrier: lire(donnees, "dateCourrier"),
    destinataire: lire(donnees, "destinataire"),
    objet: lire(donnees, "objet"),
    corps: lire(donnees, "corps"),
    signataire: lire(donnees, "signataire"),
    fonction: lire(donnees, "fonction"),
    police: lire(donnees, "police") || POLICE_PAR_DEFAUT,
    taillePolice: lire(donnees, "taillePolice") || TAILLE_PAR_DEFAUT,
    confidentiel: lire(donnees, "confidentiel") === "on",
  });
  if (!analyse.success) return { erreur: analyse.error.issues[0].message };

  const id = lire(donnees, "id");
  if (id) {
    if (!UUID.test(id)) return { erreur: INTROUVABLE };
    try {
      await modifierPour(org, a.acteur, id, analyse.data);
    } catch (erreur) {
      return { erreur: lisible(erreur) };
    }
    revalidatePath("/courriers", "layout");
    revalidatePath(`/imprimer/courrier/${id}`);
    redirect(`/courriers/${id}`);
  }

  const enReponseA = lire(donnees, "enReponseA") || null;
  if (enReponseA) {
    const origine = UUID.test(enReponseA) ? await ficheDe(org, enReponseA) : null;
    if (!origine || !voitFiche(a.acteur, origine)) return { erreur: "Le courrier auquel vous répondez n'existe plus." };
  }

  let original: { chemin: string; nom: string; type: string } | null = null;
  const fichier = donnees.get("original");
  if (fichier instanceof File && fichier.size > 0) {
    const refus = refusTailleFichier(fichier.name, fichier.size);
    if (refus) return { erreur: refus };
    const contenu = await fichier.arrayBuffer();
    // Le type vient du contenu, pas de ce qu'annonce le navigateur.
    const type = typeImporte(fichier.name, new Uint8Array(contenu.slice(0, 512)));
    if (!type) return { erreur: "Ce fichier n'est ni une image, ni un Word (.docx), ni un PDF." };
    const extension = fichier.name.split(".").pop() ?? "";
    const chemin = cheminDe(org, newId(), extension);
    const depot = await deposer({ chemin, contenu, typeMime: type });
    if (!depot.ok) return { erreur: depot.raison };
    original = { chemin, nom: fichier.name.slice(0, 200), type };
  }

  let cree: { id: string };
  try {
    cree = await db.transaction((tx) => creerCourrierDans(tx, org, analyse.data, a.session.userId, { original, enReponseA }));
  } catch (erreur) {
    if (original) await supprimer(original.chemin);
    return { erreur: lisible(erreur) };
  }
  revalidatePath("/courriers", "layout");
  redirect(`/courriers/${cree.id}`);
}

async function agir(geste: (a: Awaited<ReturnType<typeof accesCourriers>>) => Promise<string>): Promise<Resultat> {
  const a = await accesCourriers();
  if (!a.rediger) return FERME;
  try {
    const message = await geste(a);
    revalidatePath("/courriers", "layout");
    return { ok: true, message };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

const exigerId = (id: string) => {
  if (!UUID.test(id)) throw new Error(INTROUVABLE);
};

export async function retirerCourrier(id: string): Promise<Resultat> {
  return agir(async (a) => {
    exigerId(id);
    await retirerPour(a.session.organizationId, a.acteur, id);
    return "Courrier retiré.";
  });
}

/** Soumet le courrier à l'examen : conformité, puis validation. */
export async function soumettreCourrier(id: string): Promise<Resultat> {
  return agir(async (a) => {
    exigerId(id);
    const statut = await soumettrePour(a.session.organizationId, a.acteur, id);
    if (statut === "valide") return "Courrier validé : il peut s'imprimer et partir.";
    return statut === "a_verifier" ? "Courrier soumis à la vérification." : "Courrier soumis à la validation.";
  });
}

export async function examinerCourrier(id: string, geste: "verifier" | "valider" | "renvoyer", version: number, motif = ""): Promise<Resultat> {
  return agir(async (a) => {
    exigerId(id);
    if (!["verifier", "valider", "renvoyer"].includes(geste) || !Number.isInteger(version)) throw new Error(INTROUVABLE);
    const statut = await examinerPour(a.session.organizationId, a.acteur, id, { geste, version, motif: String(motif) });
    if (statut === "valide") return "Courrier validé.";
    return statut === "a_valider" ? "Conforme : la validation définitive est demandée." : "Renvoyé à son auteur.";
  });
}

export async function reprendreCourrier(id: string): Promise<Resultat> {
  return agir(async (a) => {
    exigerId(id);
    await reprendreCourrierPour(a.session.organizationId, a.acteur, id);
    return "Courrier repris : corrigez-le, puis soumettez-le à nouveau.";
  });
}

export async function imputerCourrier(id: string, d: FormData): Promise<Resultat> {
  return agir(async (a) => {
    exigerId(id);
    const serviceIds = d.getAll("serviceIds").map(String);
    const destinataire = lire(d, "destinataireUserId");
    if (!serviceIds.every((s) => UUID.test(s)) || (destinataire && !UUID.test(destinataire))) throw new Error("Département introuvable.");
    const noms = await imputerPour(a.session.organizationId, a.acteur, id, {
      serviceIds,
      destinataireUserId: destinataire || null,
      instructions: lire(d, "instructions"),
      delaiReponse: lire(d, "delaiReponse"),
      priorite: lire(d, "priorite") || "normale",
    });
    return `Imputé à : ${noms.join(", ")}.`;
  });
}

export async function accuserCourrier(imputationId: string): Promise<Resultat> {
  return agir(async (a) => {
    exigerId(imputationId);
    await accuserPour(a.session.organizationId, a.acteur, imputationId);
    return "Réception accusée.";
  });
}

export async function traiterCourrier(imputationId: string, reponse: string, reponseCourrierId?: string): Promise<Resultat> {
  return agir(async (a) => {
    exigerId(imputationId);
    if (reponseCourrierId) exigerId(reponseCourrierId);
    await traiterPour(a.session.organizationId, a.acteur, imputationId, { reponse: String(reponse ?? ""), reponseCourrierId: reponseCourrierId ?? null });
    return reponseCourrierId ? "Réponse remise." : "Courrier traité, votre réponse est transmise.";
  });
}

export async function reorienterCourrier(imputationId: string, serviceId: string): Promise<Resultat> {
  return agir(async (a) => {
    exigerId(imputationId);
    exigerId(serviceId);
    return `Transmis à ${await reorienterPour(a.session.organizationId, a.acteur, imputationId, serviceId)}.`;
  });
}

export async function reprendreImputation(imputationId: string): Promise<Resultat> {
  return agir(async (a) => {
    exigerId(imputationId);
    await reprendrePour(a.session.organizationId, a.acteur, imputationId);
    return "Imputation reprise.";
  });
}

/** URL signée du fichier importé, demandée au clic. */
export async function ouvrirOriginal(id: string): Promise<string | null> {
  if (!UUID.test(id)) return null;
  const l = await courrierLisible(id);
  return l ? urlOriginal(l.org, l.session.userId, l.fiche.courrier) : null;
}

/**
 * Envoie le courrier à l'extérieur : un message et un lien signé, valable
 * soixante jours, qui ouvre la lettre sans compte. L'e-mail part de la boîte
 * de l'expéditeur si elle est connectée — la réponse lui revient —, sinon de
 * l'adresse de l'entreprise.
 */
export async function envoyerCourrier(id: string, d: FormData): Promise<Resultat> {
  return agir(async () => {
    exigerId(id);
    const l = await courrierLisible(id);
    if (!l) throw new Error(INTROUVABLE);
    if (l.vu.statut !== "valide") throw new Error(PAS_VALIDE);
    if (!gestesCourrier(l.acteur, l.vu, l.fiche.transmis).envoyer) throw new Error("Seul son auteur envoie ce courrier.");
    const canal: CanalEnvoi = lire(d, "canal") === "whatsapp" ? "whatsapp" : "email";
    const destinataire = normaliserDestinataire(canal, lire(d, "destinataire"));
    if (!destinataire) throw new Error(canal === "email" ? "Adresse e-mail invalide." : "Numéro de téléphone invalide.");
    const c = l.fiche.courrier;
    const mot = lire(d, "message").trim().slice(0, 2000);
    const identite = await identiteEntreprise(l.org);
    const url = urlAbsolue(`/consulter/${signerLien(["courrier", l.org, c.id], joursLien())}`);
    const corps = [mot || "Bonjour,\n\nVeuillez trouver notre courrier.", `Objet : ${c.objet}\nRéférence : ${c.numero}`, `Lire, imprimer ou enregistrer le courrier (lien valable ${joursLien()} jours) : ${url}`].join("\n\n");
    const objet = `${c.objet} (${c.numero})`;

    let r: { ok: boolean; message: string };
    if (canal === "email" && (await boiteConnectee())) {
      const courriel = new FormData();
      courriel.set("a", destinataire);
      courriel.set("objet", objet);
      courriel.set("texte", `${corps}\n\n${l.session.nom}\n${identite.nom}`);
      r = await envoyerCourriel(courriel);
    } else {
      const e = await envoyerMessage(l.org, l.session.userId, { canal, destinataire, objet, corps, origine: "courrier", entreprise: identite.nom });
      r = { ok: e.statut === "envoye", message: e.raison ?? "Envoi impossible." };
    }
    await consignerEnvoi(l.org, l.session.userId, c.id, { canal, destinataire, statut: r.ok ? "envoye" : "echec", raison: r.ok ? null : r.message.slice(0, 300) });
    if (!r.ok) {
      revalidatePath("/courriers", "layout");
      throw new Error(r.message);
    }
    return `Envoyé à ${destinataire}.`;
  });
}

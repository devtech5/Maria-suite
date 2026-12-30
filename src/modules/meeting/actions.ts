"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { organizations } from "@/db/schema";
import { env } from "@/env";
import { exigerEntreprise, session } from "@/lib/auth/dal";
import { peut, refusDroit } from "@/lib/droits/garde";
import { notifier } from "@/modules/communication/notifications";
import { instantLocal } from "@/modules/presences/calcul";

import { DUREE_MAX, DUREE_MIN, type Acteur, type Geste, type GesteLien, type Statut } from "./calcul";
import {
  appliquerGesteDans,
  appliquerGesteLienDans,
  creerReunionDans,
  ecrireEnSalleDans,
  enregistrerCompteRenduDans,
  inviterDans,
  quitterDans,
  reagirDans,
  rejoindreDans,
  signalerDans,
} from "./creation";
import { signerFlux } from "./jetons";
import { messagesDeSalle, participantsDe, type MessageSalle, type ParticipantVue } from "./requetes";
import { fuseauEntreprise } from "@/lib/reglages";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Resultat = { ok: true; message: string; id?: string } | { ok: false; message: string };

/**
 * `salle` : l'appel vient de la salle de réunion, exemptée du verrou
 * d'inactivité — on y écoute sans toucher la souris — et du règlement
 * intérieur entré en vigueur en pleine réunion. Toute
 * nouvelle action appelée depuis la salle passe par là ; nulle part ailleurs.
 */
async function acteur(salle = false): Promise<{ organizationId: string; acteur: Acteur }> {
  const s = await exigerEntreprise({ malgreVerrou: salle, malgreReglement: salle });
  return { organizationId: s.organizationId, acteur: { userId: s.userId, organise: await peut("meeting.organiser") } };
}

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Meeting : opération refusée", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

function rafraichir(reunionId?: string) {
  revalidatePath("/meeting", "layout");
  if (reunionId) revalidatePath(`/meeting/${reunionId}`);
}

const texte = (donnees: FormData, champ: string) => {
  const v = donnees.get(champ);
  return typeof v === "string" && v.trim() !== "" ? v.trim() : undefined;
};

const schemaReunion = z.object({
  titre: z.string().trim().min(3, "Donnez un titre à la réunion.").max(160, "Titre trop long : 160 caractères au plus."),
  ordreDuJour: z.string().max(4000, "Ordre du jour trop long.").optional(),
  jour: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Indiquez la date.").optional(),
  heure: z.string().regex(/^\d{2}:\d{2}$/, "Indiquez l'heure.").optional(),
  dureeMinutes: z.number().int().min(DUREE_MIN, "Durée trop courte.").max(DUREE_MAX, "Durée trop longue : 8 heures au plus."),
  participants: z.array(z.string().regex(UUID)).max(100, "Cent invités au plus."),
  instantanee: z.boolean(),
});

/**
 * Programme une réunion, ou l'ouvre sur-le-champ (`instantanee`) : début à
 * maintenant, et l'organisateur est envoyé droit dans la salle.
 */
export async function programmerReunion(donnees: FormData): Promise<Resultat> {
  const refus = await refusDroit("meeting.organiser");
  if (refus) return { ok: false, message: refus.erreur };
  const { organizationId, acteur: qui } = await acteur();

  const analyse = schemaReunion.safeParse({
    titre: donnees.get("titre") ?? "",
    ordreDuJour: texte(donnees, "ordreDuJour"),
    jour: texte(donnees, "jour"),
    heure: texte(donnees, "heure"),
    dureeMinutes: Number(texte(donnees, "dureeMinutes") ?? 60),
    participants: donnees.getAll("participants").filter((v): v is string => typeof v === "string"),
    instantanee: donnees.get("instantanee") === "oui",
  });
  if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
  const v = analyse.data;

  // L'heure saisie est celle de l'entreprise, pas celle du serveur.
  const [org] = await db.select({ fuseau: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId));
  const fuseau = org?.fuseau || fuseauEntreprise();
  let debutPrevu = new Date();
  if (!v.instantanee) {
    if (!v.jour || !v.heure) return { ok: false, message: "Indiquez la date et l'heure de la réunion." };
    debutPrevu = instantLocal(v.jour, v.heure, fuseau);
    if (debutPrevu.getTime() < Date.now() - 5 * 60_000) return { ok: false, message: "Cette heure est déjà passée : choisissez une heure à venir." };
  }

  try {
    const { id, numero, invites } = await db.transaction((tx) =>
      creerReunionDans(tx, organizationId, { ...v, debutPrevu }, qui),
    );
    rafraichir();
    if (invites.length > 0) {
      await notifier(organizationId, invites, {
        categorie: "reunion",
        titre: v.instantanee ? `Réunion en cours : ${v.titre}` : `Invitation à la réunion ${numero} : ${v.titre}`,
        corps: v.instantanee ? "Rejoignez la salle dès maintenant." : `Le ${debutPrevu.toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short", timeZone: fuseau })}.`,
        lien: v.instantanee ? `/meeting/${id}/salle` : `/meeting/${id}`,
      });
    }
    return { ok: true, id, message: v.instantanee ? `Réunion ${numero} ouverte.` : `Réunion ${numero} programmée, ${invites.length} invité${invites.length > 1 ? "s" : ""} prévenu${invites.length > 1 ? "s" : ""}.` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function inviter(reunionId: string, userIds: string[]): Promise<Resultat> {
  const refus = await refusDroit("meeting.participer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(reunionId) || userIds.length === 0 || userIds.length > 100 || !userIds.every((u) => UUID.test(u))) {
    return { ok: false, message: "Choisissez au moins une personne à inviter." };
  }
  const { organizationId, acteur: qui } = await acteur();
  try {
    const { numero, titre, nouveaux } = await db.transaction((tx) => inviterDans(tx, organizationId, reunionId, userIds, qui));
    rafraichir(reunionId);
    if (nouveaux.length > 0) {
      await notifier(organizationId, nouveaux, { categorie: "reunion", titre: `Invitation à la réunion ${numero} : ${titre}`, corps: null, lien: `/meeting/${reunionId}` });
    }
    return { ok: true, message: nouveaux.length > 0 ? `${nouveaux.length} personne${nouveaux.length > 1 ? "s" : ""} invitée${nouveaux.length > 1 ? "s" : ""}.` : "Ces personnes étaient déjà invitées." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

const MESSAGES: Record<Geste, (numero: string) => string> = {
  terminer: (n) => `${n} terminée.`,
  annuler: (n) => `${n} annulée.`,
};

export async function agirSurReunion(reunionId: string, geste: Geste, motif?: string): Promise<Resultat> {
  const refus = await refusDroit("meeting.participer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(reunionId) || !(geste in MESSAGES)) return { ok: false, message: "Geste inconnu." };
  const { organizationId, acteur: qui } = await acteur();
  try {
    const { numero } = await db.transaction((tx) =>
      appliquerGesteDans(tx, organizationId, reunionId, geste, qui, motif?.slice(0, 1000) ?? null),
    );
    rafraichir(reunionId);
    return { ok: true, message: MESSAGES[geste](numero) };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

const MESSAGES_LIEN: Record<GesteLien, (numero: string) => string> = {
  desactiver: (n) => `Lien de ${n} désactivé : plus personne n'entre dans la salle.`,
  reactiver: (n) => `Lien de ${n} réactivé.`,
  supprimer: (n) => `${n} supprimée de toutes les listes.`,
};

/** Désactiver, réactiver le lien de la salle, ou supprimer la réunion : l'organisateur seul. */
export async function agirSurLien(reunionId: string, geste: GesteLien): Promise<Resultat> {
  const refus = await refusDroit("meeting.participer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(reunionId) || !(geste in MESSAGES_LIEN)) return { ok: false, message: "Geste inconnu." };
  const { organizationId, acteur: qui } = await acteur();
  try {
    const { numero } = await db.transaction((tx) => appliquerGesteLienDans(tx, organizationId, reunionId, geste, qui));
    rafraichir(reunionId);
    return { ok: true, message: MESSAGES_LIEN[geste](numero) };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function enregistrerCompteRendu(reunionId: string, donnees: FormData): Promise<Resultat> {
  const refus = await refusDroit("meeting.participer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(reunionId)) return { ok: false, message: "Réunion introuvable." };
  const contenu = String(donnees.get("compteRendu") ?? "");
  if (contenu.length > 20_000) return { ok: false, message: "Compte rendu trop long : 20 000 caractères au plus." };
  const { organizationId, acteur: qui } = await acteur();
  try {
    const { numero } = await db.transaction((tx) => enregistrerCompteRenduDans(tx, organizationId, reunionId, contenu, qui));
    rafraichir(reunionId);
    return { ok: true, message: `Compte rendu de ${numero} enregistré.` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

// ------------------------------------------------------------------- salle

export interface Jetons {
  /** Adresse du serveur vidéo, `null` s'il n'est pas configuré. */
  base: string | null;
  publier: string;
  lire: string;
}

function jetons(organizationId: string, reunionId: string, userId: string): Jetons {
  return {
    base: env.VIDEO_URL_PUBLIQUE?.replace(/\/$/, "") ?? null,
    publier: signerFlux({ organizationId, reunionId, userId, sens: "publier" }),
    lire: signerFlux({ organizationId, reunionId, userId, sens: "lire" }),
  };
}

export type EntreeSalle = ({ ok: true; userId: string; jetons: Jetons } & { message: string }) | { ok: false; message: string };

/** Entre dans la salle : ouvre la réunion à la première arrivée, et remet les jetons des flux. */
export async function entrerDansLaSalle(reunionId: string): Promise<EntreeSalle> {
  const refus = await refusDroit("meeting.participer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(reunionId)) return { ok: false, message: "Réunion introuvable." };
  const { organizationId, acteur: qui } = await acteur(true);
  try {
    await db.transaction((tx) => rejoindreDans(tx, organizationId, reunionId, qui));
    rafraichir(reunionId);
    return { ok: true, message: "", userId: qui.userId, jetons: jetons(organizationId, reunionId, qui.userId) };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export type Signal =
  | { etat: "salle"; statut: Statut; participants: ParticipantVue[]; jetons: Jetons; messages: MessageSalle[] }
  | { etat: "close"; statut: Statut }
  /** Écran verrouillé, session échue : rien à dire, la salle attend sans rediriger. */
  | { etat: "muet" };

/**
 * Signal de présence, toutes les quatre secondes depuis la salle. Comme toute
 * interrogation de fond, il lit la session sans rediriger : une redirection
 * ferait perdre la salle. La salle étant exemptée du verrou d'inactivité, une
 * session verrouillée continue d'y signaler sa présence.
 */
export async function signalerPresence(
  reunionId: string,
  medias: { micro: boolean; camera: boolean; ecran: boolean; main?: boolean },
  /** Dernier message déjà reçu (ISO) : seuls les suivants reviennent. Nul : toute la discussion. */
  messagesDepuis?: string | null,
): Promise<Signal> {
  const s = await session();
  if (!s?.organizationId || s.doitChangerMotDePasse) return { etat: "muet" };
  if (!UUID.test(reunionId) || !(await peut("meeting.participer"))) return { etat: "muet" };
  const organizationId = s.organizationId;

  try {
    const { statut } = await db.transaction((tx) =>
      signalerDans(tx, organizationId, reunionId, s.userId, {
        micro: medias.micro === true,
        camera: medias.camera === true,
        ecran: medias.ecran === true,
        ...(typeof medias.main === "boolean" ? { main: medias.main } : {}),
      }),
    );
    if (statut !== "en_cours") return { etat: "close", statut };
    const [participants, messages] = await Promise.all([participantsDe(organizationId, reunionId), messagesDeSalle(organizationId, reunionId, messagesDepuis)]);
    return { etat: "salle", statut, participants, messages, jetons: jetons(organizationId, reunionId, s.userId) };
  } catch (erreur) {
    console.error("Meeting : signal de présence", erreur);
    return { etat: "muet" };
  }
}

/** « Terminer pour tous » depuis la salle, exemptée du verrou d'inactivité. */
export async function terminerDepuisLaSalle(reunionId: string): Promise<Resultat> {
  const refus = await refusDroit("meeting.participer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(reunionId)) return { ok: false, message: "Réunion introuvable." };
  const { organizationId, acteur: qui } = await acteur(true);
  try {
    const { numero } = await db.transaction((tx) => appliquerGesteDans(tx, organizationId, reunionId, "terminer", qui));
    rafraichir(reunionId);
    return { ok: true, message: MESSAGES.terminer(numero) };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** Une réaction depuis la salle, exemptée du verrou d'inactivité. */
export async function reagirEnSalle(reunionId: string, reaction: string): Promise<Resultat> {
  const refus = await refusDroit("meeting.participer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(reunionId)) return { ok: false, message: "Réunion introuvable." };
  const { organizationId, acteur: qui } = await acteur(true);
  try {
    await db.transaction((tx) => reagirDans(tx, organizationId, reunionId, qui.userId, reaction));
    return { ok: true, message: "" };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** Un message dans la discussion de la salle, exemptée du verrou d'inactivité. */
export async function ecrireEnSalle(reunionId: string, corps: string): Promise<Resultat> {
  const refus = await refusDroit("meeting.participer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(reunionId) || typeof corps !== "string") return { ok: false, message: "Réunion introuvable." };
  const { organizationId, acteur: qui } = await acteur(true);
  try {
    const { id } = await db.transaction((tx) => ecrireEnSalleDans(tx, organizationId, reunionId, qui.userId, corps));
    return { ok: true, message: "", id };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** Quitte la salle. Appelé aussi à la fermeture de l'onglet : rien à rendre. */
export async function quitterLaSalle(reunionId: string): Promise<void> {
  const s = await session();
  if (!s?.organizationId || !UUID.test(reunionId)) return;
  const organizationId = s.organizationId;
  await db.transaction((tx) => quitterDans(tx, organizationId, reunionId, s.userId)).catch((erreur) => {
    console.error("Meeting : sortie de salle", erreur);
  });
  rafraichir(reunionId);
}

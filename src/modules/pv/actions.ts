"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut, refusDroit } from "@/lib/droits/garde";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { stockageConfigure } from "@/lib/stockage";
import { refusTailleFichier } from "@/lib/taille-fichiers";
import { resoudreTeleversements } from "@/lib/televersements";
import { notifier } from "@/modules/communication/notifications";

import {
  accuserLectureDans,
  actionEnTacheDans,
  creerPvDans,
  enregistrerPvDans,
  joindreFichierPv,
  publierPvDans,
  relancerPvDans,
  renvoyerPvDans,
  retirerFichierPv,
  reviserPvDans,
  signerPvDans,
  soumettrePvDans,
  supprimerPvDans,
  urlFichierPv,
  type ActeurPv,
} from "./donnees";
import { referencePv, TYPES_PV } from "./regles";

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

async function acteur(): Promise<{ organizationId: string; acteur: ActeurPv }> {
  const session = await exigerEntreprise();
  return { organizationId: session.organizationId, acteur: { userId: session.userId, valideur: await peut("pv.valider") } };
}

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Procès-verbaux : opération refusée", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

function rafraichir(pvId?: string) {
  revalidatePath("/pv", "layout");
  if (pvId) revalidatePath(`/imprimer/pv/${pvId}`);
}

const schemaNouveau = z.object({
  type: z.enum(TYPES_PV),
  objet: z.string().max(400),
  dateSeance: z.string().regex(DATE_ISO, "Indiquez la date de la séance."),
  lieu: z.string().max(200).optional(),
  reunionId: z.string().regex(UUID).optional(),
  projetId: z.string().regex(UUID, "Choisissez le projet.").optional(),
});

/** Ouvre un brouillon et y mène. */
export async function creerPv(donnees: FormData): Promise<Resultat> {
  const refus = await refusDroit("pv.rediger");
  if (refus) return { ok: false, message: refus.erreur };
  const texte = (c: string) => {
    const v = donnees.get(c);
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  };
  const analyse = schemaNouveau.safeParse({
    type: donnees.get("type") ?? "reunion",
    objet: texte("objet") ?? "",
    dateSeance: texte("dateSeance") ?? "",
    lieu: texte("lieu"),
    reunionId: texte("reunionId"),
    projetId: texte("projetId"),
  });
  if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
  const { organizationId, acteur: qui } = await acteur();
  let id: string;
  try {
    ({ id } = await db.transaction((tx) => creerPvDans(tx, organizationId, analyse.data, qui)));
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
  rafraichir();
  redirect(`/pv/${id}`);
}

const schemaBrouillon = z.object({
  type: z.enum(TYPES_PV),
  objet: z.string().max(400),
  dateSeance: z.string().regex(DATE_ISO, "Indiquez la date de la séance."),
  lieu: z.string().max(200).nullable(),
  participants: z.array(z.unknown()).max(500),
  points: z.array(z.unknown()).max(200),
  conclusion: z.string().max(10_000).nullable(),
  diffusion: z.unknown(),
  accuseRequis: z.boolean(),
  confidentiel: z.boolean(),
  actions: z
    .array(
      z.object({
        id: z.string().regex(UUID).nullable().optional(),
        libelle: z.string().max(600),
        responsableEmployeId: z.string().regex(UUID).nullable().optional(),
        echeance: z.string().regex(DATE_ISO).nullable().optional(),
      }),
    )
    .max(200),
  projetId: z.string().regex(UUID).nullable().optional(),
  numeroReunion: z.number().int().nullable().optional(),
  chantier: z.unknown().optional(),
});

export type SaisiePv = z.input<typeof schemaBrouillon>;

export async function enregistrerPv(pvId: string, saisie: SaisiePv): Promise<Resultat> {
  const refus = await refusDroit("pv.rediger");
  if (refus) return { ok: false, message: refus.erreur };
  const analyse = schemaBrouillon.safeParse(saisie);
  if (!UUID.test(pvId) || !analyse.success) return { ok: false, message: analyse.success ? "Procès-verbal introuvable." : analyse.error.issues[0].message };
  const { organizationId, acteur: qui } = await acteur();
  try {
    await db.transaction((tx) => enregistrerPvDans(tx, organizationId, pvId, analyse.data, qui));
    rafraichir(pvId);
    return { ok: true, message: "Brouillon enregistré." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** Enregistre puis soumet à la direction, qui en est prévenue. */
export async function soumettrePv(pvId: string, saisie: SaisiePv): Promise<Resultat> {
  const enregistre = await enregistrerPv(pvId, saisie);
  if (!enregistre.ok) return enregistre;
  const { organizationId, acteur: qui } = await acteur();
  try {
    const { objet } = await db.transaction((tx) => soumettrePvDans(tx, organizationId, pvId, qui));
    rafraichir(pvId);
    const direction = (await utilisateursAyantDroit(organizationId, "pv.valider")).filter((u) => u !== qui.userId);
    await notifier(organizationId, direction, {
      categorie: "pv",
      titre: `Procès-verbal à valider : ${objet}`,
      corps: "Relisez-le, puis publiez-le ou renvoyez-le avec une remarque.",
      lien: `/pv/${pvId}`,
    });
    return { ok: true, message: "Soumis à la direction pour validation." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function renvoyerPv(pvId: string, remarque: string | null): Promise<Resultat> {
  if (!UUID.test(pvId)) return { ok: false, message: "Procès-verbal introuvable." };
  const { organizationId, acteur: qui } = await acteur();
  try {
    const { redacteur, objet } = await db.transaction((tx) => renvoyerPvDans(tx, organizationId, pvId, typeof remarque === "string" ? remarque : null, qui));
    rafraichir(pvId);
    if (redacteur !== qui.userId) {
      await notifier(organizationId, [redacteur], {
        categorie: "pv",
        titre: `Procès-verbal à reprendre : ${objet}`,
        corps: remarque?.trim().slice(0, 200) || null,
        lien: `/pv/${pvId}`,
      });
    }
    return { ok: true, message: redacteur === qui.userId ? "Repris en brouillon." : "Renvoyé au rédacteur avec votre remarque." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** Publie (direction) : numéro, texte figé, diffusion et cloche des destinataires. */
export async function publierPv(pvId: string, saisie?: SaisiePv): Promise<Resultat> {
  const refus = await refusDroit("pv.valider");
  if (refus) return { ok: false, message: refus.erreur };
  if (saisie) {
    const enregistre = await enregistrerPv(pvId, saisie);
    if (!enregistre.ok) return enregistre;
  }
  const { organizationId, acteur: qui } = await acteur();
  try {
    const r = await db.transaction((tx) => publierPvDans(tx, organizationId, pvId, qui));
    rafraichir(pvId);
    const reference = referencePv(r.numero, r.revision);
    await notifier(organizationId, r.destinataires, {
      categorie: "pv",
      titre: `${r.revision > 1 ? "Nouvelle version — " : ""}${reference} : ${r.objet}`,
      corps: r.accuseRequis ? "À lire, puis confirmez « J'ai pris connaissance »." : "Diffusé à votre attention.",
      lien: `/pv/${pvId}`,
    });
    if (r.redacteur !== qui.userId) {
      await notifier(organizationId, [r.redacteur], { categorie: "pv", titre: `Votre procès-verbal est publié : ${reference}`, corps: r.objet, lien: `/pv/${pvId}` });
    }
    // Les participants présents qui ont un compte signent depuis le leur.
    const aSigner = r.signataires.filter((u) => u !== qui.userId);
    if (aSigner.length) {
      await notifier(organizationId, aSigner, { categorie: "pv", titre: `À signer : ${reference}`, corps: `${r.objet} — vous étiez présent, signez le procès-verbal.`, lien: `/pv/${pvId}` });
    }
    return { ok: true, message: `${reference} publié et diffusé à ${r.destinataires.length} personne${r.destinataires.length > 1 ? "s" : ""}.` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function reviserPv(pvId: string): Promise<Resultat> {
  if (!UUID.test(pvId)) return { ok: false, message: "Procès-verbal introuvable." };
  const { organizationId, acteur: qui } = await acteur();
  let id: string;
  try {
    ({ id } = await db.transaction((tx) => reviserPvDans(tx, organizationId, pvId, qui)));
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
  rafraichir();
  redirect(`/pv/${id}`);
}

export async function supprimerPv(pvId: string): Promise<Resultat> {
  if (!UUID.test(pvId)) return { ok: false, message: "Procès-verbal introuvable." };
  const { organizationId, acteur: qui } = await acteur();
  try {
    await db.transaction((tx) => supprimerPvDans(tx, organizationId, pvId, qui));
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
  rafraichir();
  redirect("/pv");
}

export async function accuserLecture(pvId: string): Promise<Resultat> {
  const refus = await refusDroit("pv.consulter");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(pvId)) return { ok: false, message: "Procès-verbal introuvable." };
  const { organizationId, acteur: qui } = await acteur();
  try {
    const { deja } = await db.transaction((tx) => accuserLectureDans(tx, organizationId, pvId, qui.userId));
    rafraichir(pvId);
    return { ok: true, message: deja ? "Vous en aviez déjà pris connaissance." : "Prise de connaissance enregistrée." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function relancerPv(pvId: string): Promise<Resultat> {
  if (!UUID.test(pvId)) return { ok: false, message: "Procès-verbal introuvable." };
  const { organizationId, acteur: qui } = await acteur();
  try {
    const r = await db.transaction((tx) => relancerPvDans(tx, organizationId, pvId, qui));
    await notifier(organizationId, r.aRelancer, {
      categorie: "pv",
      titre: `Rappel : ${r.numero} vous attend`,
      corps: `${r.objet} — à lire ou à signer.`,
      lien: `/pv/${pvId}`,
    });
    rafraichir(pvId);
    return { ok: true, message: r.aRelancer.length ? `${r.aRelancer.length} relancé${r.aRelancer.length > 1 ? "s" : ""}.` : "Personne n'est en retard." };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** Change une action en tâche confiée à son responsable, qui en est prévenu. */
export async function creerTacheAction(actionId: string): Promise<Resultat> {
  if (!UUID.test(actionId)) return { ok: false, message: "Action introuvable." };
  if (await refusDroit("taches.executer")) return { ok: false, message: "Votre rôle ne permet pas de créer des tâches." };
  const { organizationId, acteur: qui } = await acteur();
  try {
    const r = await db.transaction((tx) => actionEnTacheDans(tx, organizationId, actionId, qui));
    rafraichir();
    revalidatePath("/taches", "layout");
    if (r.assigneeUserId !== qui.userId) {
      await notifier(organizationId, [r.assigneeUserId], { categorie: "tache", titre: `Nouvelle tâche ${r.numeroTache} : ${r.libelle}`, corps: "Décidée dans un procès-verbal.", lien: "/taches" });
    }
    return { ok: true, message: `Tâche ${r.numeroTache} créée.` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}


// ------------------------------------------------------------ pièces jointes

export async function joindrePiece(donnees: FormData): Promise<Resultat> {
  const perdu = await resoudreTeleversements(donnees);
  if (perdu) return { ok: false, message: perdu };
  const pvId = donnees.get("pvId");
  const brut = donnees.get("fichier");
  if (typeof pvId !== "string" || !UUID.test(pvId) || !(brut instanceof File) || brut.size === 0) return { ok: false, message: "Choisissez un fichier." };
  if (!stockageConfigure()) return { ok: false, message: "Le dépôt de fichiers n'est pas configuré (STOCKAGE_LOCAL) : la pièce ne peut pas être jointe." };
  const tropLourd = refusTailleFichier(brut.name, brut.size);
  if (tropLourd) return { ok: false, message: tropLourd };
  const { organizationId, acteur: qui } = await acteur();
  try {
    const { nom } = await joindreFichierPv(organizationId, pvId, { nom: brut.name, typeMime: brut.type, contenu: await brut.arrayBuffer() }, qui);
    rafraichir(pvId);
    return { ok: true, message: `« ${nom} » joint.` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

export async function retirerPiece(fichierId: string): Promise<Resultat> {
  if (!UUID.test(fichierId)) return { ok: false, message: "Pièce jointe introuvable." };
  const { organizationId, acteur: qui } = await acteur();
  try {
    const { nom } = await retirerFichierPv(organizationId, fichierId, qui);
    rafraichir();
    return { ok: true, message: `« ${nom} » retiré.` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

/** URL signée de deux minutes, demandée au clic, jamais posée dans la page. */
export async function ouvrirPiece(fichierId: string): Promise<string | null> {
  if (!UUID.test(fichierId)) return null;
  if (await refusDroit("pv.consulter")) return null;
  const { organizationId, acteur: qui } = await acteur();
  return urlFichierPv(organizationId, fichierId, qui);
}

// ------------------------------------------------------------ signatures

/** Appose une signature : la sienne, ou celle d'un participant sur place (rédacteur, direction). */
export async function signerPv(pvId: string, rang: number, trace: string): Promise<Resultat> {
  const refus = await refusDroit("pv.consulter");
  if (refus) return { ok: false, message: refus.erreur };
  if (!UUID.test(pvId) || !Number.isInteger(rang) || rang < 0 || rang > 500 || typeof trace !== "string") return { ok: false, message: "Signature invalide." };
  const { organizationId, acteur: qui } = await acteur();
  const entetes = await headers();
  try {
    const r = await db.transaction((tx) =>
      signerPvDans(tx, organizationId, pvId, rang, trace, qui, {
        adresseIp: entetes.get("x-forwarded-for")?.split(",")[0]?.trim() || entetes.get("x-real-ip"),
        appareil: entetes.get("user-agent"),
      }),
    );
    rafraichir(pvId);
    const fin = r.restantes > 0 ? ` Reste ${r.restantes} signature${r.restantes > 1 ? "s" : ""}.` : " Tous les présents ont signé.";
    return { ok: true, message: `${r.mode === "personnelle" ? "Votre signature est enregistrée." : `Signature de ${r.nom} recueillie.`}${fin}` };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

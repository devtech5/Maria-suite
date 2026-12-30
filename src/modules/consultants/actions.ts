"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { montantSaisi } from "@/lib/saisie-montant";
import { refusTailleFichiers } from "@/lib/taille-fichiers";
import { resoudreTeleversements } from "@/lib/televersements";

import { accesConsultants } from "./acces";
import {
  DOMAINES,
  GENRES_PIECE,
  GENRES_RENCONTRE,
  PERIODICITES,
  PRIORITES,
  STATUTS_MISSION,
  STATUTS_RECOMMANDATION,
  TEXTE_MAX,
  estCle,
  type StatutMission,
  type StatutRecommandation,
} from "./regles";
import {
  ajouterRecommandationPour,
  avancerMissionPour,
  creerCabinetPour,
  creerMissionPour,
  deposerPiecePour,
  modifierCabinetPour,
  noterRencontrePour,
  repondreRecommandationPour,
  urlPiecePour,
} from "./requetes";

export type Resultat = { ok: boolean; message: string; id?: string };

const TYPES_ACCEPTES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/msword",
  "application/vnd.ms-excel",
]);

const texte = (d: FormData, champ: string): string | null => {
  const v = d.get(champ);
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
};

const identifiant = z.uuid("Fiche introuvable.");
const facultatif = (max: number) => z.string().max(max, `${max} caractères au plus.`).nullable();
const jour = z.iso.date("Date invalide.");
const cle = <T extends object>(table: T, message: string) => z.custom<keyof T>((v) => estCle(table, v), message);

function lire<S extends z.ZodType>(schema: S, valeurs: unknown): z.infer<S> {
  const r = schema.safeParse(valeurs);
  if (!r.success) throw new Error(r.error.issues[0].message);
  return r.data;
}

type Acces = Awaited<ReturnType<typeof accesConsultants>>;

async function agir(geste: (a: Acces) => Promise<string | { message: string; id: string }>, { gerer = true } = {}): Promise<Resultat> {
  const a = await accesConsultants();
  if (gerer && !a.acteur.gerer) return { ok: false, message: "Votre rôle ne permet pas de tenir les cabinets consultants." };
  try {
    const r = await geste(a);
    revalidatePath("/consultants", "layout");
    return typeof r === "string" ? { ok: true, message: r } : { ok: true, ...r };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    if (message && !message.startsWith("Failed query") && message.length < 240) return { ok: false, message };
    console.error("Consultants", erreur);
    return { ok: false, message: "L'opération n'a pas abouti. Réessayez." };
  }
}

const schemaCabinet = z.object({
  domaine: cle(DOMAINES, "Choisissez le domaine du cabinet."),
  objet: facultatif(300),
  suiviParUserId: identifiant.nullable(),
  contratReference: facultatif(80),
  contratDebut: jour.nullable(),
  contratFin: jour.nullable(),
  honoraires: z.number("Honoraires illisibles : des chiffres seulement.").int("Honoraires illisibles : des chiffres seulement.").min(0).nullable(),
  periodicite: cle(PERIODICITES, "Périodicité inconnue.").nullable(),
  notes: facultatif(TEXTE_MAX),
});

const lireCabinet = (d: FormData) =>
  lire(schemaCabinet, {
    domaine: texte(d, "domaine"),
    objet: texte(d, "objet"),
    suiviParUserId: texte(d, "suiviParUserId"),
    contratReference: texte(d, "contratReference"),
    contratDebut: texte(d, "contratDebut"),
    contratFin: texte(d, "contratFin"),
    honoraires: montantSaisi(texte(d, "honoraires") ?? ""),
    periodicite: texte(d, "periodicite"),
    notes: texte(d, "notes"),
  });

export async function creerCabinet(d: FormData): Promise<Resultat> {
  return agir(async (a) => {
    const fiche = lire(
      z.object({
        tiersId: identifiant.nullable(),
        nom: facultatif(120),
        telephone: facultatif(40),
        email: z.email("Adresse e-mail invalide.").nullable(),
        ville: facultatif(80),
        contactNom: facultatif(100),
        contactFonction: facultatif(80),
      }),
      Object.fromEntries(["tiersId", "nom", "telephone", "email", "ville", "contactNom", "contactFonction"].map((c) => [c, texte(d, c)])),
    );
    const id = await creerCabinetPour(a.session.organizationId, a.session.userId, { ...lireCabinet(d), ...fiche });
    return { message: "Cabinet enregistré.", id };
  });
}

export async function modifierCabinet(id: string, d: FormData): Promise<Resultat> {
  return agir(async (a) => {
    await modifierCabinetPour(a.session.organizationId, a.session.userId, lire(identifiant, id), lireCabinet(d), d.get("actif") !== "non");
    return "Fiche enregistrée.";
  });
}

export async function creerMission(cabinetId: string, d: FormData): Promise<Resultat> {
  return agir(async (a) => {
    const s = lire(z.object({ objet: z.string("Indiquez l'objet de la mission.").max(200), description: facultatif(TEXTE_MAX), debut: jour.nullable(), echeance: jour.nullable() }), {
      objet: texte(d, "objet"),
      description: texte(d, "description"),
      debut: texte(d, "debut"),
      echeance: texte(d, "echeance"),
    });
    return `Mission ${await creerMissionPour(a.session.organizationId, a.session.userId, lire(identifiant, cabinetId), s)} créée.`;
  });
}

export async function avancerMission(id: string, vers: StatutMission, motif?: string): Promise<Resultat> {
  return agir(async (a) => {
    if (!estCle(STATUTS_MISSION, vers)) throw new Error("Geste inconnu.");
    const numero = await avancerMissionPour(a.session.organizationId, a.session.userId, lire(identifiant, id), vers, motif?.trim().slice(0, 500) || null);
    return `${numero} : ${STATUTS_MISSION[vers].toLowerCase()}.`;
  });
}

export async function noterRencontre(cabinetId: string, d: FormData): Promise<Resultat> {
  return agir(async (a) => {
    const s = lire(
      z.object({ genre: cle(GENRES_RENCONTRE, "Choisissez visite, réunion ou audit."), jour, missionId: identifiant.nullable(), participants: facultatif(300), compteRendu: facultatif(TEXTE_MAX) }),
      { genre: texte(d, "genre"), jour: texte(d, "jour"), missionId: texte(d, "missionId"), participants: texte(d, "participants"), compteRendu: texte(d, "compteRendu") },
    );
    await noterRencontrePour(a.session.organizationId, a.session.userId, lire(identifiant, cabinetId), s);
    return `${GENRES_RENCONTRE[s.genre]} enregistrée.`.replace("Audit enregistrée", "Audit enregistré");
  });
}

export async function deposerPiece(cabinetId: string, d: FormData): Promise<Resultat> {
  return agir(async (a) => {
    const perdu = await resoudreTeleversements(d);
    if (perdu) throw new Error(perdu);
    const fichiers = d.getAll("fichier").filter((f): f is File => f instanceof File && f.size > 0);
    if (fichiers.length === 0) throw new Error("Choisissez le fichier à déposer.");
    const refus = refusTailleFichiers(fichiers);
    if (refus) throw new Error(refus);
    if (fichiers.some((f) => !TYPES_ACCEPTES.has(f.type))) throw new Error("Format non accepté : PDF, image, Word ou Excel.");
    const s = lire(z.object({ genre: cle(GENRES_PIECE, "Choisissez le type de pièce."), nom: facultatif(160), recueLe: jour, missionId: identifiant.nullable() }), {
      genre: texte(d, "genre"),
      nom: texte(d, "nom"),
      recueLe: texte(d, "recueLe"),
      missionId: texte(d, "missionId"),
    });
    for (const [i, f] of fichiers.entries()) {
      const nom = s.nom ? (fichiers.length > 1 ? `${s.nom} (${i + 1})` : s.nom) : f.name.replace(/\.[^.]+$/, "").slice(0, 160);
      await deposerPiecePour(a.session.organizationId, a.session.userId, lire(identifiant, cabinetId), { ...s, nom }, { nom: f.name, typeMime: f.type, contenu: await f.arrayBuffer() });
    }
    return fichiers.length > 1 ? `${fichiers.length} pièces déposées.` : "Pièce déposée.";
  });
}

export async function ouvrirPieceConsultant(id: string): Promise<string | null> {
  const a = await accesConsultants();
  return identifiant.safeParse(id).success ? urlPiecePour(a.session.organizationId, a.acteur, id) : null;
}

export async function ajouterRecommandation(cabinetId: string, d: FormData): Promise<Resultat> {
  return agir(async (a) => {
    const s = lire(
      z.object({
        texte: z.string("Écrivez la recommandation.").max(1000, "1000 caractères au plus."),
        priorite: cle(PRIORITES, "Choisissez la priorité."),
        echeance: jour.nullable(),
        responsableUserId: identifiant.nullable(),
        missionId: identifiant.nullable(),
      }),
      { texte: texte(d, "texte"), priorite: texte(d, "priorite") ?? "normale", echeance: texte(d, "echeance"), responsableUserId: texte(d, "responsableUserId"), missionId: texte(d, "missionId") },
    );
    await ajouterRecommandationPour(a.session.organizationId, a.session.userId, lire(identifiant, cabinetId), s);
    return "Recommandation enregistrée.";
  });
}

/** Ouvert au responsable de la recommandation, même sans droit sur les cabinets. */
export async function repondreRecommandation(id: string, vers: StatutRecommandation, reponse: string): Promise<Resultat> {
  return agir(
    async (a) => {
      if (!estCle(STATUTS_RECOMMANDATION, vers)) throw new Error("Geste inconnu.");
      await repondreRecommandationPour(a.session.organizationId, a.acteur, lire(identifiant, id), vers, String(reponse ?? "").trim().slice(0, 1000) || null);
      return vers === "a_faire" ? "Recommandation rouverte." : `Recommandation ${STATUTS_RECOMMANDATION[vers].toLowerCase()}.`;
    },
    { gerer: false },
  );
}

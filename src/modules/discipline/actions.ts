"use server";

import { revalidatePath } from "next/cache";

import { newId } from "@/lib/ids";
import { moduleOuvert } from "@/lib/modules/garde";
import { cheminDe, deposer, supprimer, urlSignee } from "@/lib/stockage";
import { refusTailleFichier } from "@/lib/taille-fichiers";
import { resoudreTeleversements } from "@/lib/televersements";
import { dateLocale } from "@/lib/reglages";
import { heureValide, instantLocal } from "@/modules/presences/calcul";
import { dateValide } from "@/modules/reglement/regles";

import { accesDiscipline } from "./acces";
import { MODES_EXPLICATIONS, estSanction, type ModeExplications } from "./regles";
import {
  annulerSanctionPour,
  cheminPiecePour,
  classerPour,
  contesterPour,
  demanderExplicationsPour,
  expliquerPour,
  lirePour,
  noterInspectionPour,
  remettrePour,
  repondreRecoursPour,
  retirerPour,
  sanctionnerPour,
  signalerPour,
  type NouvellePiece,
} from "./requetes";

export type Resultat = { ok: boolean; message: string };
type Acces = Awaited<ReturnType<typeof accesDiscipline>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FERME: Resultat = { ok: false, message: "La discipline n'est pas ouverte à votre compte." };
const PIECES_MAX = 6;
const QUAND = dateLocale({ dateStyle: "long", timeStyle: "short" });

const texte = (d: FormData, champ: string) => String(d.get(champ) ?? "").trim();

function jourDe(d: FormData, champ: string, quoi: string): string {
  const v = texte(d, champ);
  if (!dateValide(v)) throw new Error(`${quoi} : indiquez une date.`);
  return v;
}

function lisible(erreur: unknown): string {
  const message = erreur instanceof Error ? erreur.message : "";
  if (message && !message.startsWith("Failed query") && message.length < 240) return message;
  console.error("Discipline", erreur);
  return "L'opération n'a pas abouti. Réessayez.";
}

async function agir(geste: (a: Acces, org: string) => Promise<string>): Promise<Resultat> {
  if (!moduleOuvert("discipline")) return FERME;
  const a = await accesDiscipline();
  if (!a.utiliser) return FERME;
  try {
    const message = await geste(a, a.session.organizationId);
    revalidatePath("/discipline", "layout");
    return { ok: true, message };
  } catch (erreur) {
    return { ok: false, message: lisible(erreur) };
  }
}

const verifie = (id: string) => {
  if (!UUID.test(id)) throw new Error("Dossier introuvable.");
  return id;
};

/** Dépose les pièces, puis écrit ; si l'écriture échoue, les fichiers repartent. */
async function avecPieces<T>(organizationId: string, d: FormData, ecrire: (pieces: NouvellePiece[]) => Promise<T>): Promise<T> {
  const perdu = await resoudreTeleversements(d);
  if (perdu) throw new Error(perdu);
  const fichiers = d.getAll("pieces").filter((f): f is File => f instanceof File && f.size > 0);
  if (fichiers.length > PIECES_MAX) throw new Error(`${PIECES_MAX} pièces au plus.`);
  for (const f of fichiers) {
    const refus = refusTailleFichier(f.name, f.size);
    if (refus) throw new Error(refus);
  }
  const pieces: NouvellePiece[] = [];
  try {
    for (const f of fichiers) {
      const typeMime = f.type || "application/octet-stream";
      const depot = await deposer({ chemin: cheminDe(organizationId, newId(), f.name.split(".").pop() ?? ""), contenu: await f.arrayBuffer(), typeMime });
      if (!depot.ok) throw new Error(depot.raison);
      pieces.push({ nom: f.name, chemin: depot.chemin, typeMime });
    }
    return await ecrire(pieces);
  } catch (erreur) {
    await Promise.all(pieces.map((p) => supprimer(p.chemin).catch(() => false)));
    throw erreur;
  }
}

export async function signaler(d: FormData): Promise<Resultat> {
  return agir(async (a, org) => {
    const saisie = {
      employeeId: verifie(texte(d, "employeeId")),
      categorie: texte(d, "categorie"),
      faitsLe: jourDe(d, "faitsLe", "Date des faits"),
      connuLe: jourDe(d, "connuLe", "Date où l'entreprise les a connus"),
      lieu: texte(d, "lieu"),
      faits: texte(d, "faits"),
      temoins: texte(d, "temoins"),
      sanctionProposee: texte(d, "sanctionProposee"),
    };
    const { numero } = await avecPieces(org, d, (pieces) => signalerPour(org, a.acteur, saisie, pieces));
    return `${numero} transmis à la direction.`;
  });
}

export async function retirer(id: string): Promise<Resultat> {
  return agir(async (a, org) => `${await retirerPour(org, a.acteur, verifie(id))} retiré.`);
}

export async function demanderExplications(id: string): Promise<Resultat> {
  return agir(async (a, org) => `${await demanderExplicationsPour(org, a.acteur, verifie(id))} : demande envoyée. Imprimez-la si la personne n'a pas de compte.`);
}

/** Sans date : la personne accuse réception elle-même. */
export async function remettre(d: FormData): Promise<Resultat> {
  return agir(async (a, org) => {
    const jour = texte(d, "jour");
    const heure = texte(d, "heure");
    if (jour && (!dateValide(jour) || !heureValide(heure))) throw new Error("Indiquez le jour et l'heure de la remise.");
    const fin = await remettrePour(org, a.acteur, verifie(texte(d, "id")), jour ? instantLocal(jour, heure) : null);
    return `Remise notée. Réponse attendue avant le ${QUAND.format(fin)}.`;
  });
}

export async function expliquer(d: FormData): Promise<Resultat> {
  return agir(async (a, org) => {
    const mode = texte(d, "mode") || "application";
    if (!Object.hasOwn(MODES_EXPLICATIONS, mode)) throw new Error("Indiquez si les explications ont été écrites ou orales.");
    const saisie = { mode: mode as ModeExplications, texte: texte(d, "texte"), assistePar: texte(d, "assistePar") };
    const numero = await avecPieces(org, d, (pieces) => expliquerPour(org, a.acteur, verifie(texte(d, "id")), saisie, pieces));
    return `${numero} : explications enregistrées.`;
  });
}

export async function classer(id: string, motif: string): Promise<Resultat> {
  return agir(async (a, org) => `${await classerPour(org, a.acteur, verifie(id), String(motif))} classé sans suite.`);
}

export async function sanctionner(d: FormData): Promise<Resultat> {
  return agir(async (a, org) => {
    const sanction = texte(d, "sanction");
    if (!estSanction(sanction)) throw new Error("Choisissez une sanction.");
    const aPied = sanction === "mise_a_pied_1" || sanction === "mise_a_pied_2";
    const numero = await sanctionnerPour(org, a.acteur, verifie(texte(d, "id")), {
      sanction,
      fauteLourde: d.get("fauteLourde") === "on",
      debut: aPied ? jourDe(d, "debut", "Premier jour") : null,
      fin: aPied ? jourDe(d, "fin", "Dernier jour") : null,
      motifs: texte(d, "motifs"),
    });
    if (aPied) for (const p of ["/presences", "/paie", "/planning"]) revalidatePath(p, "layout");
    return `${numero} : sanction prononcée. Imprimez la notification et remettez-en une copie à l'inspection du travail.`;
  });
}

export async function confirmerLecture(id: string): Promise<Resultat> {
  return agir(async (a, org) => `${await lirePour(org, a.acteur, verifie(id))} : lecture confirmée.`);
}

export async function noterInspection(d: FormData): Promise<Resultat> {
  return agir(async (a, org) => `${await noterInspectionPour(org, a.acteur, verifie(texte(d, "id")), jourDe(d, "jour", "Date de la copie"))} : copie à l'inspection notée.`);
}

export async function contester(id: string, reclamation: string): Promise<Resultat> {
  return agir(async (a, org) => `${await contesterPour(org, a.acteur, verifie(id), String(reclamation))} : réclamation envoyée à la direction.`);
}

export async function repondreRecours(id: string, reponse: string): Promise<Resultat> {
  return agir(async (a, org) => `${await repondreRecoursPour(org, a.acteur, verifie(id), String(reponse))} : réponse envoyée.`);
}

export async function annulerSanction(id: string, motif: string): Promise<Resultat> {
  return agir(async (a, org) => {
    const numero = await annulerSanctionPour(org, a.acteur, verifie(id), String(motif));
    for (const p of ["/presences", "/paie", "/planning"]) revalidatePath(p, "layout");
    return `${numero} : sanction annulée.`;
  });
}

/** URL signée de cinq minutes, demandée au clic. */
export async function ouvrirPieceDiscipline(pieceId: string): Promise<string | null> {
  if (!moduleOuvert("discipline") || !UUID.test(pieceId)) return null;
  const a = await accesDiscipline();
  if (!a.utiliser) return null;
  const chemin = await cheminPiecePour(a.session.organizationId, a.acteur, pieceId);
  return chemin ? urlSignee(chemin) : null;
}

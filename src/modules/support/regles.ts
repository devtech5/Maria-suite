/**
 * Support : les règles, sans base ni React.
 *
 * Un collaborateur signale un problème, propose une idée, donne son avis ou pose une question
 * sur l'APPLICATION (un besoin de matériel va dans « Expression de besoins »).
 * Deux installations selon le cas (`src/env.ts`, `SUPPORT_URL`) :
 *
 *   · reliée à l'éditeur : le retour part chez lui, la réponse en revient ;
 *   · non reliée : l'entreprise y répond elle-même.
 *
 * Ce qui part chez l'éditeur tient dans `RetourTransmis`, et rien d'autre :
 * ni nom, ni adresse, ni donnée d'écran. L'écran le dit avant l'envoi.
 */
import { z } from "zod";

export const NATURES = { probleme: "Problème", idee: "Idée", avis: "Avis", question: "Question" } as const;
export type Nature = keyof typeof NATURES;

export const STATUTS = { nouveau: "Reçu", etudie: "À l'étude", prevu: "Prévu", regle: "Réglé", refuse: "Non retenu" } as const;
export type Statut = keyof typeof STATUTS;

export const TITRE_MAX = 120;
export const DESCRIPTION_MAX = 3000;
export const REPONSE_MAX = 2000;
export const ECRAN_MAX = 80;
/** Retours par échange ; le reste part à l'échange suivant. */
export const LOT_MAX = 50;
export const SUIVIS_MAX = 200;

const cleDe = <T extends object>(o: T) => z.enum(Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]);

const saisie = z.object({
  nature: cleDe(NATURES),
  titre: z.string().trim().min(3, "Résumez votre retour en quelques mots.").max(TITRE_MAX, `Résumé : ${TITRE_MAX} caractères au plus.`),
  description: z.string().trim().min(10, "Décrivez ce qui se passe ou ce que vous attendez.").max(DESCRIPTION_MAX, `Description : ${DESCRIPTION_MAX} caractères au plus.`),
  ecran: z.string().trim().max(ECRAN_MAX),
});
export type SaisieRetour = z.infer<typeof saisie>;

export function lireSaisie(brut: Record<string, unknown>): SaisieRetour {
  const lu = saisie.safeParse(brut);
  if (!lu.success) throw new Error(lu.error.issues[0].path[0] === "nature" ? "Choisissez : problème, idée, avis ou question." : lu.error.issues[0].message);
  return lu.data;
}

/** Une réponse se donne avec un statut ; « Non retenu » demande une explication. */
export function lireReponse(statut: unknown, reponse: unknown): { statut: Statut; reponse: string | null } {
  if (typeof statut !== "string" || !Object.hasOwn(STATUTS, statut)) throw new Error("Choisissez où en est ce retour.");
  const mot = typeof reponse === "string" ? reponse.trim() : "";
  if (mot.length > REPONSE_MAX) throw new Error(`Réponse trop longue (${REPONSE_MAX} caractères au plus).`);
  if (statut === "refuse" && mot.length < 3) throw new Error("Indiquez pourquoi ce retour n'est pas retenu.");
  return { statut: statut as Statut, reponse: mot || null };
}

const version = z.string().max(64);

const retourTransmis = z.object({
  id: z.uuid(),
  numero: z.string().min(1).max(40),
  nature: cleDe(NATURES),
  titre: z.string().min(1).max(TITRE_MAX),
  description: z.string().min(1).max(DESCRIPTION_MAX),
  ecran: z.string().max(ECRAN_MAX).nullable(),
  version: version.nullable(),
  creeLe: z.iso.datetime(),
});
export type RetourTransmis = z.infer<typeof retourTransmis>;

/** Ce qu'une installation cliente envoie. */
export const messageClient = z.object({ version, demandeMiseAJour: z.boolean(), retours: z.array(retourTransmis).max(LOT_MAX) });
export type MessageClient = z.infer<typeof messageClient>;

/** Ce que l'éditeur répond : sa version, les retours reçus, et où en est chacun. */
export const messageEditeur = z.object({
  version,
  recus: z.array(z.uuid()).max(LOT_MAX),
  suivis: z.array(z.object({ id: z.uuid(), statut: cleDe(STATUTS), reponse: z.string().max(REPONSE_MAX).nullable() })).max(SUIVIS_MAX),
});
export type MessageEditeur = z.infer<typeof messageEditeur>;

export function formatNumero(annee: number): { cle: string; prefix: string; padding: number; periode: string } {
  return { cle: "retour_support", prefix: `SUP-${annee}-`, padding: 5, periode: String(annee) };
}

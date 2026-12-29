/**
 * Expression de besoins : les règles, sans base ni React.
 *
 * Un collaborateur remplit UN formulaire (`EB-AAAA-NNNNN`) de plusieurs
 * lignes. Chaque ligne nomme le département qui doit y répondre : l'architecte
 * demande un disque dur à l'Informatique et des ramettes aux Moyens généraux.
 * À l'envoi, chaque ligne entre dans la file de SON département, qui la
 * traite seul. Le formulaire est terminé quand plus aucune ligne n'attend.
 *
 * Accepter un besoin n'engage pas d'argent : l'achat garde son propre circuit
 * (bon de caisse, commande interne, Achats).
 */

export const STATUTS_LIGNE = ["a_traiter", "accepte", "refuse", "fourni", "annule"] as const;
export type StatutLigne = (typeof STATUTS_LIGNE)[number];

export const LIBELLE_STATUT: Record<StatutLigne, string> = {
  a_traiter: "En attente",
  accepte: "Accepté",
  refuse: "Refusé",
  fourni: "Fourni",
  annule: "Annulé",
};

export const URGENCES = { normale: "Normale", haute: "Haute", urgente: "Urgente" } as const;
export type Urgence = keyof typeof URGENCES;

export const LIGNES_MAX = 50;
export const QUANTITE_MAX = 100_000;
export const DESIGNATION_MAX = 200;
export const MOTIF_MAX = 500;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Les gestes du département ; l'annulation appartient au demandeur. */
export const GESTES = ["accepter", "refuser", "fournir"] as const;
export type Geste = (typeof GESTES)[number];

const PASSAGES: Record<Geste, { de: readonly StatutLigne[]; vers: StatutLigne }> = {
  accepter: { de: ["a_traiter"], vers: "accepte" },
  // Un besoin accepté peut encore se refuser : budget non accordé, rupture.
  refuser: { de: ["a_traiter", "accepte"], vers: "refuse" },
  fournir: { de: ["a_traiter", "accepte"], vers: "fourni" },
};

export function gestePermis(geste: Geste, statut: StatutLigne): boolean {
  return PASSAGES[geste].de.includes(statut);
}

export function statutApres(geste: Geste): StatutLigne {
  return PASSAGES[geste].vers;
}

export interface LigneSaisie {
  serviceId: string;
  designation: string;
  quantite: number;
  motif: string;
  urgence: Urgence;
}

/** Nettoie les lignes saisies ; lève un message lisible sur ce qui ne se garde pas. */
export function normaliserLignes(brut: unknown): LigneSaisie[] {
  if (!Array.isArray(brut)) throw new Error("La liste des besoins est illisible.");
  const lignes: LigneSaisie[] = [];
  for (const [i, e] of brut.entries()) {
    if (!e || typeof e !== "object") continue;
    const o = e as Record<string, unknown>;
    const designation = typeof o.designation === "string" ? o.designation.trim() : "";
    const motif = typeof o.motif === "string" ? o.motif.trim() : "";
    // Une ligne ajoutée puis laissée vide ne bloque pas l'envoi.
    if (!designation && !motif) continue;
    const rang = i + 1;
    if (!designation) throw new Error(`Besoin ${rang} : indiquez ce qu'il vous faut.`);
    if (designation.length > DESIGNATION_MAX) throw new Error(`Besoin ${rang} : désignation trop longue (${DESIGNATION_MAX} caractères au plus).`);
    if (motif.length > MOTIF_MAX) throw new Error(`Besoin ${rang} : motif trop long (${MOTIF_MAX} caractères au plus).`);
    if (typeof o.serviceId !== "string" || !UUID.test(o.serviceId)) throw new Error(`Besoin ${rang} : choisissez le département concerné.`);
    const quantite = Number(o.quantite);
    if (!Number.isInteger(quantite) || quantite < 1 || quantite > QUANTITE_MAX) throw new Error(`Besoin ${rang} : quantité invalide.`);
    const urgence = typeof o.urgence === "string" && Object.hasOwn(URGENCES, o.urgence) ? (o.urgence as Urgence) : "normale";
    lignes.push({ serviceId: o.serviceId, designation, quantite, motif, urgence });
  }
  if (lignes.length === 0) throw new Error("Ajoutez au moins un besoin.");
  if (lignes.length > LIGNES_MAX) throw new Error(`Un formulaire compte au plus ${LIGNES_MAX} besoins.`);
  return lignes;
}

export interface ActeurBesoin {
  userId: string;
  estProprietaire: boolean;
  /** Départements de la personne, d'après sa fiche au Personnel. */
  serviceIds: readonly string[];
  superviser: boolean;
}

/**
 * Traite une ligne : un collaborateur du département concerné, ou la
 * supervision. Personne ne répond à sa propre demande, sauf le propriétaire.
 */
export function peutTraiter(a: ActeurBesoin, ligne: { serviceId: string }, demandeurUserId: string): boolean {
  if (a.userId === demandeurUserId && !a.estProprietaire) return false;
  return a.superviser || a.serviceIds.includes(ligne.serviceId);
}

/** Voit un formulaire : son auteur, la supervision, et chaque département sollicité. */
export function voitBesoin(a: ActeurBesoin, demandeurUserId: string, serviceIds: readonly string[]): boolean {
  return a.superviser || a.userId === demandeurUserId || serviceIds.some((s) => a.serviceIds.includes(s));
}

export type Avancement = "en_cours" | "repondu" | "annule";

export const LIBELLE_AVANCEMENT: Record<Avancement, string> = { en_cours: "En cours", repondu: "Tous ont répondu", annule: "Annulé" };

/** Où en est le formulaire : son tour des départements est fini quand plus rien n'attend. */
export function avancement(lignes: readonly { statut: StatutLigne }[]): Avancement {
  if (lignes.some((l) => l.statut === "a_traiter")) return "en_cours";
  return lignes.length > 0 && lignes.every((l) => l.statut === "annule") ? "annule" : "repondu";
}

export function formatNumero(annee: number): { cle: string; prefix: string; padding: number; periode: string } {
  return { cle: "expression_besoin", prefix: `EB-${annee}-`, padding: 5, periode: String(annee) };
}

/** Les lignes d'un formulaire, réunies par département, dans l'ordre de saisie. */
export function parDepartement<L extends { serviceId: string }>(lignes: readonly L[]): { serviceId: string; lignes: L[] }[] {
  const groupes = new Map<string, L[]>();
  for (const l of lignes) groupes.set(l.serviceId, [...(groupes.get(l.serviceId) ?? []), l]);
  return [...groupes].map(([serviceId, ls]) => ({ serviceId, lignes: ls }));
}

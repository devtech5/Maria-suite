/**
 * Personnel : règles pures, sans base ni React.
 */
import { reglages } from "../../lib/reglages";
import { parametre } from "@/lib/parametres";

/**
 * Matricule d'un collaborateur : MG-2601-007.
 *
 *   MG    — préfixe de l'entreprise (« Entreprise ») ;
 *   2601  — année et mois d'entrée (janvier 2026) ;
 *   007   — rang dans l'effectif : septième collaborateur enregistré.
 *
 * Le rang suit l'ordre d'enregistrement et ne se réutilise jamais : un départ
 * ne libère pas son numéro, sans quoi deux personnes porteraient le même
 * rang sur des papiers d'époques différentes. La date d'embauche ne se
 * modifie pas après coup, le matricule reste donc vrai.
 */
const prefixe = () => reglages().prefixeMatricule;

/** Trois chiffres de rang ; au-delà de 999, le rang s'allonge sans se tronquer. */
const CHIFFRES_RANG = 3;

export function formaterMatricule(debut: string, rang: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(debut)) throw new Error("Date d'embauche illisible.");
  if (!Number.isInteger(rang) || rang < 1) throw new Error("Rang dans l'effectif invalide.");
  const aamm = debut.slice(2, 4) + debut.slice(5, 7);
  return `${prefixe()}-${aamm}-${String(rang).padStart(CHIFFRES_RANG, "0")}`;
}

/** Ce qu'un matricule dit de son porteur, ou nul s'il n'est pas au format. */
export function lireMatricule(matricule: string): { annee: number; mois: number; rang: number } | null {
  const m = new RegExp(`^${prefixe()}-(\\d{2})(\\d{2})-(\\d{${CHIFFRES_RANG},})$`).exec(matricule);
  if (!m) return null;
  const mois = Number(m[2]);
  if (mois < 1 || mois > 12) return null;
  return { annee: 2000 + Number(m[1]), mois, rang: Number(m[3]) };
}

/** Durée proposée pour une période d'essai, en mois. */
export const moisEssai = (): number => parametre("essaiMois");

/**
 * Dernier jour d'une période d'essai de `mois` mois : la veille du même
 * quantième, `mois` mois plus tard. Entrée le 5 janvier, fin le 4 avril.
 * Quand ce quantième n'existe pas (entrée le 31 janvier, pas de 31 avril),
 * la période court jusqu'au dernier jour du mois : le 30 avril.
 */
export function finEssai(debut: string, mois: number = moisEssai()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(debut);
  if (!m) throw new Error("Date d'embauche illisible.");
  const [annee, moisDebut, jour] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const total = moisDebut - 1 + mois;
  const anneeFin = annee + Math.floor(total / 12);
  const moisFin = (total % 12) + 1;
  const dernierDuMois = new Date(Date.UTC(anneeFin, moisFin, 0)).getUTCDate();
  const fin =
    jour > dernierDuMois
      ? new Date(Date.UTC(anneeFin, moisFin - 1, dernierDuMois))
      : new Date(Date.UTC(anneeFin, moisFin - 1, jour - 1));
  return fin.toISOString().slice(0, 10);
}

/** Plafond d'une durée saisie en mois : au-delà, ce n'est plus un contrat à terme. */
export const DUREE_CONTRAT_MAX_MOIS = 60;

/**
 * Terme d'un contrat à durée déterminée de `mois` mois : même règle que la
 * période d'essai. Un CDD de 12 mois entré le 5 janvier 2026 finit le
 * 4 janvier 2027.
 */
export function termeApresDuree(debut: string, mois: number): string {
  if (!Number.isInteger(mois) || mois < 1 || mois > DUREE_CONTRAT_MAX_MOIS) {
    throw new Error(`Une durée de contrat va de 1 à ${DUREE_CONTRAT_MAX_MOIS} mois.`);
  }
  return finEssai(debut, mois);
}

/** Durées proposées en un clic pour un CDD. */
export const DUREES_CDD_MOIS = [3, 6, 12, 24] as const;

/**
 * Durée d'un contrat en mois entiers, si son terme tombe exactement sur une
 * durée en mois depuis l'entrée ; nulle sinon (terme saisi à la main).
 */
export function dureeEnMois(debut: string, fin: string): number | null {
  for (let mois = 1; mois <= DUREE_CONTRAT_MAX_MOIS; mois++) {
    const terme = finEssai(debut, mois);
    if (terme === fin) return mois;
    if (terme > fin) return null;
  }
  return null;
}

/** Durée lisible : « 6 mois », « 1 an », « 2 ans », ou en jours pour un terme hors mois entiers. */
export function libelleDuree(debut: string, fin: string): string {
  const mois = dureeEnMois(debut, fin);
  if (mois !== null) {
    if (mois % 12 === 0) return mois === 12 ? "1 an" : `${mois / 12} ans`;
    return `${mois} mois`;
  }
  const jours = Math.round((Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${debut}T00:00:00Z`)) / 86_400_000) + 1;
  return `${jours} jour${jours > 1 ? "s" : ""}`;
}

/** Civilité imprimée devant le nom. La clé est stockée, le libellé affiché. */
export const CIVILITES = {
  M: "M.",
  Mme: "Mme",
  Mlle: "Mlle",
} as const;
export type Civilite = keyof typeof CIVILITES;

export function civiliteConnue(valeur: string): valeur is Civilite {
  return valeur in CIVILITES;
}

/** Sexe déduit d'une civilité, pour préremplir le champ voisin. */
export function sexeDeCivilite(civilite: string): "F" | "M" | null {
  if (civilite === "M") return "M";
  if (civilite === "Mme" || civilite === "Mlle") return "F";
  return null;
}

/** Mode de versement du salaire. */
export const PAIEMENTS_SALAIRE = {
  virement: "Virement bancaire",
  mobile_money: "Mobile Money",
  especes: "Espèces",
  cheque: "Chèque",
} as const;
export type PaiementSalaire = keyof typeof PAIEMENTS_SALAIRE;

export function paiementSalaireConnu(valeur: string): valeur is PaiementSalaire {
  return valeur in PAIEMENTS_SALAIRE;
}

/**
 * Nom complet tel qu'il s'écrit sur la fiche : le nom de famille, puis les
 * prénoms — « KOUASSI Yao Bernard ». Espaces superflus retirés ; sans prénoms,
 * le nom seul.
 */
export function nomComplet(nom: string, prenoms?: string | null): string {
  return [nom, prenoms ?? ""].map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean).join(" ");
}

/**
 * Lien entre le collaborateur et la personne à prévenir. Une liste plutôt qu'un
 * texte libre : « épouse », « Epouse » et « femme » ne doivent pas faire
 * trois réponses dans un registre du personnel.
 */
export const LIENS_URGENCE = {
  epoux: "Époux",
  epouse: "Épouse",
  conjoint: "Conjoint ou conjointe",
  pere: "Père",
  mere: "Mère",
  fils: "Fils",
  fille: "Fille",
  frere: "Frère",
  soeur: "Sœur",
  oncle: "Oncle",
  tante: "Tante",
  cousin: "Cousin",
  cousine: "Cousine",
  tuteur: "Tuteur ou tutrice",
  ami: "Ami",
  amie: "Amie",
  autre: "Autre",
} as const;

export type LienUrgence = keyof typeof LIENS_URGENCE;

export function lienUrgenceConnu(valeur: string): valeur is LienUrgence {
  return valeur in LIENS_URGENCE;
}

/**
 * Ancienneté entre l'entrée et un jour donné, en années et mois révolus.
 *
 * Un mois est révolu quand le quantième d'entrée est atteint : entré le 31
 * janvier, on compte un mois le 28 février (dernier jour du mois). Nulle
 * avant l'entrée, pour une date d'embauche encore à venir.
 */
export function anciennete(debut: string, jour: string): { annees: number; mois: number } | null {
  const lire = (iso: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) throw new Error("Date illisible.");
    return { a: Number(m[1]), m: Number(m[2]), j: Number(m[3]) };
  };
  const d = lire(debut);
  const f = lire(jour);
  if (jour < debut) return null;
  let mois = (f.a - d.a) * 12 + (f.m - d.m);
  const dernierJour = new Date(Date.UTC(f.a, f.m, 0)).getUTCDate();
  if (f.j < Math.min(d.j, dernierJour)) mois -= 1;
  return { annees: Math.floor(mois / 12), mois: mois % 12 };
}

/** « 2 ans et 3 mois », « 5 mois », « moins d'un mois ». */
export function libelleAnciennete(duree: { annees: number; mois: number } | null): string {
  if (!duree) return "Entrée à venir";
  const { annees, mois } = duree;
  const a = annees > 0 ? `${annees} an${annees > 1 ? "s" : ""}` : "";
  const m = mois > 0 ? `${mois} mois` : "";
  if (a && m) return `${a} et ${m}`;
  return a || m || "Moins d'un mois";
}

/**
 * Vrai si placer `superieurId` au-dessus de `employeeId` ferait une boucle :
 * le collaborateur deviendrait, par la chaîne, le supérieur de son supérieur.
 *
 * `superieurDe` donne le supérieur actuel de chaque collaborateur. La remontée
 * s'arrête au sommet ; une chaîne déjà bouclée en base (qui ne devrait pas
 * exister) est traitée comme une boucle plutôt que de tourner sans fin.
 */
export function formeUneBoucle(employeeId: string, superieurId: string | null, superieurDe: Map<string, string | null>): boolean {
  const vus = new Set<string>();
  for (let courant = superieurId; courant; courant = superieurDe.get(courant) ?? null) {
    if (courant === employeeId || vus.has(courant)) return true;
    vus.add(courant);
  }
  return false;
}

/** État du contrat d'un collaborateur, vu depuis l'écran Contrats. */
export type EtatContratSalarie = "a_venir" | "en_cours" | "a_echeance" | "echu" | "sorti";

export const ETATS_CONTRAT_SALARIE: Record<EtatContratSalarie, string> = {
  a_venir: "À venir",
  en_cours: "En cours",
  a_echeance: "À échéance",
  echu: "Échu",
  sorti: "Sorti",
};

/** Jours d'avance avec lesquels un terme de contrat s'annonce : de quoi renouveler ou préparer le départ. */
export const alerteTermeJours = (): number => parametre("termeContratJours");

function joursEntre(de: string, a: string): number {
  return Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);
}

/**
 * Où en est un contrat de travail un jour donné.
 *
 * Un CDI n'a pas de terme : il est en cours tant que le collaborateur est en poste.
 * Un CDD, un stage ou un essai l'est jusqu'à son terme, annoncé
 * `alerteTermeJours` à l'avance ; passé ce terme sans sortie enregistrée,
 * il est échu — un collaborateur qui travaille sur un contrat expiré, c'est un CDI
 * de fait, et l'écran doit le montrer.
 */
export function etatContratSalarie(
  c: { debut: string; fin: string | null; actif: boolean },
  aujourdhui: string,
): { etat: EtatContratSalarie; jours: number | null } {
  if (!c.actif) return { etat: "sorti", jours: null };
  if (c.debut > aujourdhui) return { etat: "a_venir", jours: joursEntre(aujourdhui, c.debut) };
  if (!c.fin) return { etat: "en_cours", jours: null };
  const restant = joursEntre(aujourdhui, c.fin);
  if (restant < 0) return { etat: "echu", jours: restant };
  if (restant <= alerteTermeJours()) return { etat: "a_echeance", jours: restant };
  return { etat: "en_cours", jours: restant };
}

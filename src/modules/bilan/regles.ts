import { fmtDateIso } from "@/lib/format";
import { montantSigneSaisi } from "@/lib/saisie-montant";
import { ajouterJours } from "@/modules/presences/calcul";

/**
 * Bilan général de l'entreprise : règles pures, sans base ni React.
 *
 * Demande de la direction (29 décembre 2026) : une vue d'ensemble pour la PDG
 * et ses associés, secteur par secteur, sur l'exercice en cours ou un exercice
 * passé, comparée au point précédent. Ce n'est PAS le bilan comptable (actif
 * et passif), qui reste dans Comptabilité › États financiers.
 *
 * La règle qui prime : un écart ne s'affiche que s'il compare deux périodes
 * entièrement connues. L'application a été remise à zéro le 10 décembre 2026 ;
 * « + 900 % » contre trois semaines de données tromperait la direction.
 */

// -------------------------------------------------------------- périodes

export const DECOUPAGES = {
  annee: { libelle: "Année", court: "", debut: 1, fin: 12 },
  s1: { libelle: "1er semestre", court: "S1", debut: 1, fin: 6 },
  s2: { libelle: "2e semestre", court: "S2", debut: 7, fin: 12 },
  t1: { libelle: "1er trimestre", court: "T1", debut: 1, fin: 3 },
  t2: { libelle: "2e trimestre", court: "T2", debut: 4, fin: 6 },
  t3: { libelle: "3e trimestre", court: "T3", debut: 7, fin: 9 },
  t4: { libelle: "4e trimestre", court: "T4", debut: 10, fin: 12 },
} as const;
export type Decoupage = keyof typeof DECOUPAGES;
export const ORDRE_DECOUPAGES = Object.keys(DECOUPAGES) as Decoupage[];

/** « an » : la même période un an avant ; « avant » : la période juste avant. */
export type Repere = "an" | "avant";

export interface Choix {
  exercice: number;
  decoupage: Decoupage;
  repere: Repere;
}

export interface Periode {
  exercice: number;
  decoupage: Decoupage;
  du: string;
  /** Dernier jour compté : la fin de la période, ou aujourd'hui si elle court encore. */
  au: string;
  /** Dernier jour de la période entière. */
  fin: string;
  enCours: boolean;
  libelle: string;
  court: string;
}

const deux = (n: number) => String(n).padStart(2, "0");
const finDuMois = (annee: number, mois: number) => new Date(Date.UTC(annee, mois, 0)).toISOString().slice(0, 10);
const joursEntre = (du: string, au: string) => Math.round((Date.parse(au) - Date.parse(du)) / 86_400_000);

export const EXERCICE_MIN = 2020;

export function lireChoix(brut: { exercice?: unknown; periode?: unknown; repere?: unknown }, aujourdhui: string): Choix {
  const annee = Number(aujourdhui.slice(0, 4));
  const exercice = Number(brut.exercice);
  const choisi = Number.isInteger(exercice) && exercice >= EXERCICE_MIN && exercice <= annee ? exercice : annee;
  const voulu = typeof brut.periode === "string" && Object.hasOwn(DECOUPAGES, brut.periode) ? (brut.periode as Decoupage) : "annee";
  const decoupage = commencee(choisi, voulu, aujourdhui) ? voulu : "annee";
  return { exercice: choisi, decoupage, repere: decoupage !== "annee" && brut.repere === "avant" ? "avant" : "an" };
}

/** Une période qui n'a pas commencé n'a pas de point à faire. */
export const commencee = (exercice: number, d: Decoupage, aujourdhui: string): boolean => `${exercice}-${deux(DECOUPAGES[d].debut)}-01` <= aujourdhui;

export function periode(exercice: number, decoupage: Decoupage, aujourdhui: string): Periode {
  const d = DECOUPAGES[decoupage];
  const fin = finDuMois(exercice, d.fin);
  const enCours = aujourdhui < fin;
  return {
    exercice,
    decoupage,
    du: `${exercice}-${deux(d.debut)}-01`,
    au: enCours ? aujourdhui : fin,
    fin,
    enCours,
    libelle: decoupage === "annee" ? `Exercice ${exercice}` : `${d.libelle} ${exercice}`,
    court: `${d.court} ${exercice}`.trim(),
  };
}

const PRECEDENT: Record<Decoupage, [Decoupage, number]> = {
  annee: ["annee", -1],
  s1: ["s2", -1],
  s2: ["s1", 0],
  t1: ["t4", -1],
  t2: ["t1", 0],
  t3: ["t2", 0],
  t4: ["t3", 0],
};

/**
 * Le point précédent. Une période en cours se compare au même nombre de jours
 * écoulés, jamais à une période entière.
 */
export function pointPrecedent(p: Periode, repere: Repere): Periode {
  const [decoupage, ecart] = repere === "an" ? ([p.decoupage, -1] as const) : PRECEDENT[p.decoupage];
  const entiere = periode(p.exercice + ecart, decoupage, "9999-12-31");
  if (!p.enCours) return entiere;
  const memeJour = ajouterJours(entiere.du, joursEntre(p.du, p.au));
  // Un an avant, le même jour du calendrier ; un 29 février s'arrête au 28.
  const unAnAvant = p.au.slice(5) === "02-29" ? `${entiere.exercice}-02-28` : `${entiere.exercice}${p.au.slice(4)}`;
  const au = repere === "an" ? unAnAvant : memeJour < entiere.fin ? memeJour : entiere.fin;
  return { ...entiere, au };
}

/** Les mois d'une période, jusqu'au dernier jour compté. */
export function moisDe(p: Periode): string[] {
  const liste: string[] = [];
  for (let m = Number(p.du.slice(5, 7)); m <= Number(p.au.slice(5, 7)); m++) liste.push(`${p.exercice}-${deux(m)}`);
  return liste;
}

export const enClair = (p: Periode): string => `du ${fmtDateIso(p.du)} au ${fmtDateIso(p.au)}`;

/** Ce que l'application sait d'une période, selon le jour où ses données commencent. */
export type Couverture = "complete" | "partielle" | "aucune";

export function couverture(p: Pick<Periode, "du" | "au">, debutDonnees: string): Couverture {
  if (p.au < debutDonnees) return "aucune";
  return p.du < debutDonnees ? "partielle" : "complete";
}

// ------------------------------------------------------------ indicateurs

export const SECTEURS = {
  realisations: "Réalisations et chantiers",
  finances: "Finances",
  clients: "Clients et commerce",
  equipe: "Équipe",
  organisation: "Moyens et organisation",
} as const;
export type Secteur = keyof typeof SECTEURS;
export const ORDRE_SECTEURS = Object.keys(SECTEURS) as Secteur[];

interface DefinitionIndicateur {
  secteur: Secteur;
  libelle: string;
  /** Un taux est un pour cent entier ; un montant, des francs entiers. */
  unite: "montant" | "nombre" | "taux";
  /** Un flux s'additionne sur la période ; une photo se lit à son dernier jour. */
  nature: "flux" | "photo";
  /** Le sens qui est une bonne nouvelle ; nul : le chiffre informe, il ne se juge pas. */
  bon: "hausse" | "baisse" | null;
  detail?: string;
}

export const INDICATEURS_BILAN = {
  projets_livres: { secteur: "realisations", libelle: "Projets livrés", unite: "nombre", nature: "flux", bon: "hausse" },
  projets_demarres: { secteur: "realisations", libelle: "Projets démarrés", unite: "nombre", nature: "flux", bon: "hausse" },
  travaux_executes: { secteur: "realisations", libelle: "Travaux exécutés HT", unite: "montant", nature: "flux", bon: "hausse", detail: "d'après les situations de travaux" },
  projets_en_cours: { secteur: "realisations", libelle: "Projets en cours", unite: "nombre", nature: "photo", bon: null },
  projets_en_retard: { secteur: "realisations", libelle: "Projets en retard", unite: "nombre", nature: "photo", bon: "baisse", detail: "fin prévue dépassée" },
  marge_chantiers: { secteur: "realisations", libelle: "Marge des chantiers", unite: "taux", nature: "photo", bon: "hausse", detail: "cumul depuis le début des chantiers" },

  chiffre_affaires: { secteur: "finances", libelle: "Chiffre d'affaires HT", unite: "montant", nature: "flux", bon: "hausse", detail: "factures émises" },
  encaissements: { secteur: "finances", libelle: "Encaissements clients", unite: "montant", nature: "flux", bon: "hausse" },
  charges: { secteur: "finances", libelle: "Charges", unite: "montant", nature: "flux", bon: null, detail: "à lire avec le chiffre d'affaires" },
  resultat: { secteur: "finances", libelle: "Résultat", unite: "montant", nature: "flux", bon: "hausse", detail: "produits moins charges, d'après les écritures" },
  tresorerie: { secteur: "finances", libelle: "Trésorerie", unite: "montant", nature: "photo", bon: "hausse" },
  creances: { secteur: "finances", libelle: "Créances clients", unite: "montant", nature: "photo", bon: "baisse", detail: "ce que les clients doivent encore" },
  dettes: { secteur: "finances", libelle: "Dettes fournisseurs", unite: "montant", nature: "photo", bon: "baisse" },

  clients_factures: { secteur: "clients", libelle: "Clients facturés", unite: "nombre", nature: "flux", bon: "hausse" },
  nouveaux_clients: { secteur: "clients", libelle: "Nouveaux clients", unite: "nombre", nature: "flux", bon: "hausse" },
  devis_emis: { secteur: "clients", libelle: "Devis émis", unite: "nombre", nature: "flux", bon: "hausse" },
  transformation: { secteur: "clients", libelle: "Devis transformés", unite: "taux", nature: "flux", bon: "hausse", detail: "part des devis émis qui sont acceptés" },
  affaires_gagnees: { secteur: "clients", libelle: "Affaires gagnées", unite: "nombre", nature: "flux", bon: "hausse" },
  montant_gagne: { secteur: "clients", libelle: "Montant des affaires gagnées", unite: "montant", nature: "flux", bon: "hausse" },
  affaires_perdues: { secteur: "clients", libelle: "Affaires perdues", unite: "nombre", nature: "flux", bon: "baisse" },

  effectif: { secteur: "equipe", libelle: "Effectif", unite: "nombre", nature: "photo", bon: null },
  arrivees: { secteur: "equipe", libelle: "Arrivées", unite: "nombre", nature: "flux", bon: null },
  departs: { secteur: "equipe", libelle: "Départs", unite: "nombre", nature: "flux", bon: "baisse" },
  masse_salariale: { secteur: "equipe", libelle: "Masse salariale", unite: "montant", nature: "flux", bon: null, detail: "coût total des paies validées" },
  taches_faites: { secteur: "equipe", libelle: "Tâches terminées", unite: "nombre", nature: "flux", bon: "hausse" },
  taches_a_temps: { secteur: "equipe", libelle: "Tâches finies à temps", unite: "taux", nature: "flux", bon: "hausse" },

  achats: { secteur: "organisation", libelle: "Achats aux fournisseurs HT", unite: "montant", nature: "flux", bon: null },
  carburant: { secteur: "organisation", libelle: "Carburant", unite: "montant", nature: "flux", bon: "baisse" },
  missions: { secteur: "organisation", libelle: "Missions terminées", unite: "nombre", nature: "flux", bon: "hausse" },
  besoins_fournis: { secteur: "organisation", libelle: "Besoins internes satisfaits", unite: "taux", nature: "flux", bon: "hausse", detail: "part des besoins exprimés" },
  visiteurs: { secteur: "organisation", libelle: "Visiteurs reçus", unite: "nombre", nature: "flux", bon: null },
  courriers: { secteur: "organisation", libelle: "Courriers et colis reçus", unite: "nombre", nature: "flux", bon: null },
  proces_verbaux: { secteur: "organisation", libelle: "Procès-verbaux publiés", unite: "nombre", nature: "flux", bon: null },
} as const satisfies Record<string, DefinitionIndicateur>;

export type CleBilan = keyof typeof INDICATEURS_BILAN;
export const CLES_BILAN = Object.keys(INDICATEURS_BILAN) as CleBilan[];
export const definition = (cle: CleBilan): DefinitionIndicateur => INDICATEURS_BILAN[cle];

/** Les six chiffres de tête. */
export const CHIFFRES_DE_TETE = ["chiffre_affaires", "resultat", "tresorerie", "projets_livres", "clients_factures", "effectif"] as const satisfies readonly CleBilan[];

/** Une valeur nulle n'a pas pu être lue, ou n'a pas de sens (un taux sans base). */
export type Mesures = Record<CleBilan, number | null>;

/** Part entière en pour cent ; nulle sans base. */
export const pourCent = (partie: number, total: number): number | null => (total > 0 ? Math.round((partie * 100) / total) : null);

// ------------------------------------------------------------ comparaison

export type Sens = "mieux" | "moins_bien" | "stable" | "neutre";

export interface Comparaison {
  cle: CleBilan;
  valeur: number | null;
  avant: number | null;
  /** Ce qui permet, ou non, de juger. */
  etat: "compare" | "partiel" | "absent" | "part";
  /** Le point précédent vient d'une saisie de la direction, pas des modules. */
  saisi: boolean;
  /** Valeur moins point précédent ; en points pour un taux. Nul sans comparaison. */
  ecart: number | null;
  /** Écart en pour cent du point précédent ; nul pour un taux, ou parti de zéro. */
  pourcent: number | null;
  sens: Sens | null;
  /** Exercice en cours face à une année entière saisie : la part déjà atteinte, en pour cent. */
  atteint: number | null;
}

/** En deçà, un montant est stable : un centième d'écart n'est pas une tendance. */
export const SEUIL_STABLE = 2;

function juger(cle: CleBilan, ecart: number, pourcent: number | null): Sens {
  const d = definition(cle);
  if (ecart === 0 || (d.unite === "montant" && pourcent !== null && Math.abs(pourcent) < SEUIL_STABLE)) return "stable";
  if (d.bon === null) return "neutre";
  return ecart > 0 === (d.bon === "hausse") ? "mieux" : "moins_bien";
}

export interface EntreeComparaison {
  valeur: number | null;
  avant: number | null;
  couverture: Couverture;
  /** Année précédente saisie par la direction, quand les modules ne la portent pas en entier. */
  saisie: number | null;
  /** La période regardée court encore. */
  enCours: boolean;
}

export function comparer(cle: CleBilan, e: EntreeComparaison): Comparaison {
  const d = definition(cle);
  const base = { cle, valeur: e.valeur, saisi: false, ecart: null, pourcent: null, sens: null, atteint: null };
  const reprise = e.couverture !== "complete" && e.saisie !== null;
  const avant = reprise ? e.saisie : e.avant;
  if (!reprise && e.couverture !== "complete") {
    // Un zéro sur une période inconnue n'est pas un chiffre.
    const connu = avant !== null && avant !== 0;
    return { ...base, avant: connu ? avant : null, etat: connu ? "partiel" : "absent" };
  }
  if (avant === null || e.valeur === null) return { ...base, avant, saisi: reprise, etat: "absent" };
  if (reprise && e.enCours && d.nature === "flux" && d.unite !== "taux") {
    return { ...base, avant, saisi: true, etat: "part", atteint: pourCent(e.valeur, avant) };
  }
  const ecart = e.valeur - avant;
  const pourcent = d.unite === "taux" || avant === 0 ? null : Math.round((ecart * 100) / Math.abs(avant));
  return { ...base, avant, saisi: reprise, etat: "compare", ecart, pourcent, sens: juger(cle, ecart, pourcent) };
}

/** Sous ce nombre de chiffres comparés, l'entreprise entière n'a pas de tendance. */
export const MINIMUM_TENDANCE = 6;

export type Tendance = "progres" | "contraste" | "stable" | "recul" | "inconnue";
export const LIBELLE_TENDANCE: Record<Tendance, string> = {
  progres: "En progrès",
  contraste: "Contrasté",
  stable: "Stable",
  recul: "En recul",
  inconnue: "Pas de comparaison",
};

export interface Bulletin {
  mieux: number;
  stable: number;
  moins: number;
  tendance: Tendance;
}

/**
 * La tendance compte les chiffres qui se jugent, chacun pour un. Il faut deux
 * fois plus de bonnes nouvelles que de mauvaises pour dire « en progrès ». Un
 * chiffre resté à zéro ne compte pas : rien ne s'est passé, rien n'est stable.
 */
export function bulletin(liste: readonly Comparaison[], minimum = 1): Bulletin {
  const juges = liste.filter((c) => c.sens !== null && definition(c.cle).bon !== null && !(c.valeur === 0 && c.avant === 0));
  const n = (s: Sens) => juges.filter((c) => c.sens === s).length;
  const [mieux, stable, moins] = [n("mieux"), n("stable"), n("moins_bien")];
  const tendance: Tendance = juges.length < minimum ? "inconnue" : mieux + moins === 0 ? "stable" : mieux >= 2 * moins ? "progres" : moins >= 2 * mieux ? "recul" : "contraste";
  return { mieux, stable, moins, tendance };
}

/** Les évolutions les plus fortes d'un sens. Un départ de zéro passe devant : rien ne le mesure. */
export function plusFortes(liste: readonly Comparaison[], sens: "mieux" | "moins_bien", max = 5): Comparaison[] {
  const poids = (c: Comparaison) => (c.pourcent !== null ? Math.abs(c.pourcent) : definition(c.cle).unite === "taux" ? Math.abs(c.ecart ?? 0) : Number.MAX_SAFE_INTEGER);
  return liste
    .filter((c) => c.sens === sens)
    .sort((a, b) => poids(b) - poids(a))
    .slice(0, max);
}

// ------------------------------------------------- chiffres saisis à la main

export const VALEUR_MAX = 1_000_000_000_000;
export type Saisies = Partial<Record<CleBilan, number>>;

/** Lit les chiffres d'un exercice saisis par la direction. Une case vide n'est pas un zéro. */
export function lireSaisies(champs: (cle: CleBilan) => unknown): Saisies {
  const valeurs: Saisies = {};
  for (const cle of CLES_BILAN) {
    const texte = String(champs(cle) ?? "").replace(/[\s\u202f\u00a0]/g, "").replace("−", "-");
    if (texte === "") continue;
    const d = definition(cle);
    const n = d.unite === "montant" ? (montantSigneSaisi(texte) ?? NaN) : /^-?\d+$/.test(texte) ? Number(texte) : NaN;
    const negatifAdmis = cle === "resultat" || cle === "tresorerie" || cle === "marge_chantiers";
    if (!Number.isSafeInteger(n) || Math.abs(n) > VALEUR_MAX || (n < 0 && !negatifAdmis) || (d.unite === "taux" && Math.abs(n) > 100)) {
      throw new Error(`« ${d.libelle} » : ${d.unite === "taux" ? "un pour cent entier, 100 au plus" : "un nombre entier, sans virgule"}.`);
    }
    valeurs[cle] = n;
  }
  return valeurs;
}

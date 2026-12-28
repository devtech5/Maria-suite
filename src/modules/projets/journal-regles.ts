/**
 * Règles pures du journal de chantier et du pointage arrivée/départ. Aucune
 * dépendance serveur : le navigateur les lit aussi, et les tests les couvrent.
 */

export const METEOS = ["ensoleille", "nuageux", "pluie", "orage", "vent"] as const;
export type Meteo = (typeof METEOS)[number];
export const LIBELLE_METEO: Record<Meteo, string> = {
  ensoleille: "Ensoleillé",
  nuageux: "Nuageux",
  pluie: "Pluie",
  orage: "Orage",
  vent: "Vent fort",
};
export const estMeteo = (v: unknown): v is Meteo => typeof v === "string" && (METEOS as readonly string[]).includes(v);

/**
 * Les deux fiches papier du pôle BTP, tenues à part, chacune une fois par
 * chantier et par jour : la fiche journalière de suivi des travaux
 * (tableaux : personnel, matériaux, matériels, quantités exécutées) et le
 * journal de chantier (rubriques : moyens, travaux, contrôles, incidents).
 */
export const MODELES_FICHE = ["suivi", "journal"] as const;
export type ModeleFiche = (typeof MODELES_FICHE)[number];
/** `segment` : la fin de l'adresse, `/projets/<id>/<segment>` et `/projets/<segment>`. */
export const FICHES: Record<ModeleFiche, { titre: string; nom: string; segment: string }> = {
  suivi: { titre: "Suivi des travaux", nom: "fiche de suivi", segment: "suivi" },
  journal: { titre: "Journal de chantier", nom: "journal", segment: "journal" },
};
export const estModeleFiche = (v: unknown): v is ModeleFiche => typeof v === "string" && (MODELES_FICHE as readonly string[]).includes(v);

export const STATUTS_JOURNAL = ["brouillon", "soumis", "valide", "a_reprendre"] as const;
export type StatutJournal = (typeof STATUTS_JOURNAL)[number];
export const LIBELLE_STATUT_JOURNAL: Record<StatutJournal, string> = {
  brouillon: "Brouillon",
  soumis: "À valider",
  valide: "Validé",
  a_reprendre: "À reprendre",
};

/** Une page validée ne se modifie plus ; les autres, oui (le rédacteur reprend ce qu'on lui renvoie). */
export const journalModifiable = (statut: StatutJournal): boolean => statut !== "valide";

/**
 * Décision du conducteur de travaux sur une page soumise : la valider, ou la
 * renvoyer avec un motif. Rend le refus, ou `null` si la décision est permise.
 */
export function refusDecisionJournal(statut: StatutJournal, decision: string, commentaire: string): string | null {
  if (decision !== "valide" && decision !== "a_reprendre") return "Décision inconnue.";
  if (statut === "valide") return "Cette page est déjà validée.";
  if (statut === "brouillon") return "La page n'a pas encore été soumise.";
  if (decision === "a_reprendre" && commentaire.trim().length < 3) return "Dites ce qu'il faut reprendre.";
  return null;
}

// ------------------------------------------------------------- matériel

export const SENS_MATERIEL = ["livre", "consomme"] as const;
export type SensMateriel = (typeof SENS_MATERIEL)[number];
export const LIBELLE_SENS_MATERIEL: Record<SensMateriel, string> = { livre: "Livré", consomme: "Consommé" };

/** Ligne de matériel ou de matériaux : quantité en millièmes, comme partout. */
export interface LigneMateriel {
  sens: SensMateriel;
  designation: string;
  quantite: number;
  unite: string;
  /** Bon de livraison, fournisseur : facultatif. */
  reference?: string | null;
  /** État à la réception, ouvrage ou zone servis, observation : colonnes de la fiche papier. */
  etat?: string | null;
  affectation?: string | null;
  observation?: string | null;
}

export const MATERIELS_MAX = 40;

/**
 * Lit une quantité saisie (« 12 », « 2,5 », « 1 250,75 ») en millièmes.
 * Rend `null` si la saisie n'est pas un nombre positif à trois décimales au plus.
 */
export function lireQuantiteSaisie(saisie: string): number | null {
  const brut = saisie.replace(/[\s  ]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,3})?$/.test(brut)) return null;
  const [entier, decimales = ""] = brut.split(".");
  const valeur = Number(entier) * 1000 + Number(decimales.padEnd(3, "0"));
  return Number.isSafeInteger(valeur) && valeur > 0 ? valeur : null;
}

/** Affiche des millièmes : 2500 → « 2,5 ». */
export function afficherQuantite(milliemes: number): string {
  const entier = Math.trunc(milliemes / 1000);
  const reste = Math.abs(milliemes % 1000);
  const dec = reste ? `,${String(reste).padStart(3, "0").replace(/0+$/, "")}` : "";
  return `${new Intl.NumberFormat("fr-FR").format(entier)}${dec}`;
}

/**
 * Lit les lignes de matériel d'un formulaire : des tableaux parallèles
 * `materielSens`, `materielDesignation`, `materielQuantite`, `materielUnite`,
 * `materielReference`, et les détails facultatifs de la fiche (état,
 * affectation, observation). Une ligne sans désignation est ignorée ; une ligne
 * avec désignation mais sans quantité lisible est refusée.
 */
export function lireMateriels(champs: {
  sens: string[];
  designation: string[];
  quantite: string[];
  unite: string[];
  reference: string[];
  etat?: string[];
  affectation?: string[];
  observation?: string[];
}): LigneMateriel[] | { erreur: string } {
  const lignes: LigneMateriel[] = [];
  for (let i = 0; i < champs.designation.length; i++) {
    const designation = (champs.designation[i] ?? "").trim().slice(0, 120);
    if (!designation) continue;
    const sens = champs.sens[i];
    if (sens !== "livre" && sens !== "consomme") return { erreur: `« ${designation} » : dites si c'est livré ou consommé.` };
    const quantite = lireQuantiteSaisie(champs.quantite[i] ?? "");
    if (quantite === null) return { erreur: `« ${designation} » : quantité illisible.` };
    const unite = (champs.unite[i] ?? "").trim().slice(0, 20) || "u";
    const reference = (champs.reference[i] ?? "").trim().slice(0, 60) || null;
    const details = {
      etat: (champs.etat?.[i] ?? "").trim().slice(0, 60) || null,
      affectation: (champs.affectation?.[i] ?? "").trim().slice(0, 120) || null,
      observation: (champs.observation?.[i] ?? "").trim().slice(0, 200) || null,
    };
    lignes.push({ sens, designation, quantite, unite, reference, ...(champs.etat ? details : {}) });
  }
  if (lignes.length > MATERIELS_MAX) return { erreur: `${MATERIELS_MAX} lignes de matériel au plus par journée.` };
  return lignes;
}

/** Lit un effectif : entier de 0 à 10 000 ; vide vaut 0. */
export function lireEffectif(saisie: string): number | null {
  const t = saisie.trim();
  if (!t) return 0;
  if (!/^\d{1,5}$/.test(t)) return null;
  const n = Number(t);
  return n <= 10000 ? n : null;
}

// ------------------------------------------------------- pointage chantier

/** Fractions de journée proposées au départ. */
export const FRACTIONS_JOURNEE = [
  { valeur: 1000, libelle: "Journée" },
  { valeur: 500, libelle: "Demi-journée" },
  { valeur: 0, libelle: "Rien (présence seule)" },
] as const;

export const estFraction = (v: number): boolean => FRACTIONS_JOURNEE.some((f) => f.valeur === v);

/**
 * Fraction proposée d'après les heures faites : six heures et plus, la
 * journée ; trois heures et plus, la demi ; en deçà, rien. Le pointeur peut
 * toujours choisir autre chose.
 */
export function fractionProposee(arrivee: Date, depart: Date): number {
  const minutes = Math.max(0, Math.round((depart.getTime() - arrivee.getTime()) / 60_000));
  if (minutes >= 6 * 60) return 1000;
  if (minutes >= 3 * 60) return 500;
  return 0;
}

/** Durée lisible : 8 h 05. */
export function dureeLisible(arrivee: Date, depart: Date): string {
  const minutes = Math.max(0, Math.round((depart.getTime() - arrivee.getTime()) / 60_000));
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

// --------------------------------------------------------------- bilan

export interface MouvementIntervenant {
  workerId: string;
  /** Montant engagé par un pointage (signé), ou versé par un bon. */
  montant: number;
  genre: "pointage" | "versement" | "avance";
  /** Quantité pointée en millièmes, pour les journées. */
  quantite?: number;
}

export interface BilanIntervenant {
  workerId: string;
  /** Ce que le travail pointé sur le chantier engage. */
  du: number;
  /** Versé sur bons de paiement ordinaires. */
  verse: number;
  /** Versé en avance. */
  avances: number;
  /** Dû moins tout ce qui a été versé : négatif, l'intervenant a reçu plus que son travail. */
  resteDu: number;
}

/** Agrège pointages et bons d'un chantier, par intervenant. Entiers seulement. */
export function bilanChantier(mouvements: readonly MouvementIntervenant[]): { lignes: BilanIntervenant[]; total: Omit<BilanIntervenant, "workerId"> } {
  const par = new Map<string, BilanIntervenant>();
  for (const m of mouvements) {
    if (!Number.isSafeInteger(m.montant)) throw new Error("Montant non entier.");
    const b = par.get(m.workerId) ?? { workerId: m.workerId, du: 0, verse: 0, avances: 0, resteDu: 0 };
    if (m.genre === "pointage") b.du += m.montant;
    else if (m.genre === "versement") b.verse += m.montant;
    else b.avances += m.montant;
    b.resteDu = b.du - b.verse - b.avances;
    par.set(m.workerId, b);
  }
  const lignes = [...par.values()];
  const total = lignes.reduce(
    (t, l) => ({ du: t.du + l.du, verse: t.verse + l.verse, avances: t.avances + l.avances, resteDu: t.resteDu + l.resteDu }),
    { du: 0, verse: 0, avances: 0, resteDu: 0 },
  );
  return { lignes, total };
}

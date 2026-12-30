/**
 * Ordres de mission : saisie, montants et circuit. Règles pures, sans base ni
 * React : l'écran et l'action font le même calcul.
 *
 * Le département émet, l'assistant(e) ou la PDG révise, la PDG valide, puis la
 * comptabilité met en paiement (demande de la direction, 30 décembre 2026).
 */

// -------------------------------------------------------------- saisie

export const TRANSPORTS = {
  vehicule_service: "Véhicule de service",
  vehicule_personnel: "Véhicule personnel",
  vehicule_location: "Véhicule de location",
  transport_commun: "Transport en commun",
  avion: "Avion",
  autre: "Autre",
} as const;
export type Transport = keyof typeof TRANSPORTS;
export const transportConnu = (v: unknown): v is Transport => typeof v === "string" && Object.hasOwn(TRANSPORTS, v);

export interface FraisMission {
  libelle: string;
  /** En unités entières de la devise. */
  montant: number;
}

export interface SaisieOrdre {
  objet: string;
  destination: string;
  depart: string;
  retour: string;
  transport: Transport;
  transportPrecision: string | null;
  hebergement: string | null;
  instructions: string | null;
  /** Ligne du barème des perdiem ; nulle quand la mission n'en ouvre pas. */
  baremeId: string | null;
  /** Fiches du Personnel. La première est celle du chef de mission. */
  missionnaires: string[];
  frais: FraisMission[];
}

export const MISSIONNAIRES_MAX = 30;
export const FRAIS_MAX = 30;
export const JOURS_MAX = 366;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const estUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

const estJour = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
};

/** Jours de mission, départ et retour compris : partir et rentrer le même jour en fait un. */
export const joursMission = (depart: string, retour: string): number => Math.round((Date.parse(`${retour}T00:00:00Z`) - Date.parse(`${depart}T00:00:00Z`)) / 86_400_000) + 1;

/** Relit la saisie reçue du navigateur ; lève sur la première chose qui ne tient pas. */
export function lireSaisieOrdre(brut: unknown): SaisieOrdre {
  const s = (typeof brut === "object" && brut !== null ? brut : {}) as Partial<Record<keyof SaisieOrdre, unknown>>;
  const texte = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const objet = texte(s.objet, 300);
  if (objet.length < 3) throw new Error("Indiquez l'objet de la mission.");
  const destination = texte(s.destination, 200);
  if (destination.length < 2) throw new Error("Indiquez la destination.");
  if (!estJour(s.depart) || !estJour(s.retour)) throw new Error("Indiquez les dates de départ et de retour.");
  if (s.retour < s.depart) throw new Error("Le retour ne peut pas précéder le départ.");
  if (joursMission(s.depart, s.retour) > JOURS_MAX) throw new Error(`Une mission dure ${JOURS_MAX} jours au plus.`);
  if (!transportConnu(s.transport)) throw new Error("Choisissez le moyen de transport.");
  const baremeId = s.baremeId || null;
  if (baremeId !== null && !estUuid(baremeId)) throw new Error("Choisissez une ligne du barème des perdiem.");
  const missionnaires = Array.isArray(s.missionnaires) ? [...new Set(s.missionnaires.filter(estUuid))] : [];
  if (missionnaires.length === 0) throw new Error("Désignez au moins un missionnaire.");
  if (missionnaires.length > MISSIONNAIRES_MAX) throw new Error(`${MISSIONNAIRES_MAX} missionnaires au plus.`);
  const lignes = Array.isArray(s.frais) ? s.frais : [];
  if (lignes.length > FRAIS_MAX) throw new Error(`${FRAIS_MAX} lignes de frais au plus.`);
  const frais = lignes.map((l: Partial<Record<keyof FraisMission, unknown>> | null, i) => {
    const libelle = texte(l?.libelle, 160);
    if (libelle.length < 2) throw new Error(`Frais, ligne ${i + 1} : dites à quoi sert la somme.`);
    if (typeof l?.montant !== "number" || !Number.isSafeInteger(l.montant) || l.montant <= 0) throw new Error(`Frais, ligne ${i + 1} : un montant en chiffres.`);
    return { libelle, montant: l.montant };
  });
  return {
    objet,
    destination,
    depart: s.depart,
    retour: s.retour,
    transport: s.transport,
    transportPrecision: texte(s.transportPrecision, 160) || null,
    hebergement: texte(s.hebergement, 300) || null,
    instructions: texte(s.instructions, 2000) || null,
    baremeId,
    missionnaires,
    frais,
  };
}

export interface MontantsOrdre {
  jours: number;
  /** Perdiem d'UN missionnaire, sur toute la mission. */
  perdiemParPersonne: number;
  totalPerdiem: number;
  totalFrais: number;
  total: number;
}

export function montantsOrdre(o: { depart: string; retour: string; montantJournalier: number | null; missionnaires: number; frais: readonly FraisMission[] }): MontantsOrdre {
  const jours = joursMission(o.depart, o.retour);
  const perdiemParPersonne = jours * (o.montantJournalier ?? 0);
  const totalPerdiem = perdiemParPersonne * o.missionnaires;
  const totalFrais = o.frais.reduce((s, f) => s + f.montant, 0);
  return { jours, perdiemParPersonne, totalPerdiem, totalFrais, total: totalPerdiem + totalFrais };
}

// ------------------------------------------------------------- circuit

export type StatutOrdre = "brouillon" | "soumis" | "revise" | "valide" | "regle" | "a_corriger" | "rejete" | "annule";
export const STATUTS_ORDRE: Record<StatutOrdre, string> = {
  brouillon: "Brouillon",
  soumis: "À réviser",
  revise: "À valider",
  valide: "Chez la comptabilité",
  regle: "Mis en paiement",
  a_corriger: "À corriger",
  rejete: "Rejeté",
  annule: "Annulé",
};

/** Validé par la direction : il s'imprime et compte au planning. */
export const estValide = (s: StatutOrdre): boolean => s === "valide" || s === "regle";

export type ActionOrdre = "soumettre" | "reviser" | "valider" | "regler" | "renvoyer" | "rejeter" | "annuler";
export const ACTIONS_ORDRE: Record<ActionOrdre, string> = {
  soumettre: "Soumis pour révision",
  reviser: "Révisé",
  valider: "Validé",
  regler: "Mis en paiement par la comptabilité",
  renvoyer: "Renvoyé pour correction",
  rejeter: "Rejeté",
  annuler: "Annulé",
};
export const actionConnue = (a: string): a is ActionOrdre => Object.hasOwn(ACTIONS_ORDRE, a);
/** Ces gestes s'expliquent toujours au département. */
export const MOTIF_OBLIGATOIRE: ReadonlySet<ActionOrdre> = new Set(["renvoyer", "rejeter", "annuler"]);

const SUITE: Record<ActionOrdre, StatutOrdre> = {
  soumettre: "soumis",
  reviser: "revise",
  valider: "valide",
  regler: "regle",
  renvoyer: "a_corriger",
  rejeter: "rejete",
  annuler: "annule",
};
export const statutApres = (action: ActionOrdre): StatutOrdre => SUITE[action];

export interface ActeurOrdre {
  userId: string;
  estProprietaire: boolean;
  /** Le propriétaire et la PDG : personne au-dessus d'eux pour valider leurs déplacements. */
  dirigeant: boolean;
  /** Département de sa fiche au Personnel. */
  serviceId: string | null;
  /** Ce département émet des ordres de mission. */
  serviceEmetteur: boolean;
  reviser: boolean;
  valider: boolean;
  regler: boolean;
}

export interface OrdreExamine {
  serviceId: string;
  statut: StatutOrdre;
  numero: string | null;
  creeParUserId: string;
  soumisParUserId: string | null;
  valideParUserId: string | null;
  /** Comptes de ceux qui partent. */
  missionnaires: readonly (string | null)[];
}

/** Qui révise ou valide prépare aussi pour les autres départements ; chacun, pour le sien. */
export const emetPourTous = (a: ActeurOrdre): boolean => a.reviser || a.valider;
export const emetPour = (a: ActeurOrdre, serviceId: string): boolean => emetPourTous(a) || (a.serviceEmetteur && a.serviceId === serviceId);

/** Un brouillon reste dans son département ; ensuite, ceux qui décident, ceux qui paient et ceux qui partent le lisent. */
export function voitOrdre(a: ActeurOrdre, o: OrdreExamine): boolean {
  if (o.creeParUserId === a.userId || o.serviceId === a.serviceId || emetPourTous(a)) return true;
  return o.statut !== "brouillon" && (a.regler || o.missionnaires.includes(a.userId));
}

/**
 * Ce que la personne peut faire de l'ordre. On ne révise ni ne valide un ordre
 * que l'on a soumis ou qui vous envoie en mission, et qui valide ne met pas en
 * paiement. La PDG et le propriétaire seuls passent outre. La PDG peut valider
 * sans attendre la révision : elle fait alors les deux.
 */
export function gestesOrdre(o: OrdreExamine, a: ActeurOrdre): { modifier: boolean; corriger: boolean; supprimer: boolean; actions: ActionOrdre[] } {
  const impartial = a.dirigeant || (o.soumisParUserId !== a.userId && !o.missionnaires.includes(a.userId));
  const modifier = (o.statut === "brouillon" || o.statut === "a_corriger") && (o.creeParUserId === a.userId || emetPour(a, o.serviceId));
  // Réviser, c'est aussi corriger une date ou un montant sans tout renvoyer.
  const corriger = impartial && ((o.statut === "soumis" && emetPourTous(a)) || (o.statut === "revise" && a.valider));
  const actions: ActionOrdre[] = [];
  if (modifier) actions.push("soumettre");
  if (o.statut === "soumis" && impartial) {
    if (a.valider) actions.push("valider");
    else if (a.reviser) actions.push("reviser");
    if (emetPourTous(a)) actions.push("renvoyer", "rejeter");
  }
  if (o.statut === "revise" && impartial && a.valider) actions.push("valider", "renvoyer", "rejeter");
  if (o.statut === "valide") {
    if (a.regler && (a.dirigeant || o.valideParUserId !== a.userId)) actions.push("regler", "renvoyer");
    if (a.valider) actions.push("annuler");
  }
  return { modifier, corriger, supprimer: modifier && o.numero === null, actions };
}

// -------------------------------------------------------- départements

/**
 * Services de départ qui n'émettent pas d'ordre de mission : leur travail se
 * fait au bureau. La direction coche et décoche dans « Départements ».
 */
export const SERVICES_SANS_MISSION: readonly string[] = ["DAF", "RH", "JUR", "SAP", "ACH"];

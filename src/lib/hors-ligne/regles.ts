/**
 * Hors ligne : règles pures, sans base, sans navigateur, sans React.
 *
 * Lues par le serveur (API de synchronisation) ET par le navigateur (écran
 * hors ligne, file d'envoi) : la même règle décide des deux côtés. Les tests
 * les couvrent (`tests/hors-ligne.test.ts`).
 *
 * Décisions de la direction (17 décembre 2026, lot 1) :
 * - données de l'appareil chiffrées par une clé tirée du mot de passe, et
 *   effacées à la déconnexion ;
 * - 72 heures au plus sans revalider le compte auprès du serveur ;
 * - déverrouillage hors ligne par le mot de passe, vérifié sur l'appareil ;
 * - jamais hors ligne : paie, validations, comptabilité, trésorerie (hors
 *   demande de bon), comptes et droits, Meeting, boîte mail, WhatsApp.
 */

/** En-tête maison des appels de synchronisation : un autre site ne peut pas l'envoyer sans permission préalable du navigateur. */
export const EN_TETE_SYNCHRO = "x-maria-synchro";

/** Au-delà, l'appareil exige le réseau pour revalider le compte. */
export const DUREE_MAX_HORS_LIGNE_MS = 72 * 3600_000;

/**
 * Sans activité depuis plus longtemps, l'écran hors ligne redemande le mot de
 * passe : même durée que la déconnexion du serveur après inactivité.
 */
export const INACTIVITE_DEVERROUILLAGE_MS = 30 * 60_000;

/** Entre deux synchronisations automatiques, quand l'application est ouverte. */
export const INTERVALLE_SYNCHRO_MS = 10 * 60_000;

/** Mutations envoyées au plus par appel. */
export const LOT_MAX = 50;

/** Une mutation restée « en cours » au serveur plus longtemps est rejouée. */
export const DELAI_REPRISE_MS = 2 * 60_000;

export const TYPES_MUTATION = [
  "journal.enregistrer",
  "presence.arrivee",
  "presence.depart",
  "bon.demander",
  "tache.geste",
] as const;
export type TypeMutation = (typeof TYPES_MUTATION)[number];

export const LIBELLE_MUTATION: Record<TypeMutation, string> = {
  "journal.enregistrer": "Journal de chantier",
  "presence.arrivee": "Arrivée pointée",
  "presence.depart": "Départ pointé",
  "bon.demander": "Demande de bon de caisse",
  "tache.geste": "Tâche",
};

export interface DonneesJournal {
  projetId: string;
  jour: string;
  meteo: string;
  arretIntemperies: boolean;
  effectifOuvriers: string;
  effectifEncadrement: string;
  effectifSousTraitants: string;
  travauxRealises: string;
  avancement: string;
  epiConformes: "" | "oui" | "non";
  securite: string;
  incidents: string;
  decisions: string;
  observations: string;
  /** Matériel de la page telle que l'appareil la connaissait, renvoyé tel quel. */
  materiels: { sens: string; designation: string; quantite: string; unite: string; reference: string }[];
  soumettre: boolean;
  /** Remplacer la page du serveur malgré un conflit : choix de la personne. */
  forcer?: boolean;
}

export interface DonneesArrivee {
  projetId: string;
  jour: string;
  /** Identifiant de la présence, produit par l'appareil : le départ s'y rattache. */
  presenceId: string;
  workerId: string;
  heure: string;
}

export interface DonneesDepart {
  projetId: string;
  presenceId: string;
  heure: string;
  fraction: number;
}

export interface DonneesBon {
  /** Identifiant du bon, produit par l'appareil : un renvoi ne crée pas un second bon. */
  bonId: string;
  caisseId: string;
  nature: string;
  montant: string;
  beneficiaire: string;
  motif: string;
}

export interface DonneesGeste {
  tacheId: string;
  geste: "demarrer" | "terminer";
  compteRendu?: string;
}

export type Mutation =
  | { id: string; type: "journal.enregistrer"; rang: number; creeLe: string; baseVersion: number | null; donnees: DonneesJournal }
  | { id: string; type: "presence.arrivee"; rang: number; creeLe: string; baseVersion: null; donnees: DonneesArrivee }
  | { id: string; type: "presence.depart"; rang: number; creeLe: string; baseVersion: null; donnees: DonneesDepart }
  | { id: string; type: "bon.demander"; rang: number; creeLe: string; baseVersion: null; donnees: DonneesBon }
  | { id: string; type: "tache.geste"; rang: number; creeLe: string; baseVersion: null; donnees: DonneesGeste };

export type IssueMutation = "appliquee" | "rejetee" | "conflit" | "en_cours";

export interface ReponseMutation {
  id: string;
  issue: IssueMutation;
  message: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const estUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

const chaine = (v: unknown, max: number): string | null => (typeof v === "string" && v.length <= max ? v : null);

/**
 * Relit une mutation reçue du réseau. Rend `null` si elle est illisible : on
 * ne fait confiance à rien de ce qu'envoie un appareil, la forme comprise.
 * Le FOND (droits, montants, statuts) est revérifié ensuite par le module.
 */
export function lireMutation(brut: unknown): Mutation | null {
  if (!brut || typeof brut !== "object") return null;
  const m = brut as Record<string, unknown>;
  if (!estUuid(m.id) || typeof m.type !== "string" || !(TYPES_MUTATION as readonly string[]).includes(m.type)) return null;
  if (typeof m.rang !== "number" || !Number.isInteger(m.rang) || m.rang < 0) return null;
  const creeLe = chaine(m.creeLe, 40);
  if (!creeLe || Number.isNaN(Date.parse(creeLe))) return null;
  const d = m.donnees as Record<string, unknown> | undefined;
  if (!d || typeof d !== "object") return null;
  const base = { id: m.id, rang: m.rang, creeLe };

  switch (m.type as TypeMutation) {
    case "journal.enregistrer": {
      if (!estUuid(d.projetId) || typeof d.jour !== "string" || !JOUR.test(d.jour)) return null;
      const champs = ["meteo", "effectifOuvriers", "effectifEncadrement", "effectifSousTraitants", "avancement"] as const;
      const longs = ["travauxRealises", "securite", "incidents", "decisions", "observations"] as const;
      if (champs.some((c) => chaine(d[c], 40) === null)) return null;
      if (longs.some((c) => chaine(d[c], 4000) === null)) return null;
      if (!["", "oui", "non"].includes(String(d.epiConformes))) return null;
      if (!Array.isArray(d.materiels) || d.materiels.length > 40) return null;
      const materiels = [];
      for (const l of d.materiels as Record<string, unknown>[]) {
        if (!l || typeof l !== "object") return null;
        const ligne = {
          sens: chaine(l.sens, 20),
          designation: chaine(l.designation, 200),
          quantite: chaine(l.quantite, 20),
          unite: chaine(l.unite, 20),
          reference: chaine(l.reference, 100),
        };
        if (Object.values(ligne).some((v) => v === null)) return null;
        materiels.push(ligne as DonneesJournal["materiels"][number]);
      }
      const baseVersion = m.baseVersion === null || m.baseVersion === undefined ? null : m.baseVersion;
      if (baseVersion !== null && (typeof baseVersion !== "number" || !Number.isInteger(baseVersion))) return null;
      return {
        ...base,
        type: "journal.enregistrer",
        baseVersion,
        donnees: {
          projetId: d.projetId,
          jour: d.jour,
          meteo: d.meteo as string,
          arretIntemperies: d.arretIntemperies === true,
          effectifOuvriers: d.effectifOuvriers as string,
          effectifEncadrement: d.effectifEncadrement as string,
          effectifSousTraitants: d.effectifSousTraitants as string,
          travauxRealises: d.travauxRealises as string,
          avancement: d.avancement as string,
          epiConformes: d.epiConformes as DonneesJournal["epiConformes"],
          securite: d.securite as string,
          incidents: d.incidents as string,
          decisions: d.decisions as string,
          observations: d.observations as string,
          materiels,
          soumettre: d.soumettre === true,
          forcer: d.forcer === true,
        },
      };
    }
    case "presence.arrivee": {
      if (!estUuid(d.projetId) || !estUuid(d.presenceId) || !estUuid(d.workerId)) return null;
      if (typeof d.jour !== "string" || !JOUR.test(d.jour) || typeof d.heure !== "string" || !HEURE.test(d.heure)) return null;
      return { ...base, type: "presence.arrivee", baseVersion: null, donnees: { projetId: d.projetId, jour: d.jour, presenceId: d.presenceId, workerId: d.workerId, heure: d.heure } };
    }
    case "presence.depart": {
      if (!estUuid(d.projetId) || !estUuid(d.presenceId) || typeof d.heure !== "string" || !HEURE.test(d.heure)) return null;
      if (typeof d.fraction !== "number" || !Number.isInteger(d.fraction)) return null;
      return { ...base, type: "presence.depart", baseVersion: null, donnees: { projetId: d.projetId, presenceId: d.presenceId, heure: d.heure, fraction: d.fraction } };
    }
    case "bon.demander": {
      if (!estUuid(d.bonId) || !estUuid(d.caisseId)) return null;
      const nature = chaine(d.nature, 40);
      const montant = chaine(d.montant, 20);
      const beneficiaire = chaine(d.beneficiaire, 120);
      const motif = chaine(d.motif, 500);
      if (nature === null || montant === null || beneficiaire === null || motif === null) return null;
      return { ...base, type: "bon.demander", baseVersion: null, donnees: { bonId: d.bonId, caisseId: d.caisseId, nature, montant, beneficiaire, motif } };
    }
    case "tache.geste": {
      if (!estUuid(d.tacheId) || (d.geste !== "demarrer" && d.geste !== "terminer")) return null;
      const compteRendu = d.compteRendu === undefined ? undefined : chaine(d.compteRendu, 2000);
      if (compteRendu === null) return null;
      return { ...base, type: "tache.geste", baseVersion: null, donnees: { tacheId: d.tacheId, geste: d.geste, compteRendu } };
    }
  }
}

/**
 * Conflit sur une page de journal : l'appareil croyait détenir la version
 * `base` (null : il n'en connaissait aucune), le serveur détient `courante`
 * (null : la page n'existe pas). Rien n'est écrasé sans le choix explicite
 * de la personne (`forcer`).
 */
export function conflitJournal(base: number | null, courante: number | null, forcer: boolean): boolean {
  if (forcer) return false;
  if (courante === null) return false;
  return base !== courante;
}

/** Le dernier contact réussi avec le serveur est-il trop ancien pour travailler hors ligne ? */
export function horsLigneEchu(derniereValidation: number | null, maintenant: number): boolean {
  if (derniereValidation === null) return true;
  return maintenant - derniereValidation > DUREE_MAX_HORS_LIGNE_MS;
}

/** Le mot de passe doit-il être redemandé avant d'ouvrir les données de l'appareil ? */
export function deverrouillageExige(derniereActivite: number | null, maintenant: number): boolean {
  if (derniereActivite === null) return true;
  return maintenant - derniereActivite > INACTIVITE_DEVERROUILLAGE_MS;
}

/** Temps restant avant que l'appareil n'exige le réseau, en heures entamées (72 juste après une synchronisation). */
export function heuresRestantes(derniereValidation: number, maintenant: number): number {
  return Math.max(0, Math.ceil((DUREE_MAX_HORS_LIGNE_MS - (maintenant - derniereValidation)) / 3600_000));
}

/** Le jour civil d'un instant dans un fuseau, au format AAAA-MM-JJ. */
export function jourDans(fuseau: string, instant: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(instant);
  const v = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${v("year")}-${v("month")}-${v("day")}`;
}

/** L'heure d'un instant dans un fuseau, au format HH:MM. */
export function heureDans(fuseau: string, instant: Date): string {
  const parts = new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(instant);
  const v = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${v("hour")}:${v("minute")}`;
}

/** Libellé du bandeau de synchronisation. */
export function libelleEtat(enLigne: boolean, aEnvoyer: number, aRevoir: number): string {
  const morceaux = [enLigne ? "En ligne" : "Hors ligne"];
  if (aEnvoyer > 0) morceaux.push(aEnvoyer > 1 ? `${aEnvoyer} saisies à envoyer` : "1 saisie à envoyer");
  if (aRevoir > 0) morceaux.push(aRevoir > 1 ? `${aRevoir} à revoir` : "1 à revoir");
  return morceaux.join(" · ");
}

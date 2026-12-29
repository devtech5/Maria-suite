/**
 * Forme de l'instantané que `GET /api/sync/tirer` rend à un compte : ce que
 * l'appareil peut consulter et saisir sans réseau. Types seuls, partagés par
 * le serveur et le navigateur.
 *
 * Tout y est DÉJÀ filtré par les droits du compte au serveur : l'appareil ne
 * reçoit jamais ce qu'il ne pourrait pas lire en ligne.
 */

export interface PageJournalLocale {
  id: string;
  version: number;
  statut: string;
  meteo: string | null;
  arretIntemperies: boolean;
  effectifOuvriers: number;
  effectifEncadrement: number;
  effectifSousTraitants: number;
  travauxRealises: string | null;
  avancement: number | null;
  epiConformes: boolean | null;
  securite: string | null;
  incidents: string | null;
  decisions: string | null;
  observations: string | null;
  materiels: { sens: string; designation: string; quantite: number; unite: string; reference: string | null }[];
  commentaire: string | null;
}

export interface ChantierLocal {
  id: string;
  code: string;
  nom: string;
  statut: string;
  rediger: boolean;
  pointer: boolean;
  journaux: { jour: string; statut: string; meteo: string | null; effectif: number; avancement: number | null; redacteur: string | null }[];
  pageDuJour: PageJournalLocale | null;
  presences: { id: string; workerId: string; nom: string; arrivee: string; depart: string | null; fraction: number | null }[];
}

export interface TacheLocale {
  id: string;
  numero: string;
  titre: string;
  description: string | null;
  priorite: string;
  statut: string;
  echeance: string | null;
  createur: string;
}

export interface BonLocal {
  id: string;
  numero: string;
  montant: number;
  statut: string;
  beneficiaire: string;
  motif: string;
  date: string;
}

export interface FicheAnnuaireLocale {
  nom: string;
  poste: string | null;
  service: string | null;
  emails: string[];
  numeros: { numero: string; nature: string }[];
}

export interface Instantane {
  /** Version du format : un appareil qui reçoit plus récent jette l'ancien. */
  format: 1;
  genereLe: string;
  compte: { userId: string; nom: string; email: string; entreprise: string };
  fuseau: string;
  jour: string;
  libelles: {
    meteos: { cle: string; libelle: string }[];
    statutsJournal: Record<string, string>;
    fractions: { valeur: number; libelle: string }[];
    natures: { cle: string; libelle: string }[];
  };
  chantiers: ChantierLocal[];
  intervenants: { id: string; code: string; nom: string; qualification: string }[];
  taches: TacheLocale[] | null;
  bons: { caisses: { id: string; nom: string }[]; recents: BonLocal[] } | null;
  annuaire: FicheAnnuaireLocale[] | null;
  /** De quoi rédiger un rapport de visite. Absent d'un instantané pris avant cette version. */
  visites?: ChoixVisiteLocal | null;
}

export interface ChoixVisiteLocal {
  projets: { id: string; libelle: string }[];
  reperes: { id: string; libelle: string }[];
  equipe: { nom: string; poste: string }[];
}

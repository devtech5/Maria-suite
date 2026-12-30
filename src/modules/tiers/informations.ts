/**
 * Ce que le formulaire demande selon le type de partenaire.
 *
 * Sans base ni React : partagé par le formulaire de création, la fiche (qui
 * affiche et complète ces informations) et l'action serveur (qui ne garde que
 * les champs du type choisi).
 *
 * Les informations propres au type vivent dans `tiers.informations` (jsonb),
 * pas dans une colonne par champ : une banque, une coopérative et un
 * particulier ne partagent presque rien, et vingt colonnes presque toujours
 * vides n'apprendraient rien de plus. Ce qui sert ailleurs (nom, téléphone,
 * identifiant fiscal, comptes auxiliaires) reste en colonnes.
 *
 * Aucun de ces champs n'est obligatoire : une fiche se crée au téléphone,
 * l'extrait RCCM arrive plus tard. On les complète depuis la fiche.
 *
 * Contexte ivoirien : RCCM (registre du commerce, OHADA), NCC (compte
 * contribuable, porté par `identifiantFiscal`), récépissé de déclaration pour
 * les associations et ONG (loi n° 60-315), registre des sociétés coopératives
 * (Acte uniforme OHADA du 15 décembre 2010), code banque BCEAO et BIC.
 */

import type { NatureTiers } from "./natures";
import { referentielEntreprise } from "@/lib/pays";
import { reglages } from "@/lib/reglages";

export interface ChampInformation {
  cle: string;
  libelle: string;
  exemple?: string;
  precision?: string;
  /** Liste fermée : une liste déroulante plutôt qu'une saisie libre. */
  choix?: readonly string[];
  type?: "date";
  /** Référence alignée en chiffres tabulaires. */
  chiffres?: boolean;
}

/** Le registre porte le nom du pays de l'entreprise, lu à l'usage. */
const RCCM: ChampInformation = {
  cle: "rccm",
  get libelle() {
    return `N° ${referentielEntreprise().registre}`;
  },
  get exemple() {
    return reglages().pays === "CI" ? "CI-ABJ-03-2020-B12-00000" : undefined;
  },
  chiffres: true,
};

const RECEPISSE: ChampInformation[] = [
  { cle: "recepisse", libelle: "N° de récépissé de déclaration", exemple: "1234/PA/SG/D1", chiffres: true },
  { cle: "dateRecepisse", libelle: "Date du récépissé", type: "date" },
];

/**
 * Métier dans la construction : c'est par lui que l'activité commerciale
 * reconnaît un PRESCRIPTEUR (architecte, bureau d'études, économiste), celui
 * qui fait inscrire nos solutions au projet sans être lui-même le client.
 */
export const METIERS_BTP = [
  "Architecte",
  "Bureau d'études (BET)",
  "Économiste de la construction",
  "Promoteur immobilier",
  "Entreprise générale",
  "Maître d'ouvrage",
  "Artisan",
] as const;
export const PRESCRIPTEURS: readonly string[] = METIERS_BTP.slice(0, 3);
export const estPrescripteur = (metier: string | null | undefined): boolean => Boolean(metier) && PRESCRIPTEURS.includes(metier as string);

const METIER_BTP: ChampInformation = { cle: "metierBtp", libelle: "Métier dans le BTP", choix: METIERS_BTP, precision: "Architecte, bureau d'études et économiste comptent comme prescripteurs." };

export const CHAMPS_PAR_NATURE: Record<NatureTiers, readonly ChampInformation[]> = {
  particulier: [
    {
      cle: "typePiece",
      libelle: "Pièce d'identité",
      choix: ["CNI", "Passeport", "Attestation d'identité", "Carte consulaire", "Carte de résident", "Permis de conduire"],
    },
    { cle: "numeroPiece", libelle: "N° de la pièce", exemple: "CI000000000", chiffres: true },
    { cle: "dateNaissance", libelle: "Date de naissance", type: "date" },
    { cle: "profession", libelle: "Profession", exemple: "Commerçant" },
    METIER_BTP,
  ],
  entreprise: [
    {
      cle: "formeJuridique",
      libelle: "Forme juridique",
      choix: ["SARL", "SARLU", "SA", "SAS", "SASU", "SNC", "SCS", "GIE", "Entreprise individuelle", "Succursale"],
    },
    RCCM,
    {
      cle: "regimeImposition",
      libelle: "Régime d'imposition",
      choix: ["Réel normal (RNI)", "Réel simplifié (RSI)", "Microentreprise", "Entreprenant"],
    },
    { cle: "dirigeant", libelle: "Dirigeant", exemple: "Gérant ou directeur général" },
    METIER_BTP,
  ],
  entreprise_publique: [
    {
      cle: "statut",
      libelle: "Statut",
      choix: [
        "Société d'État",
        "Société à participation financière publique",
        "Établissement public national",
        "Administration centrale",
        "Collectivité territoriale",
      ],
    },
    { cle: "tutelle", libelle: "Ministère de tutelle", exemple: "Ministère de l'Équipement et de l'Entretien routier" },
    RCCM,
    { cle: "dirigeant", libelle: "Directeur général", exemple: "Nom du DG ou du directeur" },
    METIER_BTP,
  ],
  banque: [
    { cle: "codeBanque", libelle: "Code banque (BCEAO)", exemple: "CI042", chiffres: true },
    { cle: "swift", libelle: "Code SWIFT / BIC", exemple: "SGCICIAB", chiffres: true },
    { cle: "agence", libelle: "Agence", exemple: "Plateau" },
    {
      cle: "rib",
      libelle: "RIB de l'entreprise",
      exemple: "CI042 01001 000000000000 00",
      precision: "Le compte de l'entreprise dans cette banque, s'il y en a un.",
      chiffres: true,
    },
    { cle: "gestionnaire", libelle: "Gestionnaire de compte", exemple: "M. Kouassi" },
  ],
  ong: [
    ...RECEPISSE,
    {
      cle: "agrement",
      libelle: "N° d'agrément / accord de siège",
      precision: "Pour une ONG internationale installée en Côte d'Ivoire.",
      chiffres: true,
    },
    { cle: "domaine", libelle: "Domaine d'intervention", exemple: "Santé, éducation…" },
    { cle: "responsable", libelle: "Représentant légal", exemple: "Président ou directeur pays" },
  ],
  mutuelle: [
    { cle: "agrement", libelle: "N° d'agrément / d'immatriculation", chiffres: true },
    { cle: "objet", libelle: "Objet", exemple: "Santé, épargne, prévoyance…" },
    { cle: "president", libelle: "Président du conseil d'administration" },
  ],
  association: [...RECEPISSE, { cle: "objet", libelle: "Objet de l'association" }, { cle: "president", libelle: "Président" }],
  cooperative: [
    {
      cle: "immatriculation",
      libelle: "N° d'immatriculation (RSCOOP)",
      precision: "Registre des sociétés coopératives, Acte uniforme OHADA.",
      exemple: "CI-ABJ-2020-C-00000",
      chiffres: true,
    },
    {
      cle: "forme",
      libelle: "Forme",
      choix: ["Société coopérative simplifiée (SCOOPS)", "Coopérative avec conseil d'administration (COOP-CA)"],
    },
    { cle: "filiere", libelle: "Filière", exemple: "Cacao, vivriers, transport…" },
    { cle: "president", libelle: "Président / PCA" },
  ],
};

/** Libellé du champ « nom » : on ne dit pas « nom » à une banque. */
export function libelleNom(nature: NatureTiers): string {
  switch (nature) {
    case "particulier":
      return "Nom";
    case "entreprise":
      return "Raison sociale";
    case "banque":
      return "Nom de la banque";
    default:
      return "Dénomination";
  }
}

export type Informations = Record<string, string>;

/** Préfixe des champs dans le formulaire : évite toute collision avec `nom`, `email`… */
export const PREFIXE_INFO = "info_";

const LONGUEUR_MAX = 120;

/**
 * Les informations du type, lues dans une saisie. Seuls les champs du type
 * choisi sont gardés : changer d'avis sur le type avant d'enregistrer ne
 * laisse pas traîner un code SWIFT sur la fiche d'un particulier. Une valeur
 * hors liste fermée est refusée en silence (champ ignoré).
 */
export function informationsDepuisSaisie(nature: NatureTiers, lire: (nom: string) => unknown): Informations {
  const resultat: Informations = {};
  for (const champ of CHAMPS_PAR_NATURE[nature]) {
    const brut = lire(`${PREFIXE_INFO}${champ.cle}`);
    if (typeof brut !== "string") continue;
    const valeur = brut.trim().slice(0, LONGUEUR_MAX);
    if (valeur === "") continue;
    if (champ.choix && !champ.choix.includes(valeur)) continue;
    if (champ.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) continue;
    resultat[champ.cle] = valeur;
  }
  return resultat;
}

/** Ce qu'affiche la fiche : les champs du type, dans l'ordre, vides compris. */
export function lignesInformations(
  nature: NatureTiers,
  informations: Informations | null | undefined,
): { champ: ChampInformation; valeur: string | null }[] {
  return CHAMPS_PAR_NATURE[nature].map((champ) => {
    const valeur = informations?.[champ.cle] ?? null;
    if (valeur && champ.type === "date") {
      const [a, m, j] = valeur.split("-");
      return { champ, valeur: `${j}/${m}/${a}` };
    }
    return { champ, valeur };
  });
}

/** Nom affiché d'un particulier : « KOUASSI Aya Marie ». */
export function nomParticulier(nom: string, prenoms: string | undefined): string {
  const n = nom.trim();
  const p = (prenoms ?? "").trim();
  return p ? `${n.toUpperCase()} ${p}` : n;
}

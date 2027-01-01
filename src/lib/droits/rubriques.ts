/**
 * Qui voit quelle rubrique du menu, par rôle — la feuille du propriétaire
 * du 17 décembre 2026.
 *
 * Les droits disent ce qu'un compte PEUT faire ; cette table dit quelles
 * rubriques du menu son RÔLE voit. Une rubrique réservée se masque pour les
 * autres rôles par le même mécanisme que le menu par compte
 * (`entreesMasquees`, `cheminMasque`) : elle sort du menu, de l'accueil, de
 * la recherche, du guide, et sa page renvoie à l'accueil même par l'adresse.
 * Masquer ne fait que retirer : rien ici n'accorde un droit.
 *
 * Le rôle se range dans une CATÉGORIE : la clé du rôle fourni (« gerant »,
 * « comptable »…), sinon la famille de métier de son libellé (« pdg »,
 * « chantier », « reception »…). Une copie modifiée d'un rôle fourni
 * (« gerant-modifie ») garde sa catégorie.
 *
 * Le propriétaire ne se masque jamais rien (voir `lireSession`).
 */

import { presetRole } from "./catalogue";
import { familleDuPoste, motsDuLibelle } from "./roles-postes";
import { GROUPES_MODULES } from "@/lib/navigation";

/**
 * « Admin » pour le propriétaire : lui-même, le responsable informatique (et
 * communication), la PDG. Il voit toutes les rubriques.
 */
const ADMIN = ["proprietaire", "responsable_informatique", "informatique_communication", "pdg"] as const;

/**
 * Les rôles qui tiennent un accueil (ils portent `visiteurs.accueillir` ou
 * `visiteurs.superviser`) : rôles fournis et familles de métier.
 */
const POSTES_D_ACCUEIL = [
  "reception",
  "secretaire",
  "secretariat",
  "assistance_direction",
  "accueil_securite",
  "securite",
  "protocole",
  "gerant_adjoint",
] as const;

/** Le pôle BTP : projets, chantiers, études. */
const POLE_BTP = ["chef_projet", "projet", "direction_technique", "chantier", "etudes", "architecture", "architecture_interieure", "qhse", "mines"] as const;

export interface RubriqueReservee {
  /** Clé du secteur dans `GROUPES_MODULES`. */
  secteur: string;
  /** Les entrées réservées ; absentes = toutes celles du secteur sauf `ouvertes`. */
  entrees?: readonly string[];
  /** Entrées du secteur que cette rubrique ne réserve pas (« Bon de caisse » en Finance). */
  ouvertes?: readonly string[];
  /** Catégories de rôle qui les voient, en plus d'ADMIN. */
  categories: readonly string[];
}

/**
 * La feuille. Pilotage, Équipe, Archives et le reste des RH : tous, rien à
 * réserver. Les caméras (Sécurité) se règlent par les droits
 * (`rolePeutVoirCameras`), pas ici.
 */
export const RUBRIQUES_RESERVEES: readonly RubriqueReservee[] = [
  {
    secteur: "finance",
    ouvertes: ["/tresorerie/caisse", "/budgets"],
    categories: ["comptable", "finance"],
  },
  {
    secteur: "terrain",
    ouvertes: ["/magasin"],
    categories: [...POLE_BTP],
  },
  {
    // Les magasins de chantier : le magasinier, qui conduit les chantiers, et
    // qui supervise (29 décembre 2026).
    secteur: "terrain",
    entrees: ["/magasin"],
    categories: [...POLE_BTP, "magasinier", "logistique", "gerant", "gerant_adjoint", "direction"],
  },
  {
    secteur: "biens",
    categories: ["informatique", "direction_informatique", "gerant"],
  },
  {
    secteur: "administration",
    // Le bilan général suit son droit seul : la PDG et ses associés, pas le gérant.
    // L'audit interne aussi : la PDG et l'administrateur, et qui elle choisit.
    // Les cabinets consultants aussi : la comptable et l'assistant(e) les suivent.
    ouvertes: ["/contrats", "/bilan", "/audit", "/consultants"],
    // Ni le responsable projet ni l'architecte (réponse du propriétaire).
    categories: ["informatique", "direction_informatique", "gerant"],
  },
  {
    // Les contrats de travail restent aux RH, qui les rédigent.
    secteur: "administration",
    entrees: ["/contrats"],
    categories: ["gerant", "responsable_rh", "direction_rh", "rh"],
  },
  {
    secteur: "commerce",
    categories: ["commercial", "direction_commerciale", "gerant", ...POLE_BTP],
  },
  {
    secteur: "rh",
    entrees: ["/rh"],
    categories: ["responsable_rh", "direction_rh", "rh", "gerant"],
  },
  {
    // Les visiteurs à qui tient un accueil : la réceptionniste (feuille du
    // 17 décembre), et aussi tout rôle dont c'est le métier — secrétariat,
    // standard, hôtesse, agents d'accueil et de sécurité — ou qui supervise
    // les accueils (gérant adjoint). Le 17 décembre au soir, la réceptionniste
    // n'avait plus accès au module : un compte d'accueil rangé ailleurs que
    // dans la famille « reception » le perdait.
    secteur: "securite",
    entrees: ["/visiteurs"],
    categories: [...POSTES_D_ACCUEIL],
  },
];

/**
 * Entrées ouvertes à tous, SAUF à ces catégories de rôle. À l'inverse de
 * `RUBRIQUES_RESERVEES`, tout autre rôle les garde.
 */
export const ENTREES_RETIREES: readonly { entree: string; categories: readonly string[] }[] = [
  // La réceptionniste n'établit aucun budget (propriétaire, 29 décembre 2026).
  { entree: "/budgets", categories: ["reception"] },
  // Ni bon de caisse ni bon de commande interne (propriétaire, 30 décembre 2026).
  { entree: "/tresorerie/caisse", categories: ["reception"] },
];

/**
 * Le menu de leur métier, rendu à des postes que la feuille du 17 décembre
 * n'avait pas prévus (réponse du propriétaire, 30 décembre 2026) : ils en
 * tenaient déjà les droits, sans voir la page. Le gérant n'y est pas : il
 * reste sans Finance.
 */
export const ENTREES_RENDUES: readonly { categories: readonly string[]; entrees: readonly string[] | "toutes" }[] = [
  { categories: ["direction"], entrees: "toutes" },
  { categories: ["assistance_direction"], entrees: ["/projets", "/projets/suivi", "/projets/journal", "/commercial", "/commercial/fournisseurs", "/commercial/factures", "/journal"] },
  { categories: ["caisse"], entrees: ["/tresorerie"] },
  { categories: ["achats"], entrees: ["/achats", "/commercial/fournisseurs"] },
  { categories: ["conduite"], entrees: ["/parc-auto"] },
  { categories: ["maintenance"], entrees: ["/actifs", "/moyens-generaux"] },
  { categories: ["juridique"], entrees: ["/marches"] },
  { categories: ["financement"], entrees: ["/projets", "/marches"] },
  { categories: ["analyse"], entrees: ["/comptabilite", "/tresorerie"] },
];

/** La catégorie d'un rôle, d'après sa clé ; nulle sans rôle. */
export function categorieDuRole(cleRole: string | null | undefined): string | null {
  if (!cleRole) return null;
  const base = cleRole.replace(/-modifie(-\d+)?$/, "");
  if (presetRole(base)) return base;
  const mots = motsDuLibelle(base).replace(/^poste /, "");
  return familleDuPoste(mots).cle;
}

/** Le rôle fourni « Associé(e) », ou sa copie modifiée : le seul qui s'ouvre sans fiche au personnel. */
export const estRoleAssocie = (cleRole: string | null | undefined): boolean => categorieDuRole(cleRole) === "associe";

/** Les entrées d'une rubrique réservée. */
export function entreesDeLaRubrique(rubrique: RubriqueReservee): string[] {
  if (rubrique.entrees) return [...rubrique.entrees];
  const groupe = GROUPES_MODULES.find((g) => g.cle === rubrique.secteur);
  return (groupe?.modules ?? []).map((m) => m.href).filter((href) => !rubrique.ouvertes?.includes(href));
}

/** Les entrées du menu que le rôle ne voit pas. */
export function entreesMasqueesDuRole(cleRole: string | null | undefined): string[] {
  const categorie = categorieDuRole(cleRole);
  if (categorie && (ADMIN as readonly string[]).includes(categorie)) return [];
  const reservees = RUBRIQUES_RESERVEES.filter((r) => !categorie || !r.categories.includes(categorie)).flatMap(entreesDeLaRubrique);
  const retirees = ENTREES_RETIREES.filter((r) => categorie && r.categories.includes(categorie)).map((r) => r.entree);
  const rendues = ENTREES_RENDUES.filter((r) => categorie && r.categories.includes(categorie)).map((r) => r.entrees);
  if (rendues.includes("toutes")) return retirees;
  const ouvertes = new Set(rendues.flat());
  return [...reservees.filter((href) => !ouvertes.has(href)), ...retirees];
}

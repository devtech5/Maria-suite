/**
 * Réglages de l'installation : nom de l'application, domaines d'adresses
 * admis, pays, devise, fuseau, taux de TVA proposé.
 *
 * Une installation ne sert qu'une entreprise (`installerEntreprise` refuse la
 * deuxième) : ces réglages sont donc ceux du PROCESSUS, pas d'une requête.
 * Le serveur les lit en base au démarrage et après chaque modification
 * (`reglages-serveur.ts`) ; le navigateur les reçoit dans le <head>, avant le
 * premier script de l'application, donc avant l'hydratation.
 *
 * Ils vivent sur `globalThis` : Next empaquette le démarrage, les pages et les
 * routes séparément, et une variable de module y existerait en trois
 * exemplaires. Sans réglage chargé, tout vaut ce que MARIA GROUP utilise
 * depuis l'origine : rien ne change chez elle.
 *
 * Fichier sans dépendance ni base : il sert des deux côtés. Rien de
 * confidentiel n'y entre, puisqu'il part au navigateur, même sans session :
 * les adresses admises en exception restent sur le serveur.
 */
import type { ModeMiseAJour } from "./version";

/** Langues des écrans. Le français est la langue du code. */
export const LANGUES = { fr: "Français", en: "English" } as const;
export type Langue = keyof typeof LANGUES;

export interface Reglages {
  /** Nom commercial de l'application : « Maria Suite ». */
  application: string;
  /** Nom court de l'entreprise, dans la barre latérale et sur les écrans d'accès. */
  nomCourt: string;
  /** Raison sociale complète. */
  raisonSociale: string;
  slogan: string;
  /** `maria` : les images de marque de MARIA GROUP ; `propre` : le logo déposé, ou les initiales. */
  marque: "maria" | "propre";
  /** Adresse du logo déposé (route publique), nulle sans logo. */
  logo: string | null;
  couleur: string;
  couleurSecondaire: string;
  /** Domaines des adresses du personnel, sans le « @ ». */
  domaines: string[];
  prefixeMatricule: string;
  /** Dirigeant avec son article : « la Présidente », « le Directeur général ». */
  direction: string;
  /** Organe au-dessus du dirigeant, en tête de l'organigramme ; vide pour aucun. */
  organe: string;
  pays: string;
  /** Code ISO 4217. */
  devise: string;
  fuseau: string;
  langue: Langue;
  /** Taux proposé à la création d'un article ou d'une ligne, en points de base. */
  tauxTva: number;
  /** Règles de gestion changées par l'entreprise (`parametres.ts`). */
  parametres: Record<string, number>;
  /** Intitulés remplacés par l'entreprise : texte affiché → le sien. */
  textes: Record<string, string>;
  /** Fin de la signature au pied des écrans ; vide, le nom de l'application reste seul. */
  mention: string;
  /** Ville du siège : « Fait à … », et l'exemple des formulaires. */
  ville: string;
  /** Comment une nouvelle version arrive aux utilisateurs (`version.ts`). */
  miseAJour: ModeMiseAJour;
}

export const REGLAGES_PAR_DEFAUT: Reglages = {
  application: "Maria Suite",
  nomCourt: "MARIA GROUP",
  raisonSociale: "MARIA GROUP SARL",
  slogan: "Ouvrir les horizons, bâtir avec puissance et détermination",
  marque: "maria",
  logo: null,
  couleur: "#162E49",
  couleurSecondaire: "#BFA169",
  domaines: ["maria-groupe.com"],
  prefixeMatricule: "MG",
  direction: "la Présidente",
  organe: "",
  pays: "CI",
  devise: "XOF",
  fuseau: "Africa/Abidjan",
  langue: "fr",
  tauxTva: 1800,
  parametres: {},
  textes: {},
  mention: "propulsé par Fiessou ERP",
  ville: "Abidjan",
  // Demande du propriétaire (30 décembre 2026) : automatique et sans message chez MARIA GROUP.
  miseAJour: "silencieuse",
};

const porteur = globalThis as { mariaReglages?: Reglages; mariaAdresses?: string[] };

export const reglages = (): Reglages => porteur.mariaReglages ?? REGLAGES_PAR_DEFAUT;

export function poserReglages(r: Reglages | null): void {
  porteur.mariaReglages = r ?? undefined;
}

/** Adresses admises hors domaine (propriétaire de l'installation). Serveur seulement. */
export const adressesException = (): readonly string[] => porteur.mariaAdresses ?? [];

export function poserAdressesException(adresses: string[]): void {
  porteur.mariaAdresses = adresses.map((a) => a.trim().toLowerCase());
}

/** Script du <head> : pose les réglages avant l'application. `<` échappé, un nom ne ferme pas la balise. */
export const scriptReglages = (r: Reglages): string =>
  `globalThis.mariaReglages=${JSON.stringify(r).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, " ")}`;

export const nomApplication = () => reglages().application;
export const fuseauEntreprise = () => reglages().fuseau;
export const tauxTvaDefaut = () => reglages().tauxTva;

/** « 18 », « 19,25 » : le taux proposé, pour une phrase. */
export const tauxTvaTexte = () => String(tauxTvaDefaut() / 100).replace(".", ",");

/** Domaine montré en exemple dans les formulaires. */
export const domainePrincipal = () => reglages().domaines[0] ?? "entreprise.com";

/** « @a.com », ou « @a.com ou @b.com » quand l'entreprise en a plusieurs. */
export const domainesTexte = () => (reglages().domaines.length ? reglages().domaines.map((d) => `@${d}`).join(" ou ") : `@${domainePrincipal()}`);

/**
 * Attribut `pattern` d'un champ d'adresse professionnelle : un des domaines de
 * l'entreprise, majuscules ou non (l'attribut n'a pas d'option « i »).
 */
export const motifAdressePro = () =>
  `[^@\\s]+@(?:${(reglages().domaines.length ? reglages().domaines : [domainePrincipal()])
    .map((d) => [...d].map((c) => (/[a-z]/.test(c) ? `[${c.toUpperCase()}${c}]` : c === "." ? "\\." : c)).join(""))
    .join("|")})`;

/** « la Présidente ». */
export const laDirection = () => reglages().direction;
/** « de la Présidente », « du Directeur général », « de l'Administrateur ». */
export const deLaDirection = () => {
  const d = reglages().direction;
  return d.startsWith("le ") ? `du ${d.slice(3)}` : `de ${d}`;
};

const SYMBOLES: Record<string, string> = { XOF: "FCFA", XAF: "FCFA", EUR: "€", USD: "$", GBP: "£", JPY: "¥", INR: "₹" };

/** Symbole de la devise, tel qu'écrit à côté d'un montant : « FCFA », « € », « MAD ». */
export const symboleDevise = (code: string = reglages().devise): string => SYMBOLES[code] ?? code;

/** Le franc CFA, ouest ou central : même parité fixe avec l'euro, même ordre de prix. */
export const enFrancCfa = (code: string = reglages().devise): boolean => code === "XOF" || code === "XAF";

/** La devise dans une aide à la saisie : « En francs CFA. », « En €. » */
export const nomDevise = (): string => (enFrancCfa() ? "francs CFA" : symboleDevise());

/** Écriture des nombres : « 1 250,50 » en français, « 1,250.50 » en anglais. */
export const localeNombres = (): "fr-FR" | "en-GB" => (reglages().langue === "en" ? "en-GB" : "fr-FR");

/** Symbole abrégé, collé aux montants des phrases et des tableaux : « F » pour le franc CFA, sinon le symbole. */
export const symboleCourt = (code: string = reglages().devise): string => (enFrancCfa(code) ? "F" : symboleDevise(code));

/**
 * Le même format de date partout, à l'heure de l'entreprise. Le fuseau se lit
 * à l'usage et non au chargement du module : changé dans « Pays et langue »,
 * il s'applique sans redémarrer.
 */
export function dateLocale(options: Intl.DateTimeFormatOptions, langue = "fr-FR"): Pick<Intl.DateTimeFormat, "format" | "formatToParts"> {
  const parFuseau = new Map<string, Intl.DateTimeFormat>();
  const choisir = () => {
    const fuseau = fuseauEntreprise();
    let f = parFuseau.get(fuseau);
    if (!f) parFuseau.set(fuseau, (f = new Intl.DateTimeFormat(langue, { ...options, timeZone: fuseau })));
    return f;
  };
  return { format: (d) => choisir().format(d), formatToParts: (d) => choisir().formatToParts(d) };
}

/** Un fuseau que ce moteur connaît, et qui peut s'écrire tel quel dans du SQL. */
export function fuseauValide(fuseau: string): boolean {
  if (!/^[A-Za-z]+(?:[/_+-][A-Za-z0-9]+)*$/.test(fuseau)) return false;
  try {
    new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau });
    return true;
  } catch {
    return false;
  }
}

/** Ville du siège ; vide tant que l'adresse de l'entreprise n'est pas saisie. */
export const villeEntreprise = () => reglages().ville;

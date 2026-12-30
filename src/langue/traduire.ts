/**
 * Langue des écrans.
 *
 * Le français écrit dans le code reste la source ET la clé : le dictionnaire
 * associe chaque texte français à sa traduction. En français, rien n'est
 * chargé et rien n'est traduit : l'application se comporte comme avant.
 *
 * La traduction s'applique à l'affichage (`jsx-runtime.ts`), au moment où un
 * texte entre dans une balise. Un texte absent du dictionnaire reste en
 * français : une traduction incomplète ne casse aucun écran.
 */
import { reglages, type Langue } from "@/lib/reglages";

export type Dictionnaire = Record<string, string>;

interface Index {
  exacts: Map<string, string>;
  /** Gabarits (« Facture {} du {} »), rangés par leurs premières lettres ; "" pour ceux qui commencent par une valeur. */
  gabarits: Map<string, { motif: RegExp; sortie: string }[]>;
  memoire: Map<string, string>;
}

const porteur = globalThis as { mariaTextes?: Dictionnaire; mariaIntitules?: Record<string, string>; mariaIndexTextes?: { source: Dictionnaire; index: Index }; mariaManquants?: Set<string> };

const PREFIXE = 4;
const MEMOIRE_MAX = 5_000;
const LETTRE = /\p{L}{2}/u;

export function poserTextes(textes: Dictionnaire | null): void {
  porteur.mariaTextes = textes ?? undefined;
}

export const langue = (): Langue => reglages().langue ?? "fr";
export const enFrancais = (): boolean => langue() === "fr" || !porteur.mariaTextes;

/** L'intitulé choisi par l'entreprise à la place de celui-ci (Entreprise › Application › Intitulés). */
const propre = (texte: string): string | undefined => {
  const textes = reglages().textes;
  return textes && Object.hasOwn(textes, texte) ? textes[texte] : undefined;
};
const sansIntitules = (): boolean => {
  for (const _ in reglages().textes) return false;
  return true;
};

/** Vrai quand aucun texte ne change à l'affichage : ni traduction, ni intitulé de l'entreprise. */
export const textesIntacts = (): boolean => enFrancais() && sansIntitules();

const resserrer = (t: string) => t.trim().replace(/[\s\u00a0\u202f]+/g, " ");

/**
 * Le texte à montrer pour une phrase entière : traduite d'abord, puis remplacée
 * si l'entreprise a choisi un autre intitulé. `null` si rien ne change.
 */
export function phraseAffichee(texte: string): string | null {
  const phrase = resserrer(texte);
  const traduite = enFrancais() ? null : chercher(phrase);
  return propre(traduite ?? phrase) ?? traduite;
}

const echapper = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function indexer(textes: Dictionnaire): Index {
  const index: Index = { exacts: new Map(), gabarits: new Map(), memoire: new Map() };
  for (const [fr, traduit] of Object.entries(textes)) {
    if (!fr.includes("{}")) {
      index.exacts.set(fr, traduit);
      continue;
    }
    const morceaux = fr.split("{}");
    const cle = morceaux[0].length >= PREFIXE ? morceaux[0].slice(0, PREFIXE) : "";
    const liste = index.gabarits.get(cle) ?? [];
    liste.push({ motif: new RegExp(`^${morceaux.map(echapper).join("(.*?)")}$`, "su"), sortie: traduit });
    index.gabarits.set(cle, liste);
  }
  // Le gabarit au texte le plus long d'abord : le plus précis l'emporte.
  for (const liste of index.gabarits.values()) liste.sort((a, b) => b.motif.source.length - a.motif.source.length);
  return index;
}

function lireIndex(): Index {
  const source = porteur.mariaTextes ?? {};
  if (porteur.mariaIndexTextes?.source !== source) porteur.mariaIndexTextes = { source, index: indexer(source) };
  return porteur.mariaIndexTextes.index;
}

const MOIS: Record<string, string> = {
  janvier: "January", février: "February", mars: "March", avril: "April", mai: "May", juin: "June",
  juillet: "July", août: "August", septembre: "September", octobre: "October", novembre: "November", décembre: "December",
  "janv.": "Jan", "févr.": "Feb", "avr.": "Apr", "juil.": "Jul", "sept.": "Sep", "oct.": "Oct", "nov.": "Nov", "déc.": "Dec",
};
const JOURS: Record<string, string> = {
  lundi: "Monday", mardi: "Tuesday", mercredi: "Wednesday", jeudi: "Thursday", vendredi: "Friday", samedi: "Saturday", dimanche: "Sunday",
  "lun.": "Mon", "mar.": "Tue", "mer.": "Wed", "jeu.": "Thu", "ven.": "Fri", "sam.": "Sat", "dim.": "Sun",
};
const mots = (t: Record<string, string>) => Object.keys(t).map(echapper).join("|");
/** Une date entière et rien d'autre : une phrase saisie par une personne ne se traduit pas à moitié. */
const DATE = new RegExp(`^(?:(${mots(JOURS)}),?)?(?: ?(\\d{1,2})(er)?)?(?: ?(${mots(MOIS)}))?(?: (\\d{4}))?(?:,? (?:à )?(\\d{2}:\\d{2}(?::\\d{2})?))?$`, "iu");

function traduireDate(t: string): string | null {
  const m = DATE.exec(t);
  if (!m || (!m[1] && !m[4])) return null;
  const [, jour, quantieme, , mois, annee, heure] = m;
  const date = [jour && JOURS[jour.toLowerCase()], quantieme, mois && MOIS[mois.toLowerCase()], annee].filter(Boolean).join(" ");
  return heure ? `${date}, ${heure}` : date;
}

/** La traduction d'un texte entier, ou `null` si le dictionnaire ne le connaît pas. */
export function chercher(texte: string): string | null {
  const index = lireIndex();
  const exact = index.exacts.get(texte);
  if (exact !== undefined) return exact;
  for (const cle of [texte.slice(0, PREFIXE), ""]) {
    for (const g of index.gabarits.get(cle) ?? []) {
      const m = g.motif.exec(texte);
      if (!m) continue;
      let i = 0;
      return g.sortie.replace(/\{(\d*)\}/g, (_, rang: string) => {
        const valeur = m[rang ? Number(rang) : ++i] ?? "";
        return index.exacts.get(valeur) ?? traduireDate(valeur) ?? valeur;
      });
    }
  }
  return traduireDate(texte) ?? traduireMorceaux(texte);
}

/**
 * « Affaires en cours : 3 », « Découverte · 0 » : une étiquette connue suivie
 * d'une valeur. Le texte ne change que si un morceau au moins est connu.
 */
function traduireMorceaux(texte: string): string | null {
  for (const [separateur, sortie] of [[" · ", " · "], [" : ", ": "], [" — ", " — "]]) {
    if (!texte.includes(separateur)) continue;
    let connu = false;
    const morceaux = texte.split(separateur).map((m) => {
      const traduit = chercher(m);
      if (traduit !== null) connu = true;
      return traduit ?? m;
    });
    if (connu) return morceaux.join(sortie);
  }
  return null;
}

/** Le texte dans la langue de l'entreprise, sans ses intitulés à elle : ce qu'elle choisit de remplacer. */
export const enLangue = (texte: string): string => (enFrancais() ? texte : (chercher(texte) ?? texte));

/** Traduit un texte affiché. Les espaces de début et de fin sont gardées : elles séparent les morceaux d'une phrase. */
export function traduire(texte: string): string {
  if (textesIntacts() || !LETTRE.test(texte)) return texte;
  if (enFrancais()) {
    const remplace = phraseAffichee(texte);
    return remplace === null ? texte : texte.replace(texte.trim(), () => remplace);
  }
  const { memoire } = lireIndex();
  if (porteur.mariaIntitules !== reglages().textes) {
    // Les phrases déjà rendues portent les anciens intitulés.
    porteur.mariaIntitules = reglages().textes;
    memoire.clear();
  }
  const connu = memoire.get(texte);
  if (connu !== undefined) return connu;
  const coeur = texte.trim();
  const traduit = phraseAffichee(coeur);
  if (traduit === null) porteur.mariaManquants?.add(coeur);
  const resultat = traduit === null ? texte : texte.replace(coeur, () => traduit);
  if (memoire.size >= MEMOIRE_MAX) memoire.clear();
  memoire.set(texte, resultat);
  return resultat;
}

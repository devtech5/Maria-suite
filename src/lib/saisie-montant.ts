/**
 * Montants tapés au clavier, dans la devise de l'entreprise.
 *
 * Un montant voyage en ENTIER, dans la plus petite unité de sa devise : le
 * franc pour XOF, le centime pour EUR. Ce fichier est le seul passage entre ce
 * qui se tape (« 1 250,50 ») et ce qui se garde (125050). Un formulaire qui
 * lirait un montant autrement se tromperait d'un facteur cent hors zone franc :
 * `tests/montants-passage.test.ts` le refuse.
 *
 * Il sert des deux côtés, navigateur et serveur, et lit la devise à l'usage.
 */
import { exponentOf } from "./money";
import { reglages } from "./reglages";

/** Décimales de la devise de l'entreprise : 0 pour le franc CFA, 2 pour l'euro. */
export const decimalesDevise = (): number => exponentOf(reglages().devise);

/** Des points de milliers bien placés : « 1.250.000 ». « 10.5 » n'en est pas, et ne devient pas 105. */
const GROUPES = /^\d{1,3}(\.\d{3})+$/;
/** En anglais, les milliers se séparent par des virgules : « 12,500 » y vaut douze mille cinq cents. */
const GROUPES_ANGLAIS = /^\d{1,3}(,\d{3})+$/;
const enAnglais = () => reglages().langue === "en";

/** Une unité affichée, dans l'unité gardée : 1 pour le franc CFA, 100 pour l'euro. */
export const uniteDevise = (): number => 10 ** decimalesDevise();

/**
 * « 10 000 000 » donne 10000000 en francs CFA ; « 1 250,5 » donne 125050 en euros.
 *
 * Espaces, espaces insécables (fines ou non) et points de milliers sont
 * ignorés. Dans une devise à centimes, la virgule ou le point suivi d'au plus
 * deux chiffres en fin sépare les centimes. Vide donne `null` ; tout autre
 * texte donne `NaN`, que le serveur refuse avec un message lisible.
 */
export function montantSaisi(texte: string): number | null {
  let brut = texte.replace(/\s/g, "");
  if (brut === "") return null;
  const n = decimalesDevise();
  if (enAnglais()) {
    const [tete, ...reste] = brut.split(".");
    if (reste.length <= 1 && GROUPES_ANGLAIS.test(tete)) brut = [tete.replace(/,/g, ""), ...reste].join(".");
  }
  if (n === 0) {
    // « 12 500,00 » : des zéros après la virgule ne disent rien de plus.
    const entier = brut.replace(/,0+$/, "");
    return /^\d+$/.test(entier) || GROUPES.test(entier) ? borne(Number(entier.replace(/\./g, ""))) : Number.NaN;
  }
  const m = new RegExp(`^(.*?)(?:[.,](\\d{0,${n}}))?$`).exec(brut);
  if (!m) return Number.NaN;
  const [, tete, decimales = ""] = m;
  // Ce qui reste devant : des chiffres nus, ou des milliers bien groupés.
  // En anglais, « 1.250 » ne se lit ni 1 250 ni 1,25 sans deviner : il se refuse.
  if (!/^\d+$/.test(tete) && (enAnglais() || !GROUPES.test(tete)) && !(decimales !== "" && /^\d{1,3}(,\d{3})+$/.test(tete)) && !(tete === "" && decimales !== "")) return Number.NaN;
  return borne(Number(`${tete.replace(/[.,]/g, "") || "0"}${decimales.padEnd(n, "0")}`));
}

const borne = (v: number) => (Number.isSafeInteger(v) ? v : Number.NaN);

/** Comme `montantSaisi`, signe compris : « -15 000 », « − 15 000 ». */
export function montantSigneSaisi(texte: string): number | null {
  const t = texte.trim();
  const negatif = /^[-−]/.test(t);
  const v = montantSaisi(negatif ? t.slice(1) : t);
  if (negatif && v === null) return Number.NaN;
  return v && negatif ? -v : v;
}

/** Montant obligatoire à zéro près : vide vaut zéro, illisible reste `NaN`. */
export const montantOuZero = (texte: string): number => montantSaisi(texte) ?? 0;

/**
 * L'inverse, pour préremplir un champ : 125050 donne « 1250,50 » en euros,
 * 2900 donne « 2900 » en francs. Sans espace : le texte se corrige au clavier.
 */
export function montantEnSaisie(montant: number | null | undefined): string {
  if (montant === null || montant === undefined) return "";
  const n = decimalesDevise();
  if (n === 0) return String(montant);
  const chiffres = String(Math.abs(montant)).padStart(n + 1, "0");
  const entier = chiffres.slice(0, -n);
  const decimales = chiffres.slice(-n);
  return `${montant < 0 ? "-" : ""}${entier}${/^0+$/.test(decimales) ? "" : `${enAnglais() ? "." : ","}${decimales}`}`;
}

/** Clavier du téléphone : chiffres seuls en francs, avec la virgule quand la devise a des centimes. */
export const clavierMontant = (): "numeric" | "decimal" => (decimalesDevise() === 0 ? "numeric" : "decimal");

/** Montant pour un tableur : un nombre en unités de la devise, 125050 donne 1250.5. */
export const enUnites = (montant: number): number => montant / uniteDevise();

/**
 * Une quantité tapée, avec un point pour décimale : « 12,5 » donne « 12.5 ».
 *
 * En anglais, « 12,500 » vaut douze mille cinq cents et non douze et demi :
 * ses virgules de milliers s'enlèvent. À passer avant toute lecture d'une
 * quantité, sinon la même saisie changerait de valeur d'un facteur mille.
 */
export const decimaleEnPoint = (texte: string): string =>
  enAnglais() && /^[-−]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(texte.trim()) ? texte.replace(/,/g, "") : texte.replace(",", ".");

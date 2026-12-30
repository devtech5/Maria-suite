/**
 * Relève les textes français affichés que le dictionnaire anglais ne connaît
 * pas encore, dans la forme exacte que l'écran leur donne.
 *
 *   pnpm textes                 le nombre de textes manquants, par dossier
 *   pnpm textes src/app/(gestion)/achats src/modules/achats
 *
 * Un gabarit (`Facture ${n}`) et une phrase coupée par des valeurs sortent
 * avec `{}` à la place de chaque valeur.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

import { TEXTES_EN } from "../langue/en";

const MOT = /\p{L}{2}/u;
const ATTRIBUTS_TECHNIQUES = /^(className|name|id|type|href|src|d|viewBox|role|htmlFor|value|key|ton|inputMode|autoComplete|stroke\w*|fill|accept|method|rel|target|variante|genre|cle|classe|action|pattern|as|dateTime|lang|width|height|style|data-.*|aria-(labelledby|describedby|controls|live|current|haspopup|hidden|pressed|expanded|selected))$/;
/** Appels dont les textes ne s'affichent pas : base, dates, sélecteurs. */
const APPELS_MUETS = /(^|\.)(sql|eq|execute|startsWith|endsWith|includes|split|join|replace|replaceAll|match|test|querySelector\w*|addEventListener|get|set|has|append|getItem|setItem|cookies|headers|peut|exiger\w*|refusDroit|index|check|uniqueIndex|pgEnum|text|text\w*|pgTable|DateTimeFormat|NumberFormat|toLocale\w+|dateLocale|RegExp)$/;

const fichiers = (chemin: string): string[] =>
  statSync(chemin).isFile() ? [chemin] : readdirSync(chemin).flatMap((e) => fichiers(join(chemin, e))).filter((f) => /\.tsx?$/.test(f) && !/schema\.ts$|\.d\.ts$/.test(f));

const net = (t: string) => t.replace(/[\s\u00a0\u202f]+/g, " ").trim();
/** Le texte d'un JSX tel que le compilateur le garde : lignes jointes, bords de ligne retirés. */
const texteJsx = (t: string) => {
  const lignes = t.split("\n");
  return lignes.map((l, i) => (i > 0 ? l.trimStart() : l)).map((l, i) => (i < lignes.length - 1 ? l.trimEnd() : l)).filter((l) => l !== "").join(" ");
};
const decoder = (t: string) => t.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

export function relever(fichier: string): Set<string> {
  const trouves = new Set<string>();
  const source = ts.createSourceFile(fichier, readFileSync(fichier, "utf8"), ts.ScriptTarget.Latest, true, fichier.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const garder = (t: string) => {
    const texte = net(t);
    if (MOT.test(texte.replace(/\{\}/g, "")) && !/var\(--|rounded|\bpx-|\btext-\[|^https?:|^[a-z][\w.:/-]*$|\|.*\||^(Escape|Shift|Control|Alt|Meta|Tab|CapsLock|Enter|Home|End|Page(Up|Down)|Arrow\w+|Content-Type)$|^(circle|rotate|translate)\(|hover:|^@page|^\/[a-z]|^\d+mm$|tabular-nums/.test(texte)) trouves.add(texte);
  };
  /** Une chaîne isolée ne compte que si elle se lit : majuscule ou espace, et pas un code. */
  const lisible = (t: string) => /^[\p{Lu}«]/u.test(t.trim()) ? /\p{Ll}/u.test(t) : /\p{Ll} \p{Ll}/u.test(t) && /[À-ÿ' ]/.test(t) && !/^[a-z0-9:[\]()_/%.-]+( [a-z0-9:[\]()_/%.,-]+)*$/.test(t);

  const visiter = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isTypeNode(n) || ts.isTaggedTemplateExpression(n)) return;
    if (ts.isJsxElement(n) || ts.isJsxFragment(n)) {
      const pleins = n.children.filter((c) => !(ts.isJsxText(c) && texteJsx(c.text) === "") && !(ts.isJsxExpression(c) && !c.expression));
      const seules = pleins.every((c) => ts.isJsxText(c) || (ts.isJsxExpression(c) && !contientJsx(c)));
      if (seules && pleins.length > 1 && pleins.some((c) => ts.isJsxText(c))) garder(pleins.map((c) => (ts.isJsxText(c) ? decoder(texteJsx(c.text)) : ts.isJsxExpression(c) && c.expression && ts.isStringLiteral(c.expression) ? c.expression.text : "{}")).join(""));
      else for (const c of pleins) if (ts.isJsxText(c)) garder(decoder(texteJsx(c.text)));
    } else if (ts.isJsxAttribute(n)) {
      if (ATTRIBUTS_TECHNIQUES.test(n.name.getText())) return;
      if (n.initializer && ts.isStringLiteral(n.initializer)) garder(decoder(n.initializer.text));
    } else if (ts.isTemplateExpression(n)) {
      const t = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join("{}");
      if (/\p{Ll}{2,}/u.test(t) && (/ \p{Ll}{2,}|\p{Ll}{2,} |^\p{Lu}/u.test(t))) garder(t);
    } else if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && !ts.isJsxAttribute(n.parent) && !(ts.isPropertyAssignment(n.parent) && n.parent.name === n) && lisible(n.text)) garder(n.text);
    if (ts.isCallExpression(n) && APPELS_MUETS.test(n.expression.getText())) return;
    ts.forEachChild(n, visiter);
  };
  const contientJsx = (n: ts.Node): boolean => ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n) || (ts.forEachChild(n, (c) => contientJsx(c) || undefined) ?? false);
  visiter(source);
  return trouves;
}

/** Une clé qui n'est qu'un gabarit de valeurs n'a rien à traduire. */
const manquants = (chemin: string) => [...new Set(fichiers(chemin).flatMap((f) => [...relever(f)]))].filter((t) => !(t in TEXTES_EN));

const chemins = process.argv.slice(2).filter((c) => existsSync(c));
if (chemins.length > 0) {
  for (const t of new Set(chemins.flatMap(manquants))) console.log(t);
} else {
  const dossiers = ["src/components", "src/modules", "src/app", "src/app/(gestion)"].flatMap((d) => readdirSync(d).map((e) => join(d, e))).filter((d) => d !== "src/app/(gestion)" && !d.includes("modules/guide"));
  const comptes = [...dossiers, "src/lib"].map((d) => [d, manquants(d).length] as const).sort((a, b) => b[1] - a[1]);
  for (const [d, n] of comptes) if (n > 0) console.log(String(n).padStart(6), d);
  console.log(String(comptes.reduce((s, c) => s + c[1], 0)).padStart(6), "au total");
}

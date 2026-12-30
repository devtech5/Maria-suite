import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/** Trop petits pour une feuille A4 : ils portent leur propre habillage. */
const HORS_FEUILLE = ["badge-visiteur", "carte-visite", "etiquette-courrier"];
const PAPIER = /<(PapierEnTete|EnTeteDocument)\b/;

const pages = (dossier: string): string[] =>
  readdirSync(dossier, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? pages(join(dossier, e.name)) : e.name === "page.tsx" ? [join(dossier, e.name)] : []));

/** Le papier est dans le fichier, ou dans un composant qu'il importe, à trois niveaux au plus. */
function porteLePapier(fichier: string, niveau = 0): boolean {
  const source = readFileSync(fichier, "utf8");
  if (PAPIER.test(source)) return true;
  if (niveau === 3) return false;
  return [...source.matchAll(/from "@\/(components\/[^"]+)"/g)]
    .map((m) => `src/${m[1]}.tsx`)
    .some((f) => existsSync(f) && porteLePapier(f, niveau + 1));
}

describe("papier à en-tête", () => {
  it("la coque de gestion le pose sur tout écran imprimé", () => {
    expect(readFileSync("src/app/(gestion)/layout.tsx", "utf8")).toMatch(/<PapierImpression [^>]*>\{children\}/);
  });

  it("chaque pièce à imprimer le porte", () => {
    const sans = pages("src/app/imprimer").filter((f) => {
      if (HORS_FEUILLE.some((h) => f.includes(`/${h}/`))) return false;
      const source = readFileSync(f, "utf8");
      const renvoi = /\bredirect\(/.test(source) && !source.includes("return (");
      return !renvoi && !porteLePapier(f);
    });
    expect(sans).toEqual([]);
  });
});

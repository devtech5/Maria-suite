import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Un montant affiché ou lu hors des fonctions communes se trompe d'un facteur
 * cent dès que la devise a des centimes, sans que rien ne casse en francs CFA.
 * Ce test relit donc le code et refuse les raccourcis.
 */
const RACINE = join(process.cwd(), "src");
const fichiers = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? fichiers(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
const code = fichiers(RACINE)
  .filter((p) => !/modules\/guide\//.test(p))
  .map((p) => ({ nom: p.slice(RACINE.length + 1), lignes: readFileSync(p, "utf8").split("\n") }));

function trouver(motif: RegExp, sauf?: RegExp): string[] {
  return code.flatMap((f) => f.lignes.flatMap((l, i) => (motif.test(l) && !sauf?.test(l) ? [`${f.nom}:${i + 1} ${l.trim().slice(0, 140)}`] : [])));
}

describe("les montants passent par les fonctions communes", () => {
  it("aucun « F » écrit en dur après un montant : `symboleCourt()`", () => {
    expect(trouver(/\}[ \u00a0\u202f]F(?![\w-])/)).toEqual([]);
  });

  it("aucun montant affiché par `toLocaleString` : `fmt`", () => {
    expect(trouver(/(montant|prix|reste|solde|total\w*|budget|salaire|encaisse|engage)\)?\.toLocaleString\("fr-FR"\)/i)).toEqual([]);
  });

  it("aucun champ de montant au clavier d'entiers : `clavierMontant()`", () => {
    expect(trouver(/name="(montant\w*|prix\w*|cout\w*|budget\w*|caution|salaire\w*|valeur\w*|tarif|frais|plafond\w*|debourse\w*|avance[A-Z]\w*Demarrage)"[^>]*inputMode="numeric"/)).toEqual([]);
    expect(trouver(/name="(montant|prix|cout|budget|salaire)\w*"[^>]*type="number"|type="number"[^>]*name="(montant|prix|cout|budget|salaire)\w*"/)).toEqual([]);
  });

  it("aucun montant lu par `Number` sur le texte tapé : `montantSaisi`", () => {
    expect(trouver(/Number\((?:\w+\.)*(montant|prix|cout|budget|salaire|solde)\w*\.replace/i)).toEqual([]);
  });
});

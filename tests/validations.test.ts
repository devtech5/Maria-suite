import { describe, expect, it } from "vitest";

import { droitConnu } from "@/lib/droits/catalogue";
import { moisGlissants, remplir, variation, libelleMois } from "@/lib/series-mensuelles";
import { CATEGORIES_VALIDATION, categoriesVisibles, ordonner, recapituler } from "@/modules/validations/regles";

describe("catalogue des validations", () => {
  it("ne cite que des droits connus, des clés uniques et des statuts disjoints", () => {
    expect(new Set(CATEGORIES_VALIDATION.map((c) => c.cle)).size).toBe(CATEGORIES_VALIDATION.length);
    for (const c of CATEGORIES_VALIDATION) {
      expect(droitConnu(c.droit)).toBe(true);
      const tous = [...c.attente, ...c.validees, ...c.rejetees];
      expect(new Set(tous).size).toBe(tous.length);
      expect(c.table).toMatch(/^[a-z_]+$/);
    }
  });

  it("ne montre que ce que la session peut décider, module ouvert", () => {
    expect(categoriesVisibles(["conges.valider"]).map((c) => c.cle)).toEqual(["conges", "permissions"]);
    expect(categoriesVisibles(["conges.valider"], () => false)).toEqual([]);
    expect(categoriesVisibles([])).toEqual([]);
  });
});

describe("recapituler", () => {
  it("additionne et calcule le taux de validation en entier", () => {
    const r = recapituler([
      { cle: "a", enAttente: 3, valideesDuMois: 2, rejeteesDuMois: 1 },
      { cle: "b", enAttente: 0, valideesDuMois: 0, rejeteesDuMois: 0 },
    ]);
    expect(r).toEqual({ enAttente: 3, valideesDuMois: 2, rejeteesDuMois: 1, tauxValidation: 67, categoriesEnAttente: 1 });
  });

  it("n'invente pas de taux sans décision", () => {
    expect(recapituler([]).tauxValidation).toBeNull();
  });

  it("met en tête les catégories les plus chargées, puis l'ordre du catalogue", () => {
    const liste = ordonner([
      { cle: "paie", enAttente: 0 },
      { cle: "conges", enAttente: 2 },
      { cle: "bons-caisse", enAttente: 0 },
    ]);
    expect(liste.map((l) => l.cle)).toEqual(["conges", "bons-caisse", "paie"]);
  });
});

describe("séries mensuelles", () => {
  it("donne les n derniers mois, à cheval sur l'année", () => {
    expect(moisGlissants("2026-02-15", 4)).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(libelleMois("2026-12")).toBe("déc.");
  });

  it("remplit les mois vides de zéro", () => {
    expect(remplir(["2026-01", "2026-02", "2026-03"], [{ mois: "2026-03", total: 500 }, { mois: "2026-01", total: 200 }])).toEqual([200, 0, 500]);
  });

  it("calcule la variation sur le mois précédent, nulle depuis zéro", () => {
    expect(variation([100, 150])).toBe(50);
    expect(variation([0, 150])).toBeNull();
    expect(variation([200, 100])).toBe(-50);
  });
});

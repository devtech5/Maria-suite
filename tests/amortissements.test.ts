import { describe, expect, it } from "vitest";

import { estEquilibree } from "@/lib/comptabilite/ecritures";
import { cumulAu, dotationDe, ecritureDotations, refusPlan, tableauAmortissement, type PlanAmortissement } from "@/modules/comptabilite/amortissements-regles";

const NEUF: PlanAmortissement = { valeur: 9_000_000, valeurResiduelle: 0, miseEnService: "2027-01-01", dureeMois: 36, repriseExercice: null, cumulAnterieur: 0, sortieLe: null };

describe("amortissement linéaire", () => {
  it("répartit une annuité pleine par exercice", () => {
    expect(tableauAmortissement(NEUF)).toEqual([
      { exercice: "2027", dotation: 3_000_000, cumul: 3_000_000, valeurNette: 6_000_000 },
      { exercice: "2028", dotation: 3_000_000, cumul: 6_000_000, valeurNette: 3_000_000 },
      { exercice: "2029", dotation: 3_000_000, cumul: 9_000_000, valeurNette: 0 },
    ]);
  });

  it("proratise la première année et solde la dernière", () => {
    const t = tableauAmortissement({ ...NEUF, miseEnService: "2027-07-01" });
    expect(t.map((l) => l.dotation)).toEqual([1_500_000, 3_000_000, 3_000_000, 1_500_000]);
    expect(dotationDe({ ...NEUF, miseEnService: "2027-12-31" }, "2027")).toBe(8_333);
  });

  it("ne perd aucun franc, quels que soient la valeur et le jour", () => {
    for (const [valeur, miseEnService, dureeMois, valeurResiduelle] of [
      [1_000_001, "2027-03-17", 36, 0],
      [7_777_777, "2024-02-29", 60, 777],
      [100, "2027-05-31", 120, 1],
    ] as const) {
      const t = tableauAmortissement({ ...NEUF, valeur, miseEnService, dureeMois, valeurResiduelle });
      expect(t.reduce((s, l) => s + l.dotation, 0)).toBe(valeur - valeurResiduelle);
      expect(t.at(-1)!.valeurNette).toBe(valeurResiduelle);
    }
  });

  it("reprend un bien déjà amorti ailleurs sur la durée qui reste", () => {
    const repris = { ...NEUF, miseEnService: "2025-01-01", dureeMois: 60, valeur: 10_000_000, repriseExercice: "2027", cumulAnterieur: 4_000_000 };
    expect(dotationDe(repris, "2026")).toBe(0);
    expect(tableauAmortissement(repris).map((l) => [l.exercice, l.dotation])).toEqual([["2027", 2_000_000], ["2028", 2_000_000], ["2029", 2_000_000]]);
    // Durée échue avant la reprise : le reste part d'un coup.
    expect(tableauAmortissement({ ...repris, dureeMois: 12 })).toEqual([{ exercice: "2027", dotation: 6_000_000, cumul: 10_000_000, valeurNette: 0 }]);
  });

  it("s'arrête à la sortie du bien", () => {
    const cede = { ...NEUF, sortieLe: "2028-06-30" };
    expect(tableauAmortissement(cede).map((l) => l.dotation)).toEqual([3_000_000, 1_500_000]);
    expect(cumulAu(cede, "2035")).toBe(4_500_000);
  });

  it("refuse un plan qui ne tient pas", () => {
    expect(refusPlan(NEUF)).toBeNull();
    expect(refusPlan({ ...NEUF, valeur: 0 })).toMatch(/valeur/);
    expect(refusPlan({ ...NEUF, valeurResiduelle: 9_000_000 })).toMatch(/résiduelle/);
    expect(refusPlan({ ...NEUF, dureeMois: 6 })).toMatch(/durée/);
    expect(refusPlan({ ...NEUF, repriseExercice: "2027" })).toMatch(/suivre/);
    expect(refusPlan({ ...NEUF, cumulAnterieur: 10 })).toMatch(/premier exercice/);
    expect(refusPlan({ ...NEUF, sortieLe: "2026-01-01" })).toMatch(/sortie/);
  });

  it("passe une seule écriture équilibrée, une ligne par compte", () => {
    const e = ecritureDotations({ exercice: "2027", piece: "AMO-2027", dotations: [{ categorie: "transport", montant: 10 }, { categorie: "transport", montant: 5 }, { categorie: "logiciel", montant: 7 }] });
    expect(estEquilibree(e)).toBe(true);
    expect(e.lignes.map((l) => [l.compte, l.debit, l.credit])).toEqual([["6812", 7, 0], ["6813", 15, 0], ["2813", 0, 7], ["2845", 0, 15]]);
  });
});

import { describe, expect, it } from "vitest";

import { avecSolde, bornesFiches, compenserCorrections, emploiDesSorties, familleDepense, modePaiement, repartir, syntheseParMois, type LigneCaisse, type LigneDepense } from "@/modules/comptabilite/fiches-regles";

const depense = (cle: string, date: string, montant: number, plus: Partial<LigneDepense> = {}): LigneDepense => ({
  cle, date, regroupement: null, numero: cle, nature: "Achat", famille: "Autres charges", montant, mode: "Espèces", especes: true, piece: "", preuve: null, beneficiaire: "", lien: null, ...plus,
});
const caisse = (date: string, entree: number, sortie: number, dep = false): LigneCaisse => ({
  cle: `${date}-${entree}-${sortie}`, date, caisse: "Caisse", numero: "", designation: "", entree, sortie, depense: dep, beneficiaire: "", signe: false, lien: null,
});

describe("fiche de dépenses", () => {
  it("montre une pièce corrigée une seule fois, au montant net", () => {
    const l = compenserCorrections([
      depense("a", "2026-12-01", 100, { regroupement: "bon:1", numero: "BC-1" }),
      depense("b", "2026-12-04", -100, { regroupement: "bon:1", numero: "BC-1-2" }),
      depense("c", "2026-12-04", 120, { regroupement: "bon:1", numero: "BC-1-3" }),
    ]);
    expect(l).toMatchObject([{ date: "2026-12-01", numero: "BC-1", montant: 120 }]);
  });
  it("fait disparaître une pièce annulée le même mois, mais laisse le mois passé intact", () => {
    const piece = { regroupement: "bon:1" };
    expect(compenserCorrections([depense("a", "2026-12-01", 100, piece), depense("b", "2026-12-04", -100, piece)])).toEqual([]);
    expect(compenserCorrections([depense("a", "2026-11-30", 100, piece), depense("b", "2026-12-04", -100, piece)]).map((l) => l.montant)).toEqual([100, -100]);
  });
  it("nomme le mode et la famille d'après les comptes", () => {
    expect(modePaiement("571", null)).toBe("Espèces");
    expect(modePaiement("5521", { nature: "mobile_money", nom: "Portefeuille", etablissement: "Wave" })).toBe("Wave");
    expect(familleDepense("401")).toBe("Factures fournisseurs");
    expect(familleDepense("422")).toBe("Salaires et charges sociales");
    expect(familleDepense("4711")).toBe("À classer");
  });
  it("répartit sans rien perdre", () => {
    const r = repartir([depense("a", "2026-12-01", 600), depense("b", "2026-12-02", 1000, { mode: "Wave" }), depense("c", "2026-12-03", 400)], "mode");
    expect(r).toEqual([{ libelle: "Espèces", nombre: 2, montant: 1000, part: 5000 }, { libelle: "Wave", nombre: 1, montant: 1000, part: 5000 }]);
  });
});

describe("fiche de caisse et synthèse", () => {
  const lignes = [caisse("2026-11-03", 500_000, 0), caisse("2026-12-01", 0, 10_000, true), caisse("2026-12-22", 0, 30_100)];
  it("fait courir le solde depuis l'ouverture", () => {
    expect(avecSolde(1_000, lignes).map((l) => l.solde)).toEqual([501_000, 491_000, 460_900]);
  });
  it("enchaîne les soldes d'un mois sur l'autre, mois vides compris", () => {
    expect(syntheseParMois(["2026-10", "2026-11", "2026-12"], 1_000, [depense("a", "2026-12-01", 10_000)], lignes)).toEqual([
      { mois: "2026-10", depenses: 0, entrees: 0, sorties: 0, solde: 1_000 },
      { mois: "2026-11", depenses: 0, entrees: 500_000, sorties: 0, solde: 501_000 },
      { mois: "2026-12", depenses: 10_000, entrees: 0, sorties: 40_100, solde: 460_900 },
    ]);
  });
  it("sépare les dépenses des autres sorties", () => {
    expect(emploiDesSorties(lignes)).toEqual({ depenses: 10_000, autres: 30_100 });
  });
  it("borne un mois à son dernier jour", () => {
    expect(bornesFiches(2028, 2)).toEqual({ du: "2028-02-01", au: "2028-02-29" });
    expect(bornesFiches(2026, null)).toEqual({ du: "2026-01-01", au: "2026-12-31" });
  });
});

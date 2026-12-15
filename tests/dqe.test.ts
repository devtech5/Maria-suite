import { describe, expect, it } from "vitest";

import {
  chiffrerDqe,
  fmtQuantite,
  lireCoefficientBp,
  lireCollage,
  lireFrancs,
  lireQuantite,
  lireUnite,
  montantPoste,
  prixPropose,
  refusOuvrage,
  refusPoste,
  tauxMargeBp,
  type Poste,
} from "@/modules/projets/dqe-regles";

const poste = (p: Partial<Poste> & Pick<Poste, "lot" | "rang">): Poste => ({
  id: `${p.lot}-${p.rang}`,
  code: null,
  designation: "Poste",
  unite: "m3",
  quantiteMilliemes: 1_000,
  prixUnitaire: 1_000,
  debourseUnitaire: 0,
  ...p,
});

describe("lectures de saisie", () => {
  it("lit une quantité française en millièmes", () => {
    expect(lireQuantite("12,5")).toBe(12_500);
    expect(lireQuantite("1 254.300")).toBe(1_254_300);
    expect(lireQuantite("3")).toBe(3_000);
    expect(lireQuantite("0,0005")).toBeNull();
    expect(lireQuantite("-2")).toBeNull();
    expect(lireQuantite("abc")).toBeNull();
  });

  it("lit un prix en francs entiers, décimales nulles tolérées", () => {
    expect(lireFrancs("85 000")).toBe(85_000);
    expect(lireFrancs("12 500,00")).toBe(12_500);
    expect(lireFrancs("12,5")).toBeNull();
  });

  it("lit un coefficient en points de base", () => {
    expect(lireCoefficientBp("1,30")).toBe(13_000);
    expect(lireCoefficientBp("1.255")).toBe(12_550);
    expect(lireCoefficientBp("x")).toBeNull();
  });

  it("reconnaît les unités tapées ou collées", () => {
    expect(lireUnite("M³")).toBe("m3");
    expect(lireUnite("m2")).toBe("m2");
    expect(lireUnite("ML")).toBe("ml");
    expect(lireUnite("Forfait")).toBe("ff");
    expect(lireUnite("u")).toBe("u");
    expect(lireUnite("brouette")).toBeNull();
  });

  it("affiche une quantité sans flottant", () => {
    expect(fmtQuantite(12_500)).toBe("12,5");
    expect(fmtQuantite(3_000)).toBe("3");
    expect(fmtQuantite(1_254_305).replace(/\s| | /g, " ")).toBe("1 254,305");
  });
});

describe("montants", () => {
  it("multiplie quantité et prix unitaire, arrondi au franc", () => {
    expect(montantPoste(12_500, 85_000)).toBe(1_062_500);
    expect(montantPoste(333, 10)).toBe(3); // 3,33 F
    expect(montantPoste(1_500, 3)).toBe(5); // 4,5 F arrondi au-dessus
  });

  it("reste exact au-delà de 2^53 en produit intermédiaire", () => {
    expect(montantPoste(900_000_000, 9_000_000_000)).toBe(8_100_000_000_000_000);
  });

  it("propose le prix du déboursé sec et du coefficient", () => {
    expect(prixPropose({ materiaux: 60_000, mainOeuvre: 15_000, materiel: 5_000 }, 13_000)).toBe(104_000);
    expect(prixPropose({ materiaux: 1, mainOeuvre: 0, materiel: 0 }, 13_000)).toBe(1);
  });

  it("calcule le taux de marge sur le prix de vente, perte comprise", () => {
    expect(tauxMargeBp(104_000, 80_000)).toBe(2_307);
    expect(tauxMargeBp(80_000, 100_000)).toBe(-2_500);
    expect(tauxMargeBp(0, 10)).toBeNull();
  });
});

describe("chiffrage du DQE", () => {
  const postes: Poste[] = [
    poste({ lot: "gros_oeuvre", rang: 2, quantiteMilliemes: 2_000, prixUnitaire: 10_000, debourseUnitaire: 7_000 }),
    poste({ lot: "terrassement", rang: 1, quantiteMilliemes: 10_000, prixUnitaire: 2_500 }),
    poste({ lot: "gros_oeuvre", rang: 1, quantiteMilliemes: 1_500, prixUnitaire: 85_000, debourseUnitaire: 60_000 }),
  ];
  const d = chiffrerDqe(postes, 1_800);

  it("range par lot dans l'ordre du chantier et numérote", () => {
    expect(d.lots.map((l) => l.lot)).toEqual(["terrassement", "gros_oeuvre"]);
    expect(d.lots[1].postes.map((p) => p.numero)).toEqual(["2.1", "2.2"]);
    expect(d.lots[1].postes[0].rang).toBe(1);
  });

  it("totalise lots, HT, TVA et TTC sans perdre un franc", () => {
    expect(d.lots[0].montant).toBe(25_000);
    expect(d.lots[1].montant).toBe(127_500 + 20_000);
    expect(d.totalHt).toBe(172_500);
    expect(d.tva).toBe(31_050);
    expect(d.totalTtc).toBe(203_550);
  });

  it("compte la marge sur les seuls postes au déboursé connu", () => {
    expect(d.debourse).toBe(90_000 + 14_000);
    expect(d.marge).toBe(147_500 - 104_000);
    expect(d.postesSansDebourse).toBe(1);
  });

  it("rend un DQE vide à zéro", () => {
    expect(chiffrerDqe([], 1_800)).toMatchObject({ lots: [], totalHt: 0, tva: 0, totalTtc: 0 });
  });
});

describe("refus", () => {
  const ouvrage = {
    code: "GO-010",
    lot: "gros_oeuvre",
    designation: "Béton armé pour poteaux",
    unite: "m3",
    materiaux: 60_000,
    mainOeuvre: 15_000,
    materiel: 5_000,
    coefficientBp: 13_000,
    prixUnitaire: 104_000,
  };

  it("accepte un ouvrage complet", () => {
    expect(refusOuvrage(ouvrage)).toBeNull();
  });

  it("refuse code, lot, unité, coefficient ou prix fautifs", () => {
    expect(refusOuvrage({ ...ouvrage, code: "GO 010" })).toMatch(/Code/);
    expect(refusOuvrage({ ...ouvrage, lot: "piscine" })).toMatch(/lot/);
    expect(refusOuvrage({ ...ouvrage, unite: "sac" })).toMatch(/unité/);
    expect(refusOuvrage({ ...ouvrage, coefficientBp: 40_000 })).toMatch(/Coefficient/);
    expect(refusOuvrage({ ...ouvrage, prixUnitaire: 0 })).toMatch(/Prix/);
    expect(refusOuvrage({ ...ouvrage, materiaux: -1 })).toMatch(/Matériaux/);
  });

  it("refuse un poste hors bornes", () => {
    const p = { lot: "vrd", designation: "Caniveau", unite: "ml", quantiteMilliemes: 1_000, prixUnitaire: 15_000, debourseUnitaire: 0 };
    expect(refusPoste(p)).toBeNull();
    expect(refusPoste({ ...p, quantiteMilliemes: 2_000_000_000 })).toMatch(/Quantité/);
    expect(refusPoste({ ...p, designation: "x" })).toMatch(/Désignation/);
  });
});

describe("collage depuis un tableur", () => {
  it("lit les lignes copiées d'Excel, numéro et montant tolérés", () => {
    const texte = [
      "N°\tDésignation\tU\tQté\tPU\tMontant",
      "1.1\tFouilles en rigole\tm3\t45,5\t3 500\t159 250",
      "Béton de propreté\tm³\t4\t65 000",
      "",
      "Sous-total terrassement\t\t\t\t\t159 250",
    ].join("\n");
    const l = lireCollage(texte);
    expect(l.lignes).toEqual([
      { ligne: 2, designation: "Fouilles en rigole", unite: "m3", quantiteMilliemes: 45_500, prixUnitaire: 3_500 },
      { ligne: 3, designation: "Béton de propreté", unite: "m3", quantiteMilliemes: 4_000, prixUnitaire: 65_000 },
    ]);
    expect(l.refus.map((r) => r.ligne)).toEqual([1, 5]);
  });

  it("accepte le point-virgule d'un CSV", () => {
    expect(lireCollage("Enduit ciment;m2;120;2 800").lignes[0]).toMatchObject({ unite: "m2", quantiteMilliemes: 120_000, prixUnitaire: 2_800 });
  });
});

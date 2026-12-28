import { describe, expect, it } from "vitest";

import { manqueBudget, partBp, posteDuCompte, rentabilite, type DonneesChantier } from "@/modules/comptabilite/chantiers-regles";

const base: DonneesChantier = {
  marcheHt: 10_000_000,
  tauxTvaBp: 1_800,
  avanceDemarrage: 0,
  situeHt: null,
  factureHt: 0,
  factureTtc: 0,
  factureNet: 0,
  retenueGarantie: 0,
  avanceImputee: 0,
  regle: 0,
  versements: 0,
  payeTtc: 0,
  budgets: {},
  debourseDqe: 0,
  budgetProjet: null,
  couts: [],
};

describe("nature de coût d'après le compte", () => {
  it("prend le préfixe le plus long", () => {
    expect(posteDuCompte("6042")).toBe("carburant");
    expect(posteDuCompte("604")).toBe("materiaux");
    expect(posteDuCompte("6052")).toBe("frais_chantier");
    expect(posteDuCompte("605")).toBe("materiaux");
    expect(posteDuCompte("6181")).toBe("transport");
    expect(posteDuCompte("658")).toBe("autres");
    expect(posteDuCompte(null)).toBe("autres");
  });
});

describe("rentabilité d'un chantier", () => {
  it("compare les travaux exécutés aux coûts, pas les encaissements aux décaissements", () => {
    const r = rentabilite({
      ...base,
      situeHt: 4_000_000,
      factureHt: 2_500_000,
      factureTtc: 2_950_000,
      factureNet: 2_825_000,
      retenueGarantie: 125_000,
      regle: 1_000_000,
      versements: 500_000,
      payeTtc: 2_000_000,
      budgets: { materiaux: 5_000_000, main_oeuvre: 3_000_000 },
      couts: [
        { poste: "materiaux", ht: 2_000_000 },
        { poste: "materiaux", ht: 500_000 },
        { poste: "carburant", ht: 100_000 },
      ],
    });
    expect(r.chiffreReconnu).toBe(4_000_000);
    expect(r.coutReel).toBe(2_600_000);
    expect(r.margeReelle).toBe(1_400_000);
    expect(r.margeReelleBp).toBe(3_500);
    expect(r.margePrevue).toBe(2_000_000);
    expect(r.etat).toBe("rentable");
    expect(r.marche.nonFacture).toBe(1_500_000);
    expect(r.marche.resteFactures).toBe(1_825_000);
    expect(r.marche.marcheTtc).toBe(11_800_000);
    expect(r.marche.resteAEncaisser).toBe(10_300_000);
    expect(r.tresorerie).toBe(-500_000);
    expect(r.postes.find((p) => p.poste === "materiaux")).toEqual({ poste: "materiaux", budget: 5_000_000, reel: 2_500_000, ecart: 2_500_000 });
    // Une nature oubliée au budget est un dépassement, pas une absence.
    expect(r.postes.find((p) => p.poste === "carburant")?.ecart).toBe(-100_000);
  });

  it("choisit le budget par nature, puis le DQE, puis l'enveloppe", () => {
    expect(rentabilite({ ...base, budgets: { autres: 1 }, debourseDqe: 2, budgetProjet: 3 }).origineBudget).toBe("nature");
    expect(rentabilite({ ...base, debourseDqe: 2, budgetProjet: 3 }).origineBudget).toBe("dqe");
    expect(rentabilite({ ...base, budgetProjet: 3 }).origineBudget).toBe("projet");
    expect(rentabilite({ ...base, budgetProjet: 0 }).origineBudget).toBeNull();
    expect(rentabilite(base).margePrevue).toBeNull();
  });

  it("dit l'état du chantier", () => {
    const cout = (ht: number) => [{ poste: "autres" as const, ht }];
    expect(rentabilite({ ...base, couts: cout(100) }).etat).toBe("sans_chiffre");
    expect(rentabilite({ ...base, situeHt: 100, couts: cout(200) }).etat).toBe("deficitaire");
    expect(rentabilite({ ...base, situeHt: 1_000, budgets: { autres: 5_000_000 }, couts: cout(900) }).etat).toBe("a_surveiller");
    expect(rentabilite({ ...base, situeHt: 9_000_000, budgets: { autres: 1_000 }, couts: cout(2_000) }).etat).toBe("a_surveiller");
  });

  it("tient les parts exactes, même négatives ou très grandes", () => {
    expect(partBp(-50, 100)).toBe(-5_000);
    expect(partBp(9_000_000_000_000, 10_000_000_000_000)).toBe(9_000);
    expect(partBp(1, 0)).toBeNull();
  });

  it("n'exige un budget que d'un chantier démarré", () => {
    expect(manqueBudget("en_cours", null)).toBe(true);
    expect(manqueBudget("preparation", null)).toBe(false);
    expect(manqueBudget("en_cours", "dqe")).toBe(false);
  });
});

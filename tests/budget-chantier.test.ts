import { describe, expect, it } from "vitest";

import { alertesChantier, etatPoste, largeurBarre, montantHt, suivreBudget, type DepenseSuivie } from "@/modules/projets/budget-regles";
import { chiffrerDqe, type Poste } from "@/modules/projets/dqe-regles";

const poste = (id: string, lot: Poste["lot"], debourseUnitaire: number, prixUnitaire = debourseUnitaire * 2): Poste => ({
  id,
  lot,
  rang: 1,
  code: null,
  designation: id,
  unite: "ff",
  quantiteMilliemes: 1_000,
  prixUnitaire,
  debourseUnitaire,
});

const dep = (id: string, posteId: string | null, statut: DepenseSuivie["statut"], montant: number, tauxTva = 0): DepenseSuivie => ({ id, posteId, statut, montant, tauxTva });

describe("montant HT d'une dépense TTC", () => {
  it("retire la TVA au franc près, comme la base", () => {
    expect(montantHt(118_000, 1_800)).toBe(100_000);
    expect(montantHt(100, 1_800)).toBe(85); // 84,75 arrondi
    expect(montantHt(50_000, 0)).toBe(50_000);
  });
});

describe("état d'un poste", () => {
  it("passe à surveiller à 80 % et en dépassement au-delà du budget", () => {
    expect(etatPoste(0, 100_000)).toBe("sous_controle");
    expect(etatPoste(79_999, 100_000)).toBe("sous_controle");
    expect(etatPoste(80_000, 100_000)).toBe("a_surveiller");
    expect(etatPoste(100_000, 100_000)).toBe("a_surveiller");
    expect(etatPoste(100_001, 100_000)).toBe("depassement");
    expect(etatPoste(0, 0)).toBe("sans_budget");
    expect(etatPoste(1, 0)).toBe("depassement");
  });
});

describe("suivi du budget par poste", () => {
  const dqe = chiffrerDqe([poste("fondations", "fondations", 1_000_000), poste("elevation", "gros_oeuvre", 2_000_000), poste("peinture", "peinture", 0, 500_000)], 1_800);
  const postes = dqe.lots.flatMap((l) => l.postes);
  const s = suivreBudget(postes, [
    dep("a", "fondations", "payee", 1_180_000, 1_800), // 1 000 000 HT
    dep("b", "fondations", "approuvee", 50_000), // dépassement
    dep("c", "elevation", "demandee", 300_000),
    dep("d", "elevation", "approuvee", 1_700_000),
    dep("e", null, "payee", 40_000),
    dep("f", "fondations", "rejetee", 999_999),
    dep("g", "poste-supprime", "approuvee", 10_000),
  ]);
  const par = Object.fromEntries(s.postes.map((p) => [p.posteId, p]));

  it("compte l'engagé HT, le payé et l'attente par poste", () => {
    expect(par.fondations).toMatchObject({ budget: 1_000_000, engage: 1_050_000, paye: 1_000_000, reste: -50_000, etat: "depassement", consommationBp: 10_500 });
    expect(par.elevation).toMatchObject({ engage: 1_700_000, enAttente: 300_000, etat: "a_surveiller", consommationBp: 8_500 });
    expect(par.peinture).toMatchObject({ budget: 0, engage: 0, etat: "sans_budget", consommationBp: null });
  });

  it("range sans poste ce qui n'est rattaché à aucun poste vivant, et ignore les rejets", () => {
    expect(s.horsDqe).toEqual({ engage: 50_000, paye: 40_000, enAttente: 0, nombre: 2 });
  });

  it("totalise et compte les alertes", () => {
    expect(s.totaux).toMatchObject({ budget: 3_000_000, engage: 2_750_000, paye: 1_000_000, reste: 250_000 });
    expect(s.alertes).toEqual({ depassements: 1, aSurveiller: 1 });
  });

  it("lève les alertes du chantier, les graves d'abord", () => {
    const a = alertesChantier(
      { marcheHt: 10_000_000, avancementBp: 5_000, situeHt: 5_000_000, factureHt: 0, encaisseTtc: 0, payeTtc: 1_220_000, budgetProjet: 2_000_000, engageTtc: 3_000_000 },
      s,
    );
    expect(a.map((x) => x.ton)).toEqual(["danger", "danger", "alerte", "alerte", "alerte", "alerte"]);
    expect(a[0].texte).toMatch(/budget du projet/);
    expect(a.at(-1)!.texte).toMatch(/plus vite que les travaux/);
  });

  it("borne la barre de consommation", () => {
    expect(largeurBarre(10_500)).toBe(100);
    expect(largeurBarre(8_550)).toBe(85);
    expect(largeurBarre(null)).toBe(0);
  });
});

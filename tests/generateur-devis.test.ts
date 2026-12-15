import { describe, expect, it } from "vitest";

import { montantPoste } from "@/modules/projets/dqe-regles";
import { GABARIT, generer, ouvragesDeDepart, refusSaisieGenerateur } from "@/modules/projets/generateur-regles";

const villa = { type: "villa", finition: "standard", emprise: 120, niveaux: 1 };

describe("générateur de DQE", () => {
  it("refuse une saisie hors bornes", () => {
    expect(refusSaisieGenerateur(villa)).toBeNull();
    expect(refusSaisieGenerateur({ ...villa, type: "chateau" })).toMatch(/type/);
    expect(refusSaisieGenerateur({ ...villa, finition: "luxe" })).toMatch(/finition/);
    expect(refusSaisieGenerateur({ ...villa, emprise: 9 })).toMatch(/Surface/);
    expect(refusSaisieGenerateur({ ...villa, emprise: 12.5 })).toMatch(/Surface/);
    expect(refusSaisieGenerateur({ ...villa, niveaux: 2 })).toMatch(/villa/);
    expect(refusSaisieGenerateur({ ...villa, type: "duplex", niveaux: 21 })).toMatch(/Niveaux/);
    expect(() => generer({ ...villa, emprise: 0 })).toThrow();
  });

  it("chiffre en entiers et le total est la somme des postes", () => {
    const g = generer(villa);
    expect(g.lignes.length).toBeGreaterThan(10);
    expect(g.plancher).toBe(120);
    for (const l of g.lignes) {
      expect(Number.isSafeInteger(l.quantiteMilliemes)).toBe(true);
      expect(l.quantiteMilliemes).toBeGreaterThan(0);
      expect(Number.isSafeInteger(l.prixUnitaire)).toBe(true);
      expect(l.montant).toBe(montantPoste(l.quantiteMilliemes, l.prixUnitaire));
    }
    expect(g.totalHt).toBe(g.lignes.reduce((t, l) => t + l.montant, 0));
    expect(g.prixIndicatifs).toBe(g.lignes.length);
    expect(g.prixM2).toBe(Math.round(g.totalHt / g.plancher));
  });

  it("la finition et les niveaux font monter le prix", () => {
    const eco = generer({ ...villa, finition: "economique" }).totalHt;
    const std = generer(villa).totalHt;
    const haut = generer({ ...villa, finition: "haut_standing" }).totalHt;
    expect(eco).toBeLessThan(std);
    expect(std).toBeLessThan(haut);
    const r1 = generer({ ...villa, type: "duplex", niveaux: 2 });
    expect(r1.plancher).toBe(240);
    expect(r1.totalHt).toBeGreaterThan(std);
  });

  it("prend le prix de la bibliothèque quand le code existe", () => {
    const code = GABARIT[0].code;
    const prix = new Map([[code, { ouvrageId: "o1", prixUnitaire: 1_000, debourseUnitaire: 700 }]]);
    const g = generer(villa, prix);
    const ligne = g.lignes.find((l) => l.code === code);
    expect(ligne?.ouvrageId).toBe("o1");
    expect(ligne?.prixUnitaire).toBe(1_000);
    expect(g.prixIndicatifs).toBe(g.lignes.length - 1);
  });

  it("la bibliothèque de départ répartit le déboursé au franc près", () => {
    const depart = ouvragesDeDepart();
    expect(depart).toHaveLength(GABARIT.length);
    expect(new Set(depart.map((o) => o.code)).size).toBe(depart.length);
    depart.forEach((o, i) => {
      expect(o.materiaux + o.mainOeuvre + o.materiel).toBe(GABARIT[i].debourse);
      expect(o.materiel).toBeGreaterThanOrEqual(0);
    });
  });
});

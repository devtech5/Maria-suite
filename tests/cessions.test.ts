import { afterEach, describe, expect, it } from "vitest";

import { estEquilibree } from "@/lib/comptabilite/ecritures";
import { poserReglages, REGLAGES_PAR_DEFAUT } from "@/lib/reglages";
import { cumulAu, cumulAuJour, finAmortissement, type PlanAmortissement } from "@/modules/comptabilite/amortissements-regles";
import { ecritureSortieBien, ecritureVenteBien, prixConseille, refusSortie, resultatSortie, taxeVente, valeurNetteAuJour, type SaisieSortie } from "@/modules/comptabilite/cessions-regles";

const PLAN: PlanAmortissement = { valeur: 9_000_000, valeurResiduelle: 0, miseEnService: "2027-01-01", dureeMois: 36, repriseExercice: null, cumulAnterieur: 0, sortieLe: null };
const VENTE: SaisieSortie = { motif: "vente", sortieLe: "2028-06-30", etat: "bon", acquereur: "Kouassi", precision: null, prixHt: 5_000_000, taxe: 0 };
afterEach(() => poserReglages(REGLAGES_PAR_DEFAUT));

describe("la valeur d'un bien à une date", () => {
  it("suit l'usure au jour près et rejoint la clôture", () => {
    expect(cumulAuJour(PLAN, "2026-12-31")).toBe(0);
    expect(valeurNetteAuJour(PLAN, "2028-06-30")).toBe(4_500_000);
    for (const a of ["2027", "2028", "2029"]) expect(cumulAuJour(PLAN, `${a}-12-31`)).toBe(cumulAu(PLAN, a));
    expect(valeurNetteAuJour(PLAN, "2035-01-01")).toBe(0);
  });
  it("s'arrête à la sortie", () => {
    expect(cumulAuJour({ ...PLAN, sortieLe: "2028-06-30" }, "2029-12-31")).toBe(4_500_000);
  });
  it("donne le dernier jour d'amortissement", () => {
    expect(finAmortissement(PLAN)).toBe("2029-12-31");
    expect(finAmortissement({ miseEnService: "2027-03-01", dureeMois: 12 })).toBe("2028-02-29");
    expect(finAmortissement({ miseEnService: "2027-07-16", dureeMois: 36 })).toBe("2030-07-15");
    for (const miseEnService of ["2027-01-31", "2027-02-28", "2027-08-15"]) {
      const p = { ...PLAN, miseEnService };
      expect(valeurNetteAuJour(p, finAmortissement(p)), miseEnService).toBe(0);
    }
  });
});

describe("le prix conseillé", () => {
  it("part de la valeur restante, puis de l'état", () => {
    expect(prixConseille(PLAN, "2028-06-30", "bon")).toBe(4_500_000);
    expect(prixConseille(PLAN, "2028-06-30", "moyen")).toBe(3_600_000);
    expect(prixConseille(PLAN, "2028-06-30", "mauvais")).toBe(2_250_000);
  });
  it("garde un plancher une fois le bien amorti, réglable", () => {
    expect(prixConseille(PLAN, "2031-01-01", "bon")).toBe(900_000);
    poserReglages({ ...REGLAGES_PAR_DEFAUT, parametres: { prixPlancherBien: 20 } });
    expect(prixConseille(PLAN, "2031-01-01", "bon")).toBe(1_800_000);
  });
});

describe("la sortie", () => {
  it("compare le prix à la valeur restante", () => {
    expect(resultatSortie({ valeur: 9_000_000, cumul: 4_500_000, prixHt: 5_000_000 })).toBe(500_000);
    expect(resultatSortie({ valeur: 9_000_000, cumul: 4_500_000, prixHt: 0 })).toBe(-4_500_000);
    expect(taxeVente(1_000_000)).toBe(180_000);
  });
  it("refuse une saisie incomplète", () => {
    expect(refusSortie(PLAN, VENTE, "2028-12-01")).toBeNull();
    expect(refusSortie(PLAN, VENTE, "2028-06-01")).toMatch(/venir/);
    expect(refusSortie(PLAN, { ...VENTE, sortieLe: "2026-01-01" }, "2028-12-01")).toMatch(/précéder/);
    expect(refusSortie(PLAN, { ...VENTE, prixHt: 0 }, "2028-12-01")).toMatch(/prix/);
    expect(refusSortie(PLAN, { ...VENTE, acquereur: null }, "2028-12-01")).toMatch(/acheteur/);
    expect(refusSortie(PLAN, { ...VENTE, motif: "rebut" }, "2028-12-01")).toMatch(/prix/);
    expect(refusSortie(PLAN, { ...VENTE, motif: "rebut", prixHt: 0 }, "2028-12-01")).toMatch(/pourquoi/);
  });
  it("écrit des écritures équilibrées, bien neuf ou tout amorti compris", () => {
    const base = { categorie: "transport" as const, date: "2028-06-30", piece: "CES-1", libelle: "Vente" };
    for (const cumul of [0, 4_500_000, 9_000_000]) {
      const e = ecritureSortieBien({ ...base, valeur: 9_000_000, cumul });
      expect(estEquilibree(e)).toBe(true);
      expect(e.lignes.every((l) => l.debit + l.credit > 0)).toBe(true);
    }
    const v = ecritureVenteBien({ ...base, prixHt: 5_000_000, taxe: 900_000 });
    expect(estEquilibree(v)).toBe(true);
    expect(v.lignes.map((l) => l.compte)).toEqual(["485", "822", "4431"]);
    expect(ecritureSortieBien({ ...base, categorie: "logiciel", valeur: 100, cumul: 40 }).lignes.map((l) => l.compte)).toEqual(["2813", "811", "213"]);
  });
});

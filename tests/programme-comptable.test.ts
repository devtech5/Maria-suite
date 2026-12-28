import { describe, expect, it } from "vitest";

import { decaler, delaiEnMots, echeanceSuivante, etatEcheance, lundiDe, periodeDeTache, prochaineDate, rappelDu, trimestreDe } from "@/modules/comptabilite/programme-regles";

describe("programme comptable", () => {
  it("rattache chaque jour à sa semaine, dimanche compris", () => {
    expect(lundiDe("2027-01-04")).toBe("2027-01-04");
    expect(lundiDe("2027-01-10")).toBe("2027-01-04");
    expect(lundiDe("2027-01-01")).toBe("2026-12-28");
    expect(trimestreDe("2027-03-31")).toBe(1);
    expect(trimestreDe("2027-10-01")).toBe(4);
  });

  it("coche une tâche pour le jour, la semaine ou le mois", () => {
    expect(periodeDeTache("quotidien", "2027-01-06")).toBe("2027-01-06");
    expect(periodeDeTache("mardi", "2027-01-06")).toBe("2027-01-04");
    expect(periodeDeTache("fin-mois", "2027-01-06")).toBe("2027-01");
    expect(periodeDeTache("samedi", "2027-01-06")).toBeNull();
  });
});

describe("échéances", () => {
  it("avance sans perdre le jour du mois", () => {
    expect(echeanceSuivante("2027-01-31", "mensuelle", 31)).toBe("2027-02-28");
    expect(echeanceSuivante("2027-02-28", "mensuelle", 31)).toBe("2027-03-31");
    expect(echeanceSuivante("2027-11-15", "trimestrielle", 15)).toBe("2028-02-15");
    expect(echeanceSuivante("2028-02-29", "annuelle", 29)).toBe("2029-02-28");
    expect(echeanceSuivante("2027-05-30", "unique", 30)).toBeNull();
  });

  it("rappelle sept jours avant, puis en retard, sans remonter plus d'un mois", () => {
    expect(rappelDu("2027-02-15", "2027-02-07")).toBeNull();
    expect(rappelDu("2027-02-15", "2027-02-08")).toBe("avant");
    expect(rappelDu("2027-02-15", "2027-02-15")).toBe("avant");
    expect(rappelDu("2027-02-15", "2027-02-16")).toBe("retard");
    expect(rappelDu("2027-02-15", decaler("2027-02-15", 31))).toBeNull();
    expect(etatEcheance("2027-02-15", "2027-05-01")).toBe("retard");
  });

  it("dit le délai en mots", () => {
    expect(delaiEnMots("2027-02-15", "2027-02-15")).toBe("Aujourd'hui");
    expect(delaiEnMots("2027-02-15", "2027-02-14")).toBe("Dans 1 jour");
    expect(delaiEnMots("2027-02-15", "2027-02-18")).toBe("En retard de 3 jours");
    expect(prochaineDate("02-15", "2027-02-16")).toBe("2028-02-15");
    expect(prochaineDate("02-15", "2027-02-15")).toBe("2027-02-15");
  });
});

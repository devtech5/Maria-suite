import { describe, expect, it } from "vitest";

import { echeanceDepuis, echeanceSuivante, type Frequence } from "@/modules/taches/recurrences-regles";

const suite = (premiere: string, f: Frequence, n: number) => {
  const dates = [echeanceDepuis(premiere, f, premiere)];
  while (dates.length < n) dates.push(echeanceSuivante(premiere, f, dates[dates.length - 1]));
  return dates;
};

describe("échéances des tâches répétées", () => {
  it("un 31 passe par le dernier jour des mois courts, puis revient au 31", () => {
    expect(suite("2026-12-31", "mois", 5)).toEqual(["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(suite("2028-02-29", "annee", 3)).toEqual(["2028-02-29", "2029-02-28", "2030-02-28"]);
    expect(suite("2026-11-30", "trimestre", 3)).toEqual(["2026-11-30", "2027-02-28", "2027-05-30"]);
  });
  it("les jours ouvrés sautent samedi et dimanche", () => {
    expect(suite("2027-01-02", "jour_ouvre", 6)).toEqual(["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-11"]);
  });
  it("semaine et quinzaine gardent leur jour", () => {
    expect(suite("2026-12-28", "semaine", 3)).toEqual(["2026-12-28", "2027-01-04", "2027-01-11"]);
    expect(suite("2026-12-28", "quinzaine", 2)).toEqual(["2026-12-28", "2027-01-11"]);
  });
  it("reprend à la première échéance à venir, ce jour compris", () => {
    expect(echeanceDepuis("2026-01-15", "mois", "2026-12-15")).toBe("2026-12-15");
    expect(echeanceDepuis("2026-01-15", "mois", "2026-12-16")).toBe("2027-01-15");
    expect(echeanceDepuis("2026-01-15", "semestre", "2026-07-16")).toBe("2027-01-15");
    expect(echeanceDepuis("2027-06-01", "semaine", "2026-12-30")).toBe("2027-06-01");
  });
});

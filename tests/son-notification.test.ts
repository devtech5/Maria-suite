import { describe, expect, it } from "vitest";

import { ECART_MIN_MS, PREFERENCES_PAR_DEFAUT, lirePreferences, partition, sonAutorise, sonDuReleve } from "@/lib/son-notification";

describe("préférences du son", () => {
  it("retombe sur le défaut (son actif) quand rien n'est enregistré ou que la valeur est abîmée", () => {
    expect(lirePreferences(null)).toEqual(PREFERENCES_PAR_DEFAUT);
    expect(lirePreferences("{pas du json")).toEqual(PREFERENCES_PAR_DEFAUT);
    expect(PREFERENCES_PAR_DEFAUT.actif).toBe(true);
  });

  it("garde un choix valide et borne le volume", () => {
    expect(lirePreferences(JSON.stringify({ actif: false, son: "goutte", volume: 3 }))).toEqual({ actif: false, son: "goutte", volume: 1 });
    expect(lirePreferences(JSON.stringify({ son: "sirene", volume: -1 }))).toEqual({ actif: true, son: "cristal", volume: 0 });
  });
});

describe("quand sonner", () => {
  const p = PREFERENCES_PAR_DEFAUT;

  it("ne sonne pas quand le son est coupé ou le volume à zéro", () => {
    expect(sonAutorise(10_000, null, { ...p, actif: false })).toBe(false);
    expect(sonAutorise(10_000, null, { ...p, volume: 0 })).toBe(false);
  });

  it("une rafale ne sonne qu'une fois", () => {
    expect(sonAutorise(10_000, null, p)).toBe(true);
    expect(sonAutorise(10_000 + ECART_MIN_MS - 1, 10_000, p)).toBe(false);
    expect(sonAutorise(10_000 + ECART_MIN_MS, 10_000, p)).toBe(true);
  });

  it("une notification de module l'emporte sur un message", () => {
    expect(sonDuReleve(["message", "tache"], 0, 0)).toBe("notification");
    expect(sonDuReleve(["message"], 0, 0)).toBe("message");
  });

  it("un message non lu de plus sonne, sauf au premier relevé", () => {
    expect(sonDuReleve([], 2, 3)).toBe("message");
    expect(sonDuReleve([], null, 3)).toBeNull();
    expect(sonDuReleve([], 3, 2)).toBeNull();
    expect(sonDuReleve([], 3, null)).toBeNull();
  });

  it("chaque son a au moins une note, et le message reste bref", () => {
    for (const s of ["cristal", "carillon", "goutte", "discret"] as const) expect(partition(s, "notification").length).toBeGreaterThan(0);
    expect(partition("carillon", "message").every((n) => n.d <= 0.2)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";

import { annoncerMiseAJour, dateDeVersion, ongletEnRetard, versionPlusRecente } from "@/lib/version";

const [A, B] = ["20261230100000", "20261231100000"];

describe("versions de l'application", () => {
  it("lit la date d'une version, et rien d'un autre identifiant", () => {
    expect(dateDeVersion(A)?.toISOString()).toBe("2026-12-30T10:00:00.000Z");
    for (const v of ["", null, "abc123", "20261399100000", "20260231100000"]) expect(dateDeVersion(v)).toBeNull();
  });

  it("ne dit une version plus récente que si les deux se datent", () => {
    expect(versionPlusRecente(B, A)).toBe(true);
    expect(versionPlusRecente(A, B)).toBe(false);
    expect(versionPlusRecente(A, A)).toBe(false);
    expect(versionPlusRecente("abc", A)).toBe(false);
    expect(versionPlusRecente(B, "")).toBe(false);
  });

  it("un onglet est en retard dès que le serveur a changé, jamais en développement", () => {
    expect(ongletEnRetard(A, B)).toBe(true);
    expect(ongletEnRetard(A, A)).toBe(false);
    expect(ongletEnRetard("", B)).toBe(false);
    expect(ongletEnRetard(A, "")).toBe(false);
    expect(ongletEnRetard(A, undefined)).toBe(false);
  });

  it("annonce la mise à jour faite, jamais en silencieux ni à la première connexion", () => {
    expect(annoncerMiseAJour("automatique", A, B)).toBe(true);
    expect(annoncerMiseAJour("proposee", A, B)).toBe(true);
    expect(annoncerMiseAJour("silencieuse", A, B)).toBe(false);
    expect(annoncerMiseAJour("automatique", null, B)).toBe(false);
    expect(annoncerMiseAJour("automatique", B, B)).toBe(false);
  });
});

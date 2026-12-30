import { describe, expect, it } from "vitest";

import { anneeChoisie, anneesProposees, mentionAnnee, projetDansAnnee, repriseProjet, type VieProjet } from "@/modules/projets/annees";

const projet = (p: Partial<VieProjet>): VieProjet => ({ statut: "en_cours", debut: "2026-03-01", creeLe: "2026-02-20", closLe: null, ...p });

describe("rattachement d'un projet à une année", () => {
  it("reconduit en 2027 tout projet qui n'est pas terminé", () => {
    for (const statut of ["preparation", "en_cours", "suspendu"] as const) {
      const p = projet({ statut });
      expect(projetDansAnnee(p, 2027, 2027)).toBe(true);
      expect(mentionAnnee(p, 2027, 2027)).toBe("Reconduit de 2026");
      expect(projetDansAnnee(p, 2026, 2027)).toBe(true);
      expect(mentionAnnee(p, 2026, 2027)).toBe("Reconduit en 2027");
      expect(projetDansAnnee(p, 2025, 2027)).toBe(false);
    }
  });

  it("laisse un projet terminé ou annulé dans l'année de sa clôture", () => {
    for (const statut of ["termine", "annule"] as const) {
      const p = projet({ statut, closLe: "2026-12-31" });
      expect(projetDansAnnee(p, 2026, 2027)).toBe(true);
      expect(mentionAnnee(p, 2026, 2027)).toBeNull();
      expect(projetDansAnnee(p, 2027, 2027)).toBe(false);
    }
    const reconduit = projet({ statut: "termine", closLe: "2027-02-10" });
    expect(projetDansAnnee(reconduit, 2026, 2027)).toBe(true);
    expect(projetDansAnnee(reconduit, 2027, 2028)).toBe(true);
    expect(projetDansAnnee(reconduit, 2028, 2028)).toBe(false);
  });

  it("ne cache jamais un projet ouvert de l'année en cours, même s'il démarre plus tard ou n'a pas de date", () => {
    const futur = projet({ statut: "preparation", debut: "2027-01-01" });
    expect(projetDansAnnee(futur, 2026, 2026)).toBe(true);
    expect(mentionAnnee(futur, 2026, 2026)).toBe("Démarre en 2027");
    expect(mentionAnnee(futur, 2027, 2027)).toBeNull();
    expect(projetDansAnnee(projet({ debut: null }), 2027, 2027)).toBe(true);
    // Annulé avant d'avoir commencé : il reste visible dans l'année de son annulation.
    expect(projetDansAnnee(projet({ statut: "annule", debut: "2027-01-01", closLe: "2026-12-30" }), 2026, 2027)).toBe(true);
  });

  it("propose les années vécues, l'année en cours et la suivante", () => {
    expect(anneesProposees([], 2026)).toEqual([2027, 2026]);
    expect(anneesProposees([projet({ statut: "termine", debut: "2024-05-01", closLe: "2025-01-10" })], 2027)).toEqual([2028, 2027, 2025, 2024]);
    expect(anneesProposees([projet({ debut: "0026-05-01" })], 2027).length).toBeLessThan(40);
  });

  it("ouvre l'année en cours, mais cherche dans toutes", () => {
    expect(anneeChoisie(undefined, [2028, 2027, 2026], 2027, false)).toBe(2027);
    expect(anneeChoisie(undefined, [2028, 2027, 2026], 2027, true)).toBe("toutes");
    expect(anneeChoisie("2026", [2028, 2027, 2026], 2027, true)).toBe(2026);
    expect(anneeChoisie("1900", [2028, 2027, 2026], 2027, false)).toBe(2027);
  });

  it("prépare la suite d'un projet sur l'année suivante", () => {
    const p = projet({ statut: "termine", closLe: "2026-11-02" });
    expect(repriseProjet(p, "2026-12-29")).toEqual({ annee: 2027, debut: "2027-01-01" });
    expect(repriseProjet(p, "2027-01-04")).toEqual({ annee: 2027, debut: "2027-01-04" });
    expect(repriseProjet(p, "2028-03-01")).toEqual({ annee: 2028, debut: "2028-03-01" });
  });
});

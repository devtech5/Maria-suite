import { describe, expect, it } from "vitest";

import {
  afficherQuantite,
  bilanChantier,
  fractionProposee,
  journalModifiable,
  lireEffectif,
  lireMateriels,
  lireQuantiteSaisie,
  refusDecisionJournal,
} from "@/modules/projets/journal-regles";

describe("journal de chantier : règles", () => {
  it("lit une quantité saisie en millièmes, sans flottant", () => {
    expect(lireQuantiteSaisie("12")).toBe(12_000);
    expect(lireQuantiteSaisie("2,5")).toBe(2_500);
    expect(lireQuantiteSaisie("1 250,75")).toBe(1_250_750);
    expect(lireQuantiteSaisie("0,1")).toBe(100);
    expect(lireQuantiteSaisie("0")).toBeNull();
    expect(lireQuantiteSaisie("1,2345")).toBeNull();
    expect(lireQuantiteSaisie("-3")).toBeNull();
    expect(lireQuantiteSaisie("abc")).toBeNull();
    expect(afficherQuantite(2_500)).toBe("2,5");
    expect(afficherQuantite(12_000)).toBe("12");
    expect(afficherQuantite(100)).toBe("0,1");
  });

  it("lit les lignes de matériel, ignore les vides, refuse l'illisible", () => {
    const ok = lireMateriels({
      sens: ["livre", "consomme", "livre"],
      designation: ["Ciment CPJ 45", "Fer de 10", ""],
      quantite: ["40", "12,5", ""],
      unite: ["sacs", "", ""],
      reference: ["BL-118", "", ""],
    });
    expect(ok).toEqual([
      { sens: "livre", designation: "Ciment CPJ 45", quantite: 40_000, unite: "sacs", reference: "BL-118" },
      { sens: "consomme", designation: "Fer de 10", quantite: 12_500, unite: "u", reference: null },
    ]);
    expect(lireMateriels({ sens: ["livre"], designation: ["Sable"], quantite: ["beaucoup"], unite: ["m3"], reference: [""] })).toEqual({ erreur: "« Sable » : quantité illisible." });
    expect(lireMateriels({ sens: ["vole"], designation: ["Sable"], quantite: ["3"], unite: ["m3"], reference: [""] })).toHaveProperty("erreur");
  });

  it("lit un effectif entier", () => {
    expect(lireEffectif("")).toBe(0);
    expect(lireEffectif("12")).toBe(12);
    expect(lireEffectif("1,5")).toBeNull();
    expect(lireEffectif("20000")).toBeNull();
  });

  it("ne valide qu'une page soumise, et ne renvoie qu'avec un motif", () => {
    expect(refusDecisionJournal("soumis", "valide", "")).toBeNull();
    expect(refusDecisionJournal("soumis", "a_reprendre", "")).toMatch(/reprendre/);
    expect(refusDecisionJournal("soumis", "a_reprendre", "Effectifs faux")).toBeNull();
    expect(refusDecisionJournal("brouillon", "valide", "")).toMatch(/soumise/);
    expect(refusDecisionJournal("valide", "valide", "")).toMatch(/déjà validée/);
    expect(refusDecisionJournal("soumis", "supprimer", "")).toMatch(/inconnue/);
    expect(journalModifiable("valide")).toBe(false);
    expect(journalModifiable("a_reprendre")).toBe(true);
  });

  it("propose la fraction de journée d'après les heures faites", () => {
    const a = new Date("2026-12-15T07:30:00Z");
    expect(fractionProposee(a, new Date("2026-12-15T16:30:00Z"))).toBe(1000);
    expect(fractionProposee(a, new Date("2026-12-15T11:00:00Z"))).toBe(500);
    expect(fractionProposee(a, new Date("2026-12-15T09:00:00Z"))).toBe(0);
  });

  it("fait le bilan versé / avances / reste dû par intervenant, en entiers", () => {
    const { lignes, total } = bilanChantier([
      { workerId: "a", montant: 8_000, genre: "pointage" },
      { workerId: "a", montant: 4_000, genre: "pointage" },
      { workerId: "a", montant: 5_000, genre: "versement" },
      { workerId: "a", montant: 2_000, genre: "avance" },
      { workerId: "b", montant: 0, genre: "pointage" },
      { workerId: "b", montant: 10_000, genre: "avance" },
    ]);
    expect(lignes).toEqual([
      { workerId: "a", du: 12_000, verse: 5_000, avances: 2_000, resteDu: 5_000 },
      { workerId: "b", du: 0, verse: 0, avances: 10_000, resteDu: -10_000 },
    ]);
    expect(total).toEqual({ du: 12_000, verse: 5_000, avances: 12_000, resteDu: -5_000 });
    expect(() => bilanChantier([{ workerId: "a", montant: 1.5, genre: "pointage" }])).toThrow();
  });
});

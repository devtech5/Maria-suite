import { describe, expect, it } from "vitest";

import {
  SECTIONS_DOSSIER,
  bornesDuMois,
  chiffresCles,
  echeanceDossier,
  moisARappeler,
  moisPresentes,
  moisValide,
  refusTransmission,
  situationDossier,
  type ContenuDossier,
} from "@/modules/comptabilite/dossier-regles";

describe("dossier mensuel de la direction", () => {
  it("compte huit états numérotés de 1 à 8, avant la note", () => {
    expect(SECTIONS_DOSSIER.map((s) => s.numero)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("borne le mois, février et fin d'année compris", () => {
    expect(bornesDuMois("2027-02")).toEqual({ du: "2027-02-01", au: "2027-02-28" });
    expect(bornesDuMois("2028-02").au).toBe("2028-02-29");
    expect(echeanceDossier("2027-12")).toBe("2028-01-10");
    expect(moisValide("2027-13")).toBe(false);
  });

  it("situe un dossier dans le temps", () => {
    expect(situationDossier("2027-03", false, "2027-03-31")).toBe("en_cours");
    expect(situationDossier("2027-03", false, "2027-04-10")).toBe("a_transmettre");
    expect(situationDossier("2027-03", false, "2027-04-11")).toBe("en_retard");
    expect(situationDossier("2027-03", true, "2027-06-01")).toBe("transmis");
  });

  it("ne rappelle que le mois précédent, dès le 5, et jamais avant 2027", () => {
    expect(moisARappeler("2027-02-04")).toBeNull();
    expect(moisARappeler("2027-02-05")).toBe("2027-01");
    expect(moisARappeler("2028-01-20")).toBe("2027-12");
    expect(moisARappeler("2027-01-20")).toBeNull();
  });

  it("refuse un mois en cours et une note absente", () => {
    const note = "Relancer la SCI Les Palmiers.";
    expect(refusTransmission("2027-04", note, "2027-04-30")).toMatch(/terminé/);
    expect(refusTransmission("2027-03", "  ok  ", "2027-04-01")).toMatch(/note/);
    expect(refusTransmission("2027-03", note, "2027-04-01")).toBeNull();
  });

  it("présente les mois du plus récent au plus ancien", () => {
    expect(moisPresentes("2026-11", "2027-01-15")).toEqual(["2027-01", "2026-12", "2026-11"]);
    expect(moisPresentes("2027-05", "2027-01-15")).toEqual(["2027-01"]);
    expect(moisPresentes("2020-01", "2027-01-15", 3)).toHaveLength(3);
  });

  it("lit les chiffres de tête dans les états, et tait ceux qui manquent", () => {
    const contenu: ContenuDossier = [
      {
        cle: "recettes-et-depenses",
        titre: "Recettes et dépenses",
        resultat: {
          colonnes: [
            { cle: "recettes", libelle: "Recettes", type: "montant" },
            { cle: "depenses", libelle: "Dépenses", type: "montant" },
          ],
          lignes: [{ recettes: 500, depenses: null }, { recettes: null, depenses: 800 }],
        },
      },
      { cle: "tresorerie-par-compte", titre: "Trésorerie", resultat: null },
    ];
    expect(chiffresCles(contenu)).toEqual([
      { libelle: "Recettes", montant: 500 },
      { libelle: "Dépenses", montant: 800 },
      { libelle: "Résultat du mois", montant: -300 },
    ]);
  });
});

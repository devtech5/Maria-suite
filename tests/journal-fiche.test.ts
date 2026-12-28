import { describe, expect, it } from "vitest";

import { FICHE_VIDE, avancementTravaux, avecCumuls, conserverDetails, effectifFiche, executeParOuvrage, ficheDeDepart, lireFiche } from "@/modules/projets/journal-fiche";

describe("fiche journalière de chantier", () => {
  it("lit les nombres saisis, ignore les lignes vides, refuse l'illisible", () => {
    const f = lireFiche(
      JSON.stringify({
        site: "  Lot 12 ",
        personnel: [{ fonction: "Maçon", hommes: "4", femmes: "" }, { fonction: "Ferrailleur", hommes: "", femmes: "" }, { fonction: "" }],
        equipements: [{ designation: "Bétonnière", stock: "0", approvisionnee: "" }],
        travaux: [{ designation: "Béton", unite: "m³", prevue: "40", executee: "2,5" }],
      }),
    );
    expect(f).toMatchObject({
      site: "Lot 12",
      bailleur: null,
      personnel: [{ fonction: "Maçon", hommes: 4, femmes: 0 }],
      equipements: [{ stock: 0, approvisionnee: null }],
      travaux: [{ prevue: 40_000, executee: 2_500 }],
    });
    expect(lireFiche("{")).toHaveProperty("erreur");
    expect(lireFiche(JSON.stringify({ travaux: [{ designation: "Béton", executee: "beaucoup" }] }))).toEqual({ erreur: "« Béton » : quantité illisible." });
    expect(lireFiche(JSON.stringify({ personnel: [{ fonction: "Maçon", hommes: "1,5" }] }))).toHaveProperty("erreur");
  });

  it("totalise le personnel", () => {
    expect(effectifFiche([{ fonction: "a", hommes: 3, femmes: 1, observation: null }, { fonction: "b", hommes: 2, femmes: 0, observation: null }])).toEqual({ hommes: 5, femmes: 1, total: 6 });
  });

  it("cumule par ouvrage, sans tenir compte de la casse, et garde un cumul figé", () => {
    const avant = executeParOuvrage([{ designation: "Béton  armé", unite: "m³", prevue: null, executee: 1_000 }, { designation: "béton armé", unite: "M³", prevue: null, executee: 500 }]);
    const jour = { designation: "Béton armé", unite: "m³", prevue: 6_000, executee: 500 };
    expect(avecCumuls([jour], avant)[0].cumul).toBe(2_000);
    expect(avecCumuls([{ ...jour, unite: "m²" }], avant)[0].cumul).toBe(500);
    expect(avecCumuls([{ ...jour, cumul: 700 }], avant)[0].cumul).toBe(700);
  });

  it("n'annonce 100 % qu'une fois la quantité prévue atteinte", () => {
    expect(avancementTravaux(39_999, 40_000)).toBe(99);
    expect(avancementTravaux(40_000, 40_000)).toBe(100);
    expect(avancementTravaux(44_000, 40_000)).toBe(110);
    expect(avancementTravaux(1_000, null)).toBeNull();
    expect(avancementTravaux(1_000, 0)).toBeNull();
  });

  it("repart de la fiche précédente sans ses chiffres ni ses ouvrages achevés", () => {
    const d = ficheDeDepart(
      {
        ...FICHE_VIDE,
        site: "Lot 12",
        vent: "Fort",
        personnel: [{ fonction: "Maçon", hommes: 4, femmes: 1, observation: "x" }],
        travaux: [
          { designation: "Fouilles", unite: "m³", prevue: 10_000, executee: 0, cumul: 10_000 },
          { designation: "Béton", unite: "m³", prevue: 40_000, executee: 0, cumul: 5_000 },
        ],
      },
      "MARIA GROUP",
    );
    expect(d).toMatchObject({ site: "Lot 12", vent: null, personnel: [{ fonction: "Maçon", hommes: 0, femmes: 0, observation: null }] });
    expect(d.travaux).toEqual([{ designation: "Béton", unite: "m³", prevue: 40_000, executee: 0 }]);
    expect(ficheDeDepart(null, "MARIA GROUP").executant).toBe("MARIA GROUP");
  });

  it("garde les détails des matériaux qu'une saisie hors ligne ignore", () => {
    const ancien = { sens: "livre" as const, designation: "Ciment", quantite: 1_000, unite: "sacs", etat: "Bon", affectation: "Dalle", observation: null };
    expect(conserverDetails([{ sens: "livre", designation: "Ciment", quantite: 2_000, unite: "sacs" }], [ancien])[0]).toMatchObject({ quantite: 2_000, etat: "Bon", affectation: "Dalle" });
  });
});

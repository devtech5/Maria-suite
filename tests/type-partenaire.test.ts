import { describe, expect, it } from "vitest";

import { CHAMPS_PAR_NATURE, informationsDepuisSaisie, libelleNom, lignesInformations, nomParticulier } from "@/modules/tiers/informations";
import { LIBELLE_NATURE_TIERS, NATURES_TIERS, NATURES_TIERS_AFFICHAGE, natureDepuisSaisie } from "@/modules/tiers/natures";

describe("types de partenaire", () => {
  it("affiche les huit types dans l'ordre demandé, sans en perdre", () => {
    expect(NATURES_TIERS_AFFICHAGE.map((n) => LIBELLE_NATURE_TIERS[n])).toEqual([
      "Banque",
      "Entreprise privée",
      "Entreprise publique",
      "Particulier",
      "ONG",
      "Mutuelle",
      "Association",
      "Coopérative",
    ]);
    expect([...NATURES_TIERS].sort()).toEqual([...NATURES_TIERS_AFFICHAGE].sort());
  });

  it("garde les anciennes valeurs en tête de l'énumération (migration additive)", () => {
    expect(NATURES_TIERS.slice(0, 6)).toEqual(["entreprise", "particulier", "ong", "mutuelle", "association", "cooperative"]);
  });

  it("reconnaît banque et entreprise publique dans une saisie libre", () => {
    expect(natureDepuisSaisie("Banque")).toBe("banque");
    expect(natureDepuisSaisie("Entreprise publique")).toBe("entreprise_publique");
    expect(natureDepuisSaisie("Société d'État")).toBe("entreprise_publique");
    expect(natureDepuisSaisie("SARL")).toBe("entreprise");
  });

  it("chaque type a ses champs, sans clé en double", () => {
    for (const n of NATURES_TIERS) {
      const cles = CHAMPS_PAR_NATURE[n].map((c) => c.cle);
      expect(cles.length).toBeGreaterThan(0);
      expect(new Set(cles).size).toBe(cles.length);
    }
    expect(CHAMPS_PAR_NATURE.entreprise.map((c) => c.cle)).toContain("rccm");
    expect(CHAMPS_PAR_NATURE.banque.map((c) => c.cle)).toEqual(expect.arrayContaining(["codeBanque", "swift"]));
    expect(CHAMPS_PAR_NATURE.particulier.map((c) => c.cle)).toEqual(expect.arrayContaining(["typePiece", "numeroPiece"]));
    expect(CHAMPS_PAR_NATURE.cooperative.map((c) => c.cle)).toContain("immatriculation");
    expect(CHAMPS_PAR_NATURE.association.map((c) => c.cle)).toContain("recepisse");
  });

  it("ne garde que les champs du type choisi, nettoyés", () => {
    const saisie: Record<string, string> = {
      info_codeBanque: " CI042 ",
      info_swift: "SGCICIAB",
      info_rccm: "CI-ABJ-XX",
      info_agence: "",
    };
    expect(informationsDepuisSaisie("banque", (c) => saisie[c])).toEqual({ codeBanque: "CI042", swift: "SGCICIAB" });
  });

  it("refuse une valeur hors liste et une date mal formée", () => {
    const saisie: Record<string, string> = { info_typePiece: "Carte de fidélité", info_dateNaissance: "12/03/1990", info_numeroPiece: "C0012" };
    expect(informationsDepuisSaisie("particulier", (c) => saisie[c])).toEqual({ numeroPiece: "C0012" });
  });

  it("affiche les dates à la française et des vides pour une fiche ancienne", () => {
    const lignes = lignesInformations("particulier", { dateNaissance: "1990-03-12" });
    expect(lignes.find((l) => l.champ.cle === "dateNaissance")?.valeur).toBe("12/03/1990");
    expect(lignesInformations("entreprise", {}).every((l) => l.valeur === null)).toBe(true);
  });

  it("compose le nom d'un particulier et adapte le libellé du nom", () => {
    expect(nomParticulier("Kouassi", "Aya Marie")).toBe("KOUASSI Aya Marie");
    expect(nomParticulier("Kouassi", "")).toBe("Kouassi");
    expect(libelleNom("entreprise")).toBe("Raison sociale");
    expect(libelleNom("banque")).toBe("Nom de la banque");
  });
});

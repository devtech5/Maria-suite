import { describe, expect, it } from "vitest";

import { releveAvecSolde, tableauDeCaisse, type LigneReleveInterne } from "@/modules/tresorerie/mouvements";

const ligne = (date: string, entree: number, sortie: number, piece = "P"): LigneReleveInterne => ({ date, piece, libelle: piece, origine: "mouvement", entree, sortie });

describe("tableauDeCaisse", () => {
  it("regroupe par jour avec report, totaux et solde du soir", () => {
    const releve = releveAvecSolde(100_000, [
      ligne("2026-12-01", 50_000, 0, "A"),
      ligne("2026-12-01", 0, 20_000, "B"),
      ligne("2026-12-03", 0, 35_000, "C"),
    ]);
    const jours = tableauDeCaisse(100_000, releve);
    expect(jours).toHaveLength(2);
    expect(jours[0]).toMatchObject({ date: "2026-12-01", soldeVeille: 100_000, entrees: 50_000, sorties: 20_000, solde: 130_000 });
    expect(jours[0].lignes.map((l) => l.piece)).toEqual(["A", "B"]);
    expect(jours[1]).toMatchObject({ date: "2026-12-03", soldeVeille: 130_000, entrees: 0, sorties: 35_000, solde: 95_000 });
  });

  it("le solde du dernier soir retombe sur celui du relevé", () => {
    const releve = releveAvecSolde(-5_000, [ligne("2026-11-30", 7_000, 0), ligne("2026-12-02", 0, 1_000), ligne("2026-12-02", 3_000, 0)]);
    const jours = tableauDeCaisse(-5_000, releve);
    expect(jours.at(-1)!.solde).toBe(releve.at(-1)!.solde);
    expect(jours.at(-1)!.solde).toBe(4_000);
  });

  it("sans opération, aucun jour", () => {
    expect(tableauDeCaisse(12_000, [])).toEqual([]);
  });
});

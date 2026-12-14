import { describe, expect, it } from "vitest";

import { BAREME_ITS_2024, calculerBulletinPaie, ecriturePaie, partsFiscalesDe, reductionChargesFamille, refusBareme, totaliser } from "@/modules/paie/calcul";

/**
 * Barème ivoirien 2024, sur un salaire fictif : 300 000 F de base, 25 000 F
 * de transport, 1 part. Chaque montant est recalculé à la main ci-dessous.
 */
describe("barème ivoirien 2024", () => {
  const c = calculerBulletinPaie({ salaireBase: 300_000, primesImposables: 0, indemnitesNonImposables: 25_000, retenuesDiverses: 0, partsFiscales: 10 }, BAREME_ITS_2024);

  it("cotisations : retraite sur le brut, prestations et accident plafonnés à 75 000, CMU au forfait", () => {
    expect(c.cnpsSalarie).toBe(18_900); // 6,3 %
    expect(c.cnpsPatronal).toBe(23_100); // 7,7 %
    expect(c.assiettePrestations).toBe(75_000);
    expect(c.prestationsFamiliales).toBe(4_313); // 5,75 % de 75 000 = 4 312,5
    expect(c.accidentTravail).toBe(1_500); // 2 %
    expect(c.cmuSalarie).toBe(500);
    expect(c.cmuPatronal).toBe(500);
  });

  it("ITS sur le brut imposable, sans déduire la retraite", () => {
    expect(c.baseImposable).toBe(300_000);
    // 16 % de 75 000 à 240 000, 21 % de 240 000 à 300 000
    expect(c.impotBrut).toBe(26_400 + 12_600);
    expect(c.ricf).toBe(0);
    expect(c.impot).toBe(39_000);
  });

  it("taxes de l'employeur sur le brut : 1,2 % + 0,4 % + 1,2 %", () => {
    expect([c.contributionEmployeur, c.taxeApprentissage, c.formationContinue]).toEqual([3_600, 1_200, 3_600]);
    expect(c.taxesEmployeur).toBe(8_400);
  });

  it("net et coût employeur", () => {
    expect(c.net).toBe(300_000 - 18_900 - 500 - 39_000 + 25_000);
    expect(c.chargesPatronales).toBe(23_100 + 4_313 + 1_500 + 500);
    expect(c.coutTotal).toBe(325_000 + 29_413 + 8_400);
  });

  it("passe une écriture équilibrée : CMU à la CNPS, taxes de l'employeur avec l'impôt", () => {
    const totaux = totaliser([{ ...c, indemnitesNonImposables: 25_000, retenuesDiverses: 0 }]);
    expect(totaux.totalCnps).toBe(18_900 + 500 + 29_413);
    const e = ecriturePaie({ mois: "2026-11", date: "2026-11-30", totaux, salaries: 1 });
    const par = (compte: string) => e.lignes.find((l) => l.compte === compte);
    expect(par("6413")?.debit).toBe(8_400);
    expect(par("447")?.credit).toBe(39_000 + 8_400);
    expect(par("422")?.credit).toBe(c.net);
  });

  it("réduit l'impôt par demi-part (RICF), sans le rendre négatif", () => {
    expect(reductionChargesFamille(10, 5_500)).toBe(0);
    expect(reductionChargesFamille(15, 5_500)).toBe(5_500);
    expect(reductionChargesFamille(30, 5_500)).toBe(22_000);
    expect(reductionChargesFamille(70, 5_500)).toBe(44_000);
    const deux = calculerBulletinPaie({ salaireBase: 300_000, primesImposables: 0, indemnitesNonImposables: 0, retenuesDiverses: 0, partsFiscales: 20 }, BAREME_ITS_2024);
    expect(deux.impot).toBe(39_000 - 11_000);
    const petit = calculerBulletinPaie({ salaireBase: 80_000, primesImposables: 0, indemnitesNonImposables: 0, retenuesDiverses: 0, partsFiscales: 30 }, BAREME_ITS_2024);
    expect(petit.impotBrut).toBe(800);
    expect(petit.impot).toBe(0);
  });

  it("compte les parts d'après le dossier", () => {
    expect(partsFiscalesDe(null, null)).toBe(10);
    expect(partsFiscalesDe("celibataire", 0)).toBe(10);
    expect(partsFiscalesDe("marie", 0)).toBe(20);
    expect(partsFiscalesDe("marie", 2)).toBe(30);
    expect(partsFiscalesDe("celibataire", 1)).toBe(20);
    expect(partsFiscalesDe("marie", 9)).toBe(50);
  });

  it("garde l'ancien calcul pour un barème enregistré avant ces champs", () => {
    const ancien = { ...BAREME_ITS_2024 };
    for (const k of ["plafondPrestationsMensuel", "cmuSalarie", "cmuPatronal", "impotSurBrut", "reductionParDemiPart", "contributionEmployeurBp", "taxeApprentissageBp", "formationContinueBp"] as const) delete ancien[k];
    expect(refusBareme(ancien)).toBeNull();
    const a = calculerBulletinPaie({ salaireBase: 300_000, primesImposables: 0, indemnitesNonImposables: 0, retenuesDiverses: 0 }, ancien);
    expect(a.baseImposable).toBe(300_000 - 18_900);
    expect(a.prestationsFamiliales).toBe(17_250);
    expect(a.cmuSalarie + a.taxesEmployeur).toBe(0);
    expect(refusBareme(BAREME_ITS_2024)).toBeNull();
  });
});

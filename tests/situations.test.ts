import { describe, expect, it } from "vitest";

import { ecritureDeductionsSituation } from "@/lib/comptabilite/ecritures";
import {
  conditionsDefaut,
  CUMUL_NUL,
  cumulAu,
  decompter,
  factureDeSituation,
  lireCumul,
  lirePourcentBp,
  refusConditions,
  remboursementCumule,
  type ConditionsSituation,
  type Cumul,
} from "@/modules/projets/situations-regles";

const marche = (c: Partial<ConditionsSituation> = {}): ConditionsSituation => ({ montantMarcheHt: 100_000_000, ...conditionsDefaut(), ...c });

describe("situations de travaux : décompte", () => {
  it("applique les décisions de la direction : retenue 5 %, TVA 18 %", () => {
    const d = decompter(30_000_000, CUMUL_NUL, marche());
    expect(d.periode).toEqual({ travauxHt: 30_000_000, tva: 5_400_000, retenue: 1_500_000, remboursementAvance: 0, netAPayer: 33_900_000 });
    expect(d.avancementBp).toBe(3_000);
  });

  it("rembourse l'avance au prorata des travaux par défaut", () => {
    const c = marche({ avanceDemarrage: 10_000_000 });
    const d = decompter(30_000_000, CUMUL_NUL, c);
    expect(d.periode.remboursementAvance).toBe(3_000_000);
    expect(d.periode.netAPayer).toBe(30_000_000 + 5_400_000 - 1_500_000 - 3_000_000);
    expect(d.avanceRestante).toBe(7_000_000);
  });

  it("rembourse l'avance entre deux seuils du marché", () => {
    const c = marche({ avanceDemarrage: 10_000_000, remboursementDebutBp: 2_000, remboursementFinBp: 8_000 });
    expect(remboursementCumule(10_000_000, c)).toBe(0);
    expect(remboursementCumule(20_000_000, c)).toBe(0);
    expect(remboursementCumule(50_000_000, c)).toBe(5_000_000);
    expect(remboursementCumule(80_000_000, c)).toBe(10_000_000);
    expect(remboursementCumule(95_000_000, c)).toBe(10_000_000);
  });

  it("la situation est la différence des cumuls : la somme retombe exactement sur le marché", () => {
    const c = marche({ montantMarcheHt: 87_654_321, tauxRetenueBp: 750, avanceDemarrage: 13_131_313, remboursementDebutBp: 1_500, remboursementFinBp: 8_500 });
    const paliers = [3_333_333, 11_111_111, 27_777_777, 40_404_041, 66_666_667, 87_654_321];
    let precedent: Cumul = CUMUL_NUL;
    const total = { ...CUMUL_NUL };
    for (const p of paliers) {
      const d = decompter(p, precedent, c);
      for (const k of Object.keys(total) as (keyof Cumul)[]) total[k] += d.periode[k];
      // Chaque période est un entier : jamais de demi-franc.
      for (const v of Object.values(d.periode)) expect(Number.isInteger(v)).toBe(true);
      precedent = d.cumul;
    }
    expect(total).toEqual(cumulAu(87_654_321, c));
    expect(total.remboursementAvance).toBe(13_131_313);
    expect(total.retenue).toBe(Math.round((87_654_321 * 750) / 10_000));
    expect(decompter(87_654_321, cumulAu(66_666_667, c), c).avancementBp).toBe(10_000);
  });

  it("part du cumul précédent ENREGISTRÉ, même s'il diffère du calcul du jour", () => {
    const enregistre: Cumul = { travauxHt: 20_000_000, tva: 3_600_000, retenue: 0, remboursementAvance: 0, netAPayer: 23_600_000 };
    const d = decompter(30_000_000, enregistre, marche());
    expect(d.periode.retenue).toBe(1_500_000);
    expect(d.periode.netAPayer).toBe(d.cumul.netAPayer - 23_600_000);
  });

  it("reste exact sur un très gros marché", () => {
    const c = marche({ montantMarcheHt: 9_000_000_000_000, avanceDemarrage: 1_234_567_890_123 });
    const d = decompter(4_500_000_000_001, CUMUL_NUL, c);
    expect(d.cumul.tva).toBe(810_000_000_000);
    expect(d.cumul.retenue).toBe(225_000_000_000);
    expect(d.cumul.remboursementAvance).toBe(617_283_945_062);
  });

  it("refuse un cumul qui recule, qui stagne ou qui dépasse le marché", () => {
    const precedent = cumulAu(30_000_000, marche());
    expect(() => decompter(30_000_000, precedent, marche())).toThrow(/dépasser celui de la situation précédente/);
    expect(() => decompter(20_000_000, precedent, marche())).toThrow(/dépasser/);
    expect(() => decompter(100_000_001, precedent, marche())).toThrow(/avenant/);
    expect(() => decompter(0, CUMUL_NUL, marche())).toThrow(/cumul HT/);
    expect(() => decompter(1.5, CUMUL_NUL, marche())).toThrow(/cumul HT/);
  });

  it("refuse des conditions incohérentes", () => {
    expect(refusConditions(marche())).toBeNull();
    expect(refusConditions(marche({ montantMarcheHt: 0 }))).toMatch(/montant HT/);
    expect(refusConditions(marche({ tauxRetenueBp: 2_500 }))).toMatch(/retenue/);
    expect(refusConditions(marche({ tauxTvaBp: -1 }))).toMatch(/TVA/);
    expect(refusConditions(marche({ avanceDemarrage: 100_000_001 }))).toMatch(/avance/);
    expect(refusConditions(marche({ remboursementDebutBp: 8_000, remboursementFinBp: 8_000 }))).toMatch(/remboursement/);
    expect(refusConditions(marche({ remboursementFinBp: 10_001 }))).toMatch(/remboursement/);
  });
});

describe("situations de travaux : lectures", () => {
  it("lit un pourcentage sans flottant", () => {
    expect(lirePourcentBp("5")).toBe(500);
    expect(lirePourcentBp("2,5")).toBe(250);
    expect(lirePourcentBp("18.00")).toBe(1_800);
    expect(lirePourcentBp(" 7,25 % ")).toBe(725);
    expect(lirePourcentBp("0,05")).toBe(5);
    expect(lirePourcentBp("1,234")).toBeNull();
    expect(lirePourcentBp("-5")).toBeNull();
    expect(lirePourcentBp("")).toBeNull();
  });

  it("relit un cumul enregistré, une valeur illisible vaut zéro", () => {
    expect(lireCumul({ travauxHt: 10, tva: 2, retenue: 1, remboursementAvance: 0, netAPayer: 11 })).toEqual({ travauxHt: 10, tva: 2, retenue: 1, remboursementAvance: 0, netAPayer: 11 });
    expect(lireCumul({ travauxHt: 1.5, tva: "2" })).toEqual(CUMUL_NUL);
    expect(lireCumul(null)).toEqual(CUMUL_NUL);
  });
});

describe("facture d'une situation", () => {
  const c = { montantMarcheHt: 120_000_000, ...conditionsDefaut(), avanceDemarrage: 12_000_000 };
  const precedent = cumulAu(30_000_000, c);

  it("reprend le HT, le taux et les déductions de la période", () => {
    const decompte = decompter(54_000_000, precedent, c);
    expect(factureDeSituation({ numero: "SIT-2026-00002", rang: 2, arreteeAu: "2026-12-31", decompte, conditions: c })).toEqual({
      designation: "Travaux exécutés — situation n° 2 (SIT-2026-00002) arrêtée au 31/12/2026",
      montantHt: 24_000_000,
      tauxTvaBp: 1_800,
      retenue: 1_200_000,
      avance: 2_400_000,
    });
  });

  it("passe retenue au 4117 et avance au 4191 contre le 411 du client, équilibré", () => {
    const e = ecritureDeductionsSituation({ numero: "FAC-2026-00001", date: "2026-12-05", client: "Mairie", compteAuxiliaire: "411001", retenue: 1_200_000, avance: 2_400_000 });
    expect(e.piece).toBe("FAC-2026-00001-DED");
    expect(e.lignes.map((l) => [l.compte, l.auxiliaire ?? null, l.debit, l.credit])).toEqual([
      ["4117", null, 1_200_000, 0],
      ["4191", null, 2_400_000, 0],
      ["411", "411001", 0, 3_600_000],
    ]);
    expect(() => ecritureDeductionsSituation({ numero: "F", date: "2026-12-05", client: "M", compteAuxiliaire: "4", retenue: -1, avance: 0 })).toThrow();
  });
});

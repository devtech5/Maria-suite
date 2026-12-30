import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { depuisTtc, lireSaisie } from "@/lib/calculette";
import { fmt, fmtCompact, fmtEntier } from "@/lib/format";
import { resumeDetail } from "@/lib/journal";
import { montantEnLettres } from "@/lib/lettres";
import { versCsv } from "@/lib/rapports/types";
import { poserReglages, REGLAGES_PAR_DEFAUT, symboleCourt } from "@/lib/reglages";
import { clavierMontant, enUnites, montantEnSaisie, montantOuZero, montantSaisi, montantSigneSaisi } from "@/lib/saisie-montant";
import { lirePrix } from "@/modules/projets/dqe-regles";
import { lireMontant as montantReprise } from "@/modules/reprise/calcul";
import { lireMontant as montantReleve } from "@/modules/tresorerie/calcul";

/** Espaces fines et insécables ramenées à l'espace, pour lire les attentes. */
const lisible = (t: string) => t.replace(/[\u202f\u00a0]/g, " ");
const en = (devise: string, pays: string) => poserReglages({ ...REGLAGES_PAR_DEFAUT, devise, pays });

afterEach(() => poserReglages(null));

describe("en francs CFA, rien ne change", () => {
  it("lit et affiche des entiers", () => {
    expect(montantSaisi("10 000 000")).toBe(10_000_000);
    expect(montantSaisi("1.250.000")).toBe(1_250_000);
    expect(montantSaisi("12 500,00")).toBe(12_500);
    expect(montantSaisi("")).toBeNull();
    expect(lisible(fmt(1_250_000))).toBe("1 250 000");
    expect(fmtCompact(48_750_450)).toBe("48,8 M");
    expect(montantEnSaisie(2900)).toBe("2900");
    expect(symboleCourt()).toBe("F");
    expect(clavierMontant()).toBe("numeric");
    expect(montantEnLettres(250_000)).toBe("Deux cent cinquante mille francs CFA");
  });

  it("refuse une décimale au lieu de l'avaler", () => {
    for (const t of ["10,5", "10.5", "1.5", "12,50"]) expect(montantSaisi(t), t).toBeNaN();
  });
});

describe("en euros, le centime est l'unité gardée", () => {
  beforeEach(() => en("EUR", "FR"));

  it("lit ce que l'on tape", () => {
    for (const [t, v] of [["1250", 125_000], ["1 250,5", 125_050], ["1250.50", 125_050], ["1.250", 125_000], ["1.250,50", 125_050], ["1,250.50", 125_050], ["0,05", 5], [",5", 50], ["12,", 1200]] as const)
      expect(montantSaisi(t), t).toBe(v);
    for (const t of ["12,345", "1,2,3", "abc", "12 €", "-5", "1.25.0"]) expect(montantSaisi(t), t).toBeNaN();
    expect(montantSigneSaisi("− 15,30")).toBe(-1530);
    expect(montantOuZero("")).toBe(0);
  });

  it("affiche les centimes, et jamais ceux d'un compte de choses", () => {
    expect(lisible(fmt(125_050))).toBe("1 250,50");
    expect(fmt(0)).toBe("0,00");
    expect(fmtCompact(4_875_045_000)).toBe("48,8 M");
    expect(fmtEntier(125)).toBe("125");
    expect(symboleCourt()).toBe("€");
    expect(clavierMontant()).toBe("decimal");
    expect(enUnites(125_050)).toBe(1250.5);
  });

  it("ce qui préremplit un champ se relit à l'identique", () => {
    for (const v of [0, 5, 50, 100, 1230, 125_050, 99_999_999]) {
      expect(montantSaisi(montantEnSaisie(v)), String(v)).toBe(v);
      expect(montantSaisi(fmt(v)), fmt(v)).toBe(v);
    }
    expect(montantSigneSaisi(montantEnSaisie(-1530))).toBe(-1530);
  });

  it("lit les fichiers importés dans la même unité", () => {
    expect(montantReprise("1 250,50 €")).toBe(125_050);
    expect(montantReleve("-1 250,50")).toBe(-125_050);
    expect(montantReleve("1.250,505")).toBe(125_051);
    expect(montantReleve("(42)")).toBe(-4200);
    expect(lirePrix("12,5")).toBe(1250);
  });

  it("écrit le montant en toutes lettres", () => {
    expect(montantEnLettres(125_050)).toBe("Mille deux cent cinquante euros et cinquante centimes");
    expect(montantEnLettres(100)).toBe("Un euro");
    expect(montantEnLettres(200_000_001)).toBe("Deux millions d'euros et un centime");
  });

  it("exporte des nombres que le tableur additionne", () => {
    const csv = versCsv({ colonnes: [{ cle: "n", libelle: "Nom", type: "texte" }, { cle: "m", libelle: "Montant", type: "montant" }], lignes: [{ n: "A", m: 1050 }, { n: "B", m: 25 }] });
    expect(csv).toContain("A;10,5");
    expect(csv).toContain("Total;10,75");
  });

  it("extrait la TVA au centime dans la calculette", () => {
    expect(depuisTtc(lireSaisie("19,99")!, lireSaisie("20")!)).toEqual({ ht: 1666, tva: 333, ttc: 1999 });
  });

  it("lit les montants du journal, sans toucher aux autres nombres", () => {
    expect(lisible(resumeDetail({ montant: 125_050, lignes: 3 }))).toBe("montant : 1 250,50 · lignes : 3");
  });
});

describe("devises à une autre subdivision", () => {
  it("le dinar tunisien a trois décimales, le yen aucune", () => {
    en("TND", "TN");
    expect(montantSaisi("12,5")).toBe(12_500);
    expect(fmt(12_500)).toBe("12,500");
    en("JPY", "JP");
    expect(montantSaisi("1 200")).toBe(1200);
    expect(lisible(fmt(1200))).toBe("1 200");
  });
});

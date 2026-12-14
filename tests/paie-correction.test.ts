import { describe, expect, it } from "vitest";

import { dateCorrectionPaie, gestesBulletin, refusAnnulationBulletin, totauxDuBulletin } from "@/modules/paie/calcul";
import { bonToucheArgent, gestesBonPaiement } from "@/modules/personnes/paie";

describe("bulletins : annulation et gestes", () => {
  const valide = { statut: "validee", cnpsVerseeLe: null, impotVerseLe: null };

  it("n'annule qu'un bulletin validé, non annulé, avant tout versement, avec un motif", () => {
    const b = { numero: "BUL-2026-09-0001", annuleLe: null };
    expect(refusAnnulationBulletin(b, valide, "Prime oubliée")).toBeNull();
    expect(refusAnnulationBulletin({ numero: null, annuleLe: null }, { ...valide, statut: "preparation" }, "x x x")).toMatch(/pas validé/);
    expect(refusAnnulationBulletin({ ...b, annuleLe: new Date() }, valide, "Doublon")).toMatch(/déjà annulé/);
    expect(refusAnnulationBulletin(b, { ...valide, cnpsVerseeLe: "2026-10-10" }, "Erreur")).toMatch(/versés/);
    expect(refusAnnulationBulletin(b, { ...valide, impotVerseLe: "2026-10-10" }, "Erreur")).toMatch(/versés/);
    expect(refusAnnulationBulletin(b, valide, "  ")).toMatch(/motif/);
  });

  it("date la correction au jour, jamais avant la fin du mois de paie", () => {
    expect(dateCorrectionPaie("2026-09", "2026-10-08")).toBe("2026-10-08");
    expect(dateCorrectionPaie("2026-12", "2026-12-01")).toBe("2026-12-31");
  });

  it("isole la part d'un bulletin dans les totaux du mois, en entiers", () => {
    const t = totauxDuBulletin({ brut: 320_000, indemnitesNonImposables: 10_000, retenuesDiverses: 5_000, cnpsSalarie: 20_160, impot: 18_000, net: 286_840, cnpsPatronal: 24_640, prestationsFamiliales: 18_000, accidentTravail: 6_400, cmuSalarie: 0, cmuPatronal: 0, contributionEmployeur: 0, taxeApprentissage: 0, formationContinue: 0 });
    expect(t).toEqual({ brut: 320_000, indemnites: 10_000, retenues: 5_000, cnpsSalarie: 20_160, cmuSalarie: 0, impot: 18_000, net: 286_840, chargesPatronales: 49_040, taxesEmployeur: 0, totalCnps: 69_200 });
  });

  it("en préparation : modifier et supprimer ; validé : modifier et annuler pour qui administre, avant versement ; jamais supprimer", () => {
    const preparer = { preparer: true, administrer: false };
    const administrer = { preparer: false, administrer: true };
    expect(gestesBulletin({ valide: false, annule: false }, { versee: false }, preparer)).toEqual({ modifier: true, supprimer: true, annuler: false });
    expect(gestesBulletin({ valide: true, annule: false }, { versee: false }, preparer)).toEqual({ modifier: false, supprimer: false, annuler: false });
    expect(gestesBulletin({ valide: true, annule: false }, { versee: false }, administrer)).toEqual({ modifier: true, supprimer: false, annuler: true });
    expect(gestesBulletin({ valide: true, annule: false }, { versee: true }, administrer)).toEqual({ modifier: false, supprimer: false, annuler: false });
    expect(gestesBulletin({ valide: true, annule: true }, { versee: false }, administrer)).toEqual({ modifier: false, supprimer: false, annuler: false });
  });
});

describe("bons de paiement d'intervenant : gestes", () => {
  it("qui administre modifie et annule un bon en vigueur, supprime toujours ; sans le droit, rien", () => {
    expect(gestesBonPaiement({ annule: false }, { administrer: true })).toEqual({ modifier: true, annuler: true, supprimer: true });
    expect(gestesBonPaiement({ annule: true }, { administrer: true })).toEqual({ modifier: false, annuler: false, supprimer: true });
    expect(gestesBonPaiement({ annule: false }, { administrer: false })).toEqual({ modifier: false, annuler: false, supprimer: false });
    expect(bonToucheArgent({ montant: 50_000, moyen: "especes" }, { montant: 50_000, moyen: "especes" })).toBe(false);
    expect(bonToucheArgent({ montant: 50_000, moyen: "especes" }, { montant: 45_000, moyen: "especes" })).toBe(true);
    expect(bonToucheArgent({ montant: 50_000, moyen: "especes" }, { montant: 50_000, moyen: "mobile_money" })).toBe(true);
  });
});

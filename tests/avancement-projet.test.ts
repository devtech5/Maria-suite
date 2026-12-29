import { describe, expect, it } from "vitest";

import { avancementProjet, type MatiereAvancement } from "@/modules/projets/avancement-regles";

const rien: MatiereAvancement = { statut: "en_cours", termineLe: null, planning: null, situation: null, journal: null };
const planning = { bp: 4_200, le: "2027-02-01" };
const situation = { bp: 3_599, le: "2027-02-10" };
const journal = { taux: 30, le: "2027-02-12" };

describe("avancement d'un projet", () => {
  it("dit « non renseigné » plutôt que 0 % quand rien n'est relevé", () => {
    expect(avancementProjet(rien)).toEqual({ taux: null, source: null, le: null });
    expect(avancementProjet({ ...rien, planning: { bp: 0, le: "2027-01-01" } }).taux).toBeNull();
  });
  it("prend le planning, puis la situation, puis le journal", () => {
    expect(avancementProjet({ ...rien, planning, situation, journal })).toEqual({ taux: 42, source: "planning", le: "2027-02-01" });
    expect(avancementProjet({ ...rien, planning: { bp: 0, le: "2027-02-01" }, situation, journal })).toMatchObject({ taux: 35, source: "situation" });
    expect(avancementProjet({ ...rien, journal })).toEqual({ taux: 30, source: "journal", le: "2027-02-12" });
    expect(avancementProjet({ ...rien, journal: { taux: 0, le: "2027-02-12" } }).taux).toBe(0);
  });
  it("n'annonce 100 % qu'à la fin", () => {
    expect(avancementProjet({ ...rien, situation: { bp: 9_999, le: "2027-02-10" } }).taux).toBe(99);
    expect(avancementProjet({ ...rien, statut: "termine", termineLe: "2027-03-01", journal })).toEqual({ taux: 100, source: "termine", le: "2027-03-01" });
  });
});

import { describe, expect, it } from "vitest";

import { presetRole } from "@/lib/droits/catalogue";
import { droitsDuPoste } from "@/lib/droits/roles-postes";
import { entreesMasqueesDuRole } from "@/lib/droits/rubriques";
import { etatConsommation, exerciceChoisi, exerciceParDefaut, gestesBudget, lireLignesBudget, posteBudgetDuCompte, suivreBudget, tauxConsomme, type ActeurBudget, type BudgetExamine } from "@/modules/budgets/regles";

const acteur = (userId: string, plus: Partial<ActeurBudget> = {}): ActeurBudget => ({ userId, estProprietaire: false, serviceId: "it", preparer: true, direction: false, comptabilite: false, ...plus });
const budget = (plus: Partial<BudgetExamine> = {}): BudgetExamine => ({ serviceId: "it", statut: "brouillon", numero: null, soumisParUserId: null, directionParUserId: null, ...plus });
const agent = acteur("agent");
const pdg = acteur("pdg", { serviceId: "dg", direction: true });
const comptable = acteur("comptable", { serviceId: "daf", comptabilite: true });

describe("circuit d'un budget", () => {
  it("se prépare dans son département, pas dans celui d'un autre", () => {
    expect(gestesBudget(budget(), agent)).toEqual({ modifier: true, supprimer: true, actions: ["soumettre"] });
    expect(gestesBudget(budget({ serviceId: "rh" }), agent)).toEqual({ modifier: false, supprimer: false, actions: [] });
    expect(gestesBudget(budget({ statut: "a_corriger", numero: "BUD-1" }), agent)).toMatchObject({ modifier: true, supprimer: false });
  });

  it("passe par la direction, puis par la comptabilité, jamais dans l'autre ordre", () => {
    const soumis = budget({ statut: "soumis", soumisParUserId: "agent" });
    expect(gestesBudget(soumis, pdg).actions).toEqual(["valider_direction", "renvoyer", "rejeter"]);
    expect(gestesBudget(soumis, comptable).actions).toEqual([]);
    expect(gestesBudget(soumis, agent)).toEqual({ modifier: false, supprimer: false, actions: [] });
    const vu = budget({ statut: "valide_direction", soumisParUserId: "agent", directionParUserId: "pdg" });
    expect(gestesBudget(vu, comptable).actions).toEqual(["valider_comptabilite", "renvoyer", "rejeter"]);
    expect(gestesBudget(vu, pdg).actions).toEqual([]);
  });

  it("demande des personnes différentes, sauf au propriétaire", () => {
    const deux = acteur("deux", { direction: true, comptabilite: true });
    expect(gestesBudget(budget({ statut: "soumis", soumisParUserId: "deux" }), deux).actions).toEqual([]);
    const vu = budget({ statut: "valide_direction", soumisParUserId: "agent", directionParUserId: "deux" });
    expect(gestesBudget(vu, deux).actions).toEqual([]);
    expect(gestesBudget(vu, { ...deux, estProprietaire: true }).actions).toContain("valider_comptabilite");
  });
});

describe("droits des budgets", () => {
  it("la PDG valide pour la direction, la comptable pour la comptabilité", () => {
    const direction = "budgets.direction.valider";
    const compta = "budgets.comptabilite.valider";
    expect(droitsDuPoste("PDG")).toContain(direction);
    expect(droitsDuPoste("PDG")).not.toContain(compta);
    expect(presetRole("comptable")?.droits).toContain(compta);
    expect(presetRole("comptable")?.droits).not.toContain(direction);
    expect(presetRole("gerant")?.droits).not.toContain(direction);
    expect(entreesMasqueesDuRole("collaborateur")).not.toContain("/budgets");
  });
});

describe("lignes et suivi", () => {
  it("refuse une ligne incomplète ou un montant à virgule", () => {
    const ligne = { poste: "telecom", libelle: " Internet ", montant: 600_000, justification: "" };
    expect(lireLignesBudget([ligne])).toEqual([{ poste: "telecom", libelle: "Internet", montant: 600_000, justification: null }]);
    for (const faux of [{ ...ligne, montant: 10.5 }, { ...ligne, montant: 0 }, { ...ligne, montant: null }, { ...ligne, poste: "personnel" }, { ...ligne, libelle: "" }, null]) {
      expect(() => lireLignesBudget([faux])).toThrow(/Ligne 1/);
    }
    expect(() => lireLignesBudget("x")).toThrow();
  });

  it("range un compte dans son poste", () => {
    expect(["2441", "6042", "618", "628", "661", null].map(posteBudgetDuCompte)).toEqual(["equipements", "energie", "transport", "telecom", "autres", "autres"]);
  });

  it("compare poste par poste, dépenses non prévues comprises", () => {
    const suivi = suivreBudget([{ poste: "telecom", montant: 100 }], [{ poste: "telecom", montant: 130 }, { poste: "entretien", montant: 40 }]);
    expect(suivi).toEqual([
      { poste: "entretien", prevu: 0, realise: 40, reste: -40 },
      { poste: "telecom", prevu: 100, realise: 130, reste: -30 },
    ]);
    expect([tauxConsomme(100, 130), tauxConsomme(0, 40)]).toEqual([130, null]);
    expect([etatConsommation(100, 79), etatConsommation(100, 80), etatConsommation(100, 101), etatConsommation(0, 0)]).toEqual(["normal", "alerte", "depasse", "normal"]);
  });

  it("propose l'année suivante dès octobre", () => {
    expect([exerciceParDefaut("2026-09-30"), exerciceParDefaut("2026-10-01")]).toEqual([2026, 2027]);
    expect([exerciceChoisi("2026", "2026-12-29"), exerciceChoisi("1999", "2026-12-29")]).toEqual([2026, 2027]);
  });
});

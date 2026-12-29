import { describe, expect, it } from "vitest";

import { TOUS_LES_DROITS } from "@/lib/droits/catalogue";
import { appliquerCircuit, casePrecedente, casesDe, CIRCUITS_DEPART, faconsDeSigner, peutReglerCircuits, referenceVisa, TYPES_FICHE, type CaseVisa, type TypeFiche } from "@/modules/documents/visas/regles";

const cases: CaseVisa[] = [
  { place: "comptable", qualite: "La Comptable", nom: "Awa", comptes: ["awa"], droits: ["comptabilite.ecriture.enregistrer"] },
  { place: "pdg", qualite: "La PDG", nom: "Mariam", comptes: ["pdg"], droits: ["budgets.direction.valider"] },
  { place: "beneficiaire", qualite: "Le bénéficiaire", nom: "Koffi", comptes: [], surPlace: ["tresorerie.caisse.tenir"], horsOrdre: true },
];
const qui = (userId: string, ...droits: string[]) => ({ userId, nom: userId, droits: new Set(droits) });

describe("circuits de départ", () => {
  it("donne à chaque fiche au moins une case, sans doublon", () => {
    for (const type of Object.keys(TYPES_FICHE) as TypeFiche[]) {
      const places = CIRCUITS_DEPART[type].map((c) => c.place);
      expect(places.length, type).toBeGreaterThan(0);
      expect(new Set(places).size, type).toBe(places.length);
    }
  });
  it("va de l'intéressé à la direction, en passant par son responsable", () => {
    expect(CIRCUITS_DEPART.evaluation.map((c) => c.place)).toEqual(["collaborateur", "responsable", "pdg"]);
    expect(CIRCUITS_DEPART.conge.map((c) => c.place)).toEqual(["demandeur", "responsable", "direction"]);
  });
  it("pose qui signe sur chaque case", () => {
    expect(casesDe("ordre_virement", { pdg: { nom: "Mariam", comptes: ["pdg"] } })).toEqual([{ place: "pdg", qualite: "La PDG", cachet: true, nom: "Mariam", comptes: ["pdg"] }]);
  });
});

describe("circuit réglé", () => {
  const poste = (id: string) => (id === "daf" ? { place: "poste:daf", qualite: "DAF" } : null);
  it("réordonne, retire et ajoute un poste ; ignore l'inconnu et le doublon", () => {
    const r = appliquerCircuit(cases, [{ place: "pdg" }, { place: "poste:daf" }, { place: "poste:parti" }, { place: "pdg" }, { place: "comptable" }], poste);
    expect(r.map((c) => c.place)).toEqual(["pdg", "poste:daf", "comptable"]);
  });
  it("garde les cases de départ quand rien n'est réglé, ou que plus rien ne tient", () => {
    expect(appliquerCircuit(cases, null, poste)).toEqual(cases);
    expect(appliquerCircuit(cases, [{ place: "poste:parti" }], poste)).toEqual(cases);
  });
});

describe("tour de signature", () => {
  it("attend les cases précédentes, sauf le reçu du bénéficiaire", () => {
    expect(casePrecedente(cases, "comptable", new Set())).toBeNull();
    expect(casePrecedente(cases, "pdg", new Set())?.place).toBe("comptable");
    expect(casePrecedente(cases, "pdg", new Set(["comptable"]))).toBeNull();
    const apres = [cases[2], cases[0]];
    expect(casePrecedente(apres, "comptable", new Set())).toBeNull();
  });
  it("n'attend pas un poste vacant", () => {
    expect(casePrecedente([{ ...cases[0], comptes: [null] }, cases[1]], "pdg", new Set())).toBeNull();
  });
});

describe("qui signe", () => {
  const [comptable, , beneficiaire] = cases;
  it("le titulaire en son nom, un autre pour son ordre s'il en a le droit", () => {
    expect(faconsDeSigner(comptable, qui("awa"))).toEqual([{ facon: "compte", pourOrdre: null }]);
    expect(faconsDeSigner(comptable, qui("adjoint", "comptabilite.ecriture.enregistrer"))).toEqual([{ facon: "compte", pourOrdre: "Awa" }]);
    expect(faconsDeSigner(comptable, qui("intrus"))).toEqual([]);
  });
  it("qui a signé, ou tient une autre case, ne signe plus pour ordre ; ses propres cases lui restent", () => {
    expect(faconsDeSigner(comptable, qui("pdg", "comptabilite.ecriture.enregistrer"), true)).toEqual([]);
    expect(faconsDeSigner(comptable, qui("awa"), true)).toEqual([{ facon: "compte", pourOrdre: null }]);
  });
  it("le caissier recueille la signature du bénéficiaire présent, même après avoir signé", () => {
    expect(faconsDeSigner(beneficiaire, qui("caissier", "tresorerie.caisse.tenir"), true)).toEqual([{ facon: "sur_place" }]);
  });
});

it("la direction règle les circuits, pas la comptable", () => {
  expect(peutReglerCircuits(new Set(TOUS_LES_DROITS))).toBe(true);
  expect(peutReglerCircuits(new Set(["documents.signature.registre"]))).toBe(false);
});

it("la référence imprimée tient en huit caractères", () => {
  expect(referenceVisa("0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b")).toBe("2E3F4A5B");
});

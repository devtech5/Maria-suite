import { describe, expect, it } from "vitest";

import { DROITS_DE_TOUS, presetRole } from "@/lib/droits/catalogue";
import { droitsDuPoste } from "@/lib/droits/roles-postes";
import { gestesOrdre, joursMission, lireSaisieOrdre, montantsOrdre, voitOrdre, type ActeurOrdre, type OrdreExamine } from "@/modules/ordres-mission/regles";

const [A, B] = ["019a0000-0000-7000-8000-000000000001", "019a0000-0000-7000-8000-000000000002"];
const SAISIE = { objet: "Visite du site", destination: "Bouaké", depart: "2027-01-11", retour: "2027-01-13", transport: "vehicule_service", baremeId: A, missionnaires: [A, B, A], frais: [{ libelle: "Carburant", montant: 45_000 }] };

const acteur = (userId: string, plus: Partial<ActeurOrdre> = {}): ActeurOrdre => ({ userId, estProprietaire: false, dirigeant: false, serviceId: null, serviceEmetteur: false, reviser: false, valider: false, regler: false, ...plus });
const agent = acteur("agent", { serviceId: "btp", serviceEmetteur: true });
const assistante = acteur("assistante", { reviser: true });
const pdg = acteur("pdg", { dirigeant: true, reviser: true, valider: true });
const comptable = acteur("comptable", { regler: true });
const ordre = (plus: Partial<OrdreExamine> = {}): OrdreExamine => ({ serviceId: "btp", statut: "soumis", numero: "OM-2027-00001", creeParUserId: "agent", soumisParUserId: "agent", valideParUserId: null, missionnaires: ["agent"], ...plus });

describe("saisie d'un ordre de mission", () => {
  it("compte le départ et le retour, et multiplie par les missionnaires", () => {
    expect(joursMission("2027-01-11", "2027-01-11")).toBe(1);
    expect(joursMission("2026-12-30", "2027-01-02")).toBe(4);
    const s = lireSaisieOrdre(SAISIE);
    expect(s.missionnaires).toEqual([A, B]);
    expect(montantsOrdre({ ...s, montantJournalier: 15_000, missionnaires: 2 })).toEqual({ jours: 3, perdiemParPersonne: 45_000, totalPerdiem: 90_000, totalFrais: 45_000, total: 135_000 });
    expect(montantsOrdre({ ...s, montantJournalier: null, missionnaires: 2 }).total).toBe(45_000);
  });

  it("refuse ce qui ne tient pas", () => {
    expect(() => lireSaisieOrdre({ ...SAISIE, retour: "2027-01-10" })).toThrow(/précéder/);
    expect(() => lireSaisieOrdre({ ...SAISIE, depart: "2027-02-30" })).toThrow(/dates/);
    expect(() => lireSaisieOrdre({ ...SAISIE, missionnaires: [] })).toThrow(/missionnaire/);
    expect(() => lireSaisieOrdre({ ...SAISIE, frais: [{ libelle: "Péage", montant: 12.5 }] })).toThrow(/ligne 1/);
    expect(() => lireSaisieOrdre(null)).toThrow(/objet/);
  });
});

describe("circuit d'un ordre de mission", () => {
  it("l'assistant(e) révise, la PDG valide, la comptable met en paiement", () => {
    expect(gestesOrdre(ordre(), assistante).actions).toEqual(["reviser", "renvoyer", "rejeter"]);
    expect(gestesOrdre(ordre({ statut: "revise" }), assistante).actions).toEqual([]);
    expect(gestesOrdre(ordre(), pdg).actions).toEqual(["valider", "renvoyer", "rejeter"]);
    expect(gestesOrdre(ordre({ statut: "revise" }), pdg).actions).toContain("valider");
    expect(gestesOrdre(ordre({ statut: "revise" }), comptable).actions).toEqual([]);
    expect(gestesOrdre(ordre({ statut: "valide", valideParUserId: "pdg" }), comptable).actions).toEqual(["regler", "renvoyer"]);
  });

  it("nul ne décide de sa propre demande ni de son propre départ, sauf la PDG", () => {
    expect(gestesOrdre(ordre(), agent).actions).toEqual([]);
    expect(gestesOrdre(ordre({ soumisParUserId: "assistante" }), assistante)).toMatchObject({ corriger: false, actions: [] });
    expect(gestesOrdre(ordre({ missionnaires: ["assistante"] }), assistante).actions).toEqual([]);
    expect(gestesOrdre(ordre({ missionnaires: ["pdg"], soumisParUserId: "pdg" }), pdg).actions).toContain("valider");
    const informatique = acteur("info", { reviser: true, valider: true, regler: true });
    expect(gestesOrdre(ordre({ statut: "valide", valideParUserId: "info" }), informatique).actions).not.toContain("regler");
  });

  it("un département qui n'émet pas ne prépare rien, et un brouillon reste chez lui", () => {
    const brouillon = ordre({ statut: "brouillon", numero: null, soumisParUserId: null });
    expect(gestesOrdre(brouillon, agent)).toMatchObject({ modifier: true, supprimer: true, actions: ["soumettre"] });
    expect(gestesOrdre({ ...brouillon, creeParUserId: "autre" }, { ...agent, serviceEmetteur: false }).modifier).toBe(false);
    expect(voitOrdre(comptable, brouillon)).toBe(false);
    expect(voitOrdre(comptable, ordre({ statut: "valide" }))).toBe(true);
    expect(voitOrdre(acteur("voisin", { serviceId: "com" }), ordre())).toBe(false);
    expect(voitOrdre(acteur("voyageur"), ordre({ missionnaires: ["voyageur"] }))).toBe(true);
  });
});

it("les droits du circuit vont à l'assistant(e), à la PDG et à la comptable", () => {
  const [reviser, valider, regler] = ["missions.ordre.reviser", "missions.ordre.valider", "missions.ordre.regler"] as const;
  expect(DROITS_DE_TOUS).toContain("missions.ordre.emettre");
  expect(droitsDuPoste("Assistant(e)")).toContain(reviser);
  expect(droitsDuPoste("Assistant(e)")).not.toContain(valider);
  expect(droitsDuPoste("PDG")).toEqual(expect.arrayContaining([reviser, valider]));
  expect(droitsDuPoste("PDG")).not.toContain(regler);
  expect(presetRole("comptable")!.droits).toContain(regler);
  for (const d of [reviser, valider, regler]) {
    expect(presetRole("gerant")!.droits).not.toContain(d);
    expect(droitsDuPoste("Réceptionniste")).not.toContain(d);
  }
});

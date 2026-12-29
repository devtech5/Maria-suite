import { describe, expect, it } from "vitest";

import { avancement, gestePermis, normaliserLignes, parDepartement, peutTraiter, voitBesoin, type ActeurBesoin } from "@/modules/besoins/regles";

const DSI = "00000000-0000-4000-8000-000000000001";
const MGL = "00000000-0000-4000-8000-000000000002";
const ligne = { serviceId: DSI, designation: " Disque dur ", quantite: "2", motif: "", urgence: "haute" };
const acteur = (a: Partial<ActeurBesoin> = {}): ActeurBesoin => ({ userId: "moi", estProprietaire: false, serviceIds: [], superviser: false, ...a });

describe("expression de besoins", () => {
  it("nettoie les lignes et ignore celles laissées vides", () => {
    expect(normaliserLignes([ligne, { serviceId: "", designation: "", quantite: "1", motif: "" }])).toEqual([{ serviceId: DSI, designation: "Disque dur", quantite: 2, motif: "", urgence: "haute" }]);
  });

  it("refuse une ligne sans département, une quantité non entière, un formulaire vide", () => {
    expect(() => normaliserLignes([ligne, { ...ligne, serviceId: "" }])).toThrow(/Besoin 2 : choisissez le département/);
    expect(() => normaliserLignes([{ ...ligne, quantite: "1.5" }])).toThrow(/quantité/);
    expect(() => normaliserLignes([{ ...ligne, quantite: 0 }])).toThrow(/quantité/);
    expect(() => normaliserLignes([])).toThrow(/au moins un besoin/);
  });

  it("ne laisse répondre que le département concerné, jamais le demandeur", () => {
    expect(peutTraiter(acteur({ serviceIds: [DSI] }), { serviceId: DSI }, "autre")).toBe(true);
    expect(peutTraiter(acteur({ serviceIds: [MGL] }), { serviceId: DSI }, "autre")).toBe(false);
    expect(peutTraiter(acteur({ serviceIds: [DSI] }), { serviceId: DSI }, "moi")).toBe(false);
    expect(peutTraiter(acteur({ superviser: true }), { serviceId: DSI }, "moi")).toBe(false);
    expect(peutTraiter(acteur({ superviser: true, estProprietaire: true }), { serviceId: DSI }, "moi")).toBe(true);
  });

  it("montre le formulaire à son auteur et aux départements sollicités", () => {
    expect(voitBesoin(acteur(), "moi", [DSI])).toBe(true);
    expect(voitBesoin(acteur({ serviceIds: [MGL] }), "autre", [DSI, MGL])).toBe(true);
    expect(voitBesoin(acteur({ serviceIds: [MGL] }), "autre", [DSI])).toBe(false);
  });

  it("termine le tour quand plus aucune ligne n'attend", () => {
    expect(avancement([{ statut: "accepte" }, { statut: "a_traiter" }])).toBe("en_cours");
    expect(avancement([{ statut: "refuse" }, { statut: "annule" }])).toBe("repondu");
    expect(avancement([{ statut: "annule" }])).toBe("annule");
    expect(gestePermis("refuser", "accepte")).toBe(true);
    expect(gestePermis("accepter", "refuse")).toBe(false);
  });

  it("réunit les lignes par département", () => {
    expect(parDepartement([{ serviceId: DSI, n: 1 }, { serviceId: MGL, n: 2 }, { serviceId: DSI, n: 3 }]).map((g) => g.lignes.map((l) => l.n))).toEqual([[1, 3], [2]]);
  });
});

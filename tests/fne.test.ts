import { describe, expect, it } from "vitest";

import { adresseProductionValide, codeTva, corpsAvoir, corpsVente, lireReponse, modelePropose, motifsRefus, nccNormalise, telephoneIvoirien, type FactureFne } from "@/modules/fne/regles";

const facture = (p: Partial<FactureFne> = {}): FactureFne => ({
  modele: "B2B",
  paiement: "deferred",
  regime: "RNI",
  etablissement: "Siège",
  pointDeVente: "Caisse 1",
  client: { nom: "Client fictif", ncc: "1234567 a", telephone: "+225 07 01 02 03 04", email: "client@exemple.ci" },
  devise: null,
  cours: null,
  numero: "FA-2026-0001",
  lignes: [{ designation: "Ciment", quantite: 2500, unite: "sac", montantHt: 10_000, tauxTva: 1800 }],
  ...p,
});

describe("FNE : ce que la DGI attend", () => {
  it("reconnaît un NCC et un téléphone ivoiriens", () => {
    expect(nccNormalise(" 1234567 a ")).toBe("1234567A");
    expect(nccNormalise("CI-ABJ-1234567A")).toBeNull();
    expect(telephoneIvoirien("+225 07 01 02 03 04")).toBe("0701020304");
    expect(telephoneIvoirien("0025527 01 02 03 04")).toBeNull();
    expect(telephoneIvoirien("00225 27 01 02 03 04")).toBe("2701020304");
    expect(telephoneIvoirien("0901020304")).toBeNull();
  });

  it("propose le modèle d'après le client", () => {
    expect(modelePropose({ etranger: true, ncc: "1234567A" })).toBe("B2F");
    expect(modelePropose({ etranger: false, ncc: "1234567A" })).toBe("B2B");
    expect(modelePropose({ etranger: false, ncc: null })).toBe("B2C");
  });

  it("traduit la TVA selon le régime", () => {
    expect([1800, 900, 0].map((t) => codeTva(t, "RNI"))).toEqual(["TVA", "TVAB", "TVAC"]);
    expect(codeTva(0, "TEE")).toBe("TVAD");
    expect(codeTva(1925, "RNI")).toBeNull();
  });

  it("dit tout ce qui manque avant d'envoyer", () => {
    expect(motifsRefus(facture())).toEqual([]);
    expect(motifsRefus(facture({ client: { nom: "X", ncc: null, telephone: null, email: null } }))).toHaveLength(3);
    expect(motifsRefus(facture({ modele: "B2F", client: { nom: "X", ncc: null, telephone: "+33 1 02 03 04 05", email: "a@b.fr" } }))).toHaveLength(2);
    expect(motifsRefus(facture({ modele: "B2F", devise: "EUR", cours: 655.957, client: { nom: "X", ncc: null, telephone: "+33 1 02 03 04 05", email: "a@b.fr" } }))).toEqual([]);
    expect(motifsRefus(facture({ regime: "RME" }))).toEqual(["Seuls les régimes réels (RNI, RSI) facturent la TVA."]);
    expect(motifsRefus(facture({ lignes: [{ designation: "X", quantite: -1000, unite: "u", montantHt: 1, tauxTva: 1800 }] }))).toHaveLength(1);
  });

  it("envoie un prix net qui redonne le montant de la ligne, sans champ de remise", () => {
    for (const [quantite, montantHt] of [[2500, 10_000], [3000, 10_000], [333, 99_999], [7000, 1_234_567_891]]) {
      const [l] = corpsVente(facture({ lignes: [{ designation: "X", quantite, unite: "u", montantHt, tauxTva: 1800 }] })).items;
      expect(Math.round(l.quantity * l.amount)).toBe(montantHt);
      expect(l.discount).toBe(0);
    }
    expect(corpsVente(facture())).toMatchObject({ invoiceType: "sale", template: "B2B", clientNcc: "1234567A", clientPhone: "0701020304", foreignCurrencyRate: 0 });
  });

  it("cite les articles de la facture dans l'avoir, sans jamais reprendre plus", () => {
    const o = [{ quantite: 2000 }, { quantite: 1500 }];
    expect(corpsAvoir(["a", "b"], o, o)).toEqual({ items: [{ id: "a", quantity: 2 }, { id: "b", quantity: 1.5 }] });
    expect(corpsAvoir(["a"], o, o)).toHaveProperty("refus");
    const lignes = [{ id: "l1", quantite: 2000 }, { id: "l2", quantite: 1500 }];
    expect(corpsAvoir(["a", "b"], lignes, [{ ligneOrigineId: "l2", quantite: 500 }])).toEqual({ items: [{ id: "b", quantity: 0.5 }] });
    expect(corpsAvoir(["a", "b"], lignes, [{ ligneOrigineId: "l2", quantite: 1501 }])).toHaveProperty("refus");
    expect(corpsAvoir(["a", "b"], lignes, [{ ligneOrigineId: "l9", quantite: 1 }])).toHaveProperty("refus");
    expect(corpsAvoir(["a", "b"], o, [{ quantite: 2001 }, { quantite: 1500 }])).toHaveProperty("refus");
  });

  it("lit la réponse, et ne prend pas pour certifiée une réponse sans numéro ni jeton", () => {
    expect(lireReponse({ reference: "R1", token: "https://exemple/x", balance_sticker: 12, invoice: { id: "f", items: [{ id: "a" }] } })).toEqual({ reference: "R1", jeton: "https://exemple/x", soldeStickers: 12, fneId: "f", articles: ["a"] });
    expect(lireReponse({ reference: "R1", token: "t" })).toMatchObject({ fneId: null, articles: [], soldeStickers: null });
    for (const r of [null, "ok", {}, { reference: "R1" }]) expect(lireReponse(r)).toBeNull();
  });

  it("n'envoie la clé qu'à la DGI, en HTTPS", () => {
    expect(adresseProductionValide("https://www.services.fne.dgi.gouv.ci/ws/")).toBe("https://www.services.fne.dgi.gouv.ci/ws");
    for (const a of ["http://fne.dgi.gouv.ci/ws", "https://dgi.gouv.ci.exemple.com", "https://fauxdgi.gouv.ci", "https://u:p@fne.dgi.gouv.ci", "https://127.0.0.1", "x"]) expect(adresseProductionValide(a)).toBeNull();
  });
});

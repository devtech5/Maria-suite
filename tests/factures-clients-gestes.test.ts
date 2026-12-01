import { describe, expect, it } from "vitest";

import { gestesFactureClient } from "@/modules/facturation/calcul";

const annuler = { annuler: true, administrer: false };
const administrer = { annuler: false, administrer: true };

describe("gestesFactureClient", () => {
  it("qui annule les factures le fait par avoir tant qu'aucun règlement n'est reçu", () => {
    expect(gestesFactureClient({ nature: "facture", statut: "emise", regle: 0 }, annuler)).toEqual({ modifier: false, annuler: true, supprimer: false });
    expect(gestesFactureClient({ nature: "facture", statut: "emise", regle: 1 }, annuler)).toEqual({ modifier: false, annuler: false, supprimer: false });
  });
  it("qui administre rectifie et annule même réglée, supprime même annulée", () => {
    expect(gestesFactureClient({ nature: "facture", statut: "emise", regle: 50_000 }, administrer)).toEqual({ modifier: true, annuler: true, supprimer: true });
    expect(gestesFactureClient({ nature: "facture", statut: "annulee", regle: 0 }, administrer)).toEqual({ modifier: false, annuler: false, supprimer: true });
  });
  it("ni brouillon, ni devis, ni avoir", () => {
    expect(gestesFactureClient({ nature: "facture", statut: "brouillon", regle: 0 }, administrer)).toEqual({ modifier: false, annuler: false, supprimer: false });
    expect(gestesFactureClient({ nature: "devis", statut: "emise", regle: 0 }, administrer)).toEqual({ modifier: false, annuler: false, supprimer: false });
    expect(gestesFactureClient({ nature: "avoir", statut: "emise", regle: 0 }, administrer)).toEqual({ modifier: false, annuler: false, supprimer: false });
  });
});

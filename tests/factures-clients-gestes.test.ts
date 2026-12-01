import { describe, expect, it } from "vitest";

import { gestesAvoir, gestesDevis, gestesFactureClient } from "@/modules/facturation/calcul";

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

describe("gestesDevis", () => {
  const gerer = { gerer: true, administrer: false };
  const administrer = { gerer: false, administrer: true };
  it("qui établit les pièces annule un devis envoyé, rien d'autre", () => {
    expect(gestesDevis({ nature: "devis", statut: "emise" }, gerer)).toEqual({ modifier: false, annuler: true, supprimer: false });
    expect(gestesDevis({ nature: "devis", statut: "acceptee" }, gerer)).toEqual({ modifier: false, annuler: false, supprimer: false });
  });
  it("qui administre modifie, annule et supprime tant qu'il n'est pas facturé", () => {
    expect(gestesDevis({ nature: "devis", statut: "refusee" }, administrer)).toEqual({ modifier: true, annuler: true, supprimer: true });
    expect(gestesDevis({ nature: "devis", statut: "annulee" }, administrer)).toEqual({ modifier: false, annuler: false, supprimer: true });
    expect(gestesDevis({ nature: "devis", statut: "convertie" }, administrer)).toEqual({ modifier: false, annuler: false, supprimer: false });
    expect(gestesDevis({ nature: "facture", statut: "emise" }, administrer)).toEqual({ modifier: false, annuler: false, supprimer: false });
  });
});

describe("gestesAvoir", () => {
  it("seul qui administre les avoirs annule un avoir émis et supprime un avoir émis ou annulé", () => {
    expect(gestesAvoir({ nature: "avoir", statut: "emise" }, { administrer: true })).toEqual({ annuler: true, supprimer: true });
    expect(gestesAvoir({ nature: "avoir", statut: "annulee" }, { administrer: true })).toEqual({ annuler: false, supprimer: true });
    expect(gestesAvoir({ nature: "avoir", statut: "emise" }, { administrer: false })).toEqual({ annuler: false, supprimer: false });
    expect(gestesAvoir({ nature: "facture", statut: "emise" }, { administrer: true })).toEqual({ annuler: false, supprimer: false });
  });
});

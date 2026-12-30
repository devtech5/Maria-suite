import { describe, expect, it } from "vitest";

import { gestesAvoir, gestesDevis, gestesFactureClient, lignesAvoirPartiel } from "@/modules/facturation/calcul";

const annuler = { annuler: true, administrer: false };
const administrer = { annuler: false, administrer: true };

const facture = (o: { statut: string; regle: number; nature?: "devis" | "facture" | "avoir"; avoirsPartiels?: number; situationNumero?: string }) => ({ nature: "facture" as const, avoirsPartiels: 0, netAPayer: 100_000 - (o.avoirsPartiels ?? 0), situationNumero: null, ...o });
const ligne = (id: string, quantite: number, remise = 0) => ({ id, quantite, prixUnitaireHt: 1_000, remise });

describe("gestesFactureClient", () => {
  it("qui annule les factures le fait par avoir tant qu'aucun règlement n'est reçu", () => {
    expect(gestesFactureClient(facture({ statut: "emise", regle: 0 }), annuler)).toEqual({ modifier: false, annuler: true, supprimer: false, avoirPartiel: true });
    expect(gestesFactureClient(facture({ statut: "emise", regle: 1 }), annuler)).toEqual({ modifier: false, annuler: false, supprimer: false, avoirPartiel: true });
  });
  it("qui administre rectifie et annule même réglée, supprime même annulée", () => {
    expect(gestesFactureClient(facture({ statut: "emise", regle: 50_000 }), administrer)).toEqual({ modifier: true, annuler: true, supprimer: true, avoirPartiel: true });
    expect(gestesFactureClient(facture({ statut: "annulee", regle: 0 }), administrer)).toEqual({ modifier: false, annuler: false, supprimer: true, avoirPartiel: false });
  });
  it("ni brouillon, ni devis, ni avoir", () => {
    expect(gestesFactureClient(facture({ statut: "brouillon", regle: 0 }), administrer)).toEqual({ modifier: false, annuler: false, supprimer: false, avoirPartiel: false });
    expect(gestesFactureClient(facture({ nature: "devis", statut: "emise", regle: 0 }), administrer)).toEqual({ modifier: false, annuler: false, supprimer: false, avoirPartiel: false });
    expect(gestesFactureClient(facture({ nature: "avoir", statut: "emise", regle: 0 }), administrer)).toEqual({ modifier: false, annuler: false, supprimer: false, avoirPartiel: false });
  });
});

describe("avoir partiel", () => {
  it("se propose tant qu'il reste dû, jamais sur une situation ; la facture entière s'annule d'abord de ses avoirs", () => {
    expect(gestesFactureClient(facture({ statut: "emise", regle: 100_000 }), administrer).avoirPartiel).toBe(false);
    expect(gestesFactureClient(facture({ statut: "emise", regle: 0, situationNumero: "SIT-1" }), administrer).avoirPartiel).toBe(false);
    expect(gestesFactureClient(facture({ statut: "emise", regle: 0, avoirsPartiels: 10_000 }), administrer)).toEqual({ modifier: false, annuler: false, supprimer: false, avoirPartiel: true });
  });
  it("rend la remise entière au bout de tous les avoirs, sans franc perdu", () => {
    const l = ligne("a", 3_000, 100);
    const remises = [0, 1_000, 2_000].map((deja) => lignesAvoirPartiel([l], new Map([["a", deja]]), [{ ligneId: "a", quantite: 1_000 }])[0].remise);
    expect(remises).toEqual([33, 34, 33]);
  });
  it("ne reprend ni plus que facturé, ni une ligne étrangère, ni rien", () => {
    expect(() => lignesAvoirPartiel([ligne("a", 2_000)], new Map([["a", 1_500]]), [{ ligneId: "a", quantite: 501 }])).toThrow(/pas plus/);
    expect(() => lignesAvoirPartiel([ligne("a", 2_000)], new Map(), [{ ligneId: "b", quantite: 1 }])).toThrow(/pas sur cette facture/);
    expect(() => lignesAvoirPartiel([ligne("a", 2_000)], new Map(), [{ ligneId: "a", quantite: 0 }])).toThrow(/au moins une ligne/);
    expect(() => lignesAvoirPartiel([ligne("a", 2_000)], new Map(), [{ ligneId: "a", quantite: -1 }])).toThrow(/invalide/);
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

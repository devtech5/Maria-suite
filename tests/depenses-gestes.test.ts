import { describe, expect, it } from "vitest";

import { depenseToucheEcriture, gestesDepense } from "@/modules/projets/calcul";

const demandeur = { demander: true, administrer: false };
const administrateur = { demander: false, administrer: true };

describe("gestesDepense", () => {
  it("le demandeur corrige ou retire sa demande tant qu'elle attend, pas celle d'un autre", () => {
    expect(gestesDepense({ statut: "demandee", sienne: true }, demandeur)).toEqual({ modifier: true, annuler: true, supprimer: true });
    expect(gestesDepense({ statut: "demandee", sienne: false }, demandeur)).toEqual({ modifier: false, annuler: true, supprimer: false });
  });

  it("approuvée ou payée, seul qui administre la modifie ; payée, seul lui l'annule", () => {
    expect(gestesDepense({ statut: "approuvee", sienne: true }, demandeur)).toEqual({ modifier: false, annuler: true, supprimer: false });
    expect(gestesDepense({ statut: "payee", sienne: true }, demandeur)).toEqual({ modifier: false, annuler: false, supprimer: false });
    expect(gestesDepense({ statut: "payee", sienne: false }, administrateur)).toEqual({ modifier: true, annuler: true, supprimer: true });
  });

  it("une dépense close ne se modifie ni ne s'annule ; elle se retire de la liste", () => {
    expect(gestesDepense({ statut: "rejetee", sienne: true }, demandeur)).toEqual({ modifier: false, annuler: false, supprimer: true });
    expect(gestesDepense({ statut: "annulee", sienne: false }, administrateur)).toEqual({ modifier: false, annuler: false, supprimer: true });
    expect(gestesDepense({ statut: "annulee", sienne: false }, demandeur)).toEqual({ modifier: false, annuler: false, supprimer: false });
  });
});

describe("depenseToucheEcriture", () => {
  const base = { montant: 100_000, categorie: "materiaux", tauxTva: 0, projetId: null };
  it("objet et fournisseur seuls ne touchent pas l'écriture", () => {
    expect(depenseToucheEcriture(base, { ...base })).toBe(false);
  });
  it("montant, nature, TVA ou projet la touchent", () => {
    expect(depenseToucheEcriture(base, { ...base, montant: 90_000 })).toBe(true);
    expect(depenseToucheEcriture(base, { ...base, categorie: "transport" })).toBe(true);
    expect(depenseToucheEcriture(base, { ...base, tauxTva: 1800 })).toBe(true);
    expect(depenseToucheEcriture(base, { ...base, projetId: "x" })).toBe(true);
  });
});

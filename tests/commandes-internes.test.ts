import { describe, expect, it } from "vitest";

import {
  decompteCommande,
  libelleRemise,
  lireLigne,
  lireLignes,
  lireRemise,
  lireRemiseCommande,
  montantLigne,
  montantRemise,
  pourcentEnSaisie,
  regrouperParRubrique,
  remiseEnSaisie,
  rubriqueEnPhrase,
  totalCommande,
  type LigneCommandeInterne,
} from "@/modules/tresorerie/commandes-internes";

/** Le budget d'équipement de novembre 2026 : 1 410 000 F. */
const BUDGET: LigneCommandeInterne[] = [
  { rubrique: "Achat d'ordinateurs", designation: "Ordinateur — poste Technicien", quantite: 1, prixUnitaire: 300_000 },
  { rubrique: "Achat d'ordinateurs", designation: "Ordinateur — poste Assistant", quantite: 1, prixUnitaire: 300_000 },
  { rubrique: "Achat de téléphones", designation: "Téléphone — poste Commercial", quantite: 1, prixUnitaire: 50_000 },
  { rubrique: "Achat d'ordinateurs", designation: "Ordinateur — poste Commercial", quantite: 1, prixUnitaire: 300_000 },
  { rubrique: "Achat d'ordinateurs", designation: "Ordinateur — poste Informaticien", quantite: 1, prixUnitaire: 300_000 },
  { rubrique: "Achat de téléphones", designation: "Téléphone — poste Assistant", quantite: 1, prixUnitaire: 50_000 },
  { rubrique: "Abonnement flotte Orange", designation: "Numéros Orange — 2 mois d'avance", quantite: 11, prixUnitaire: 10_000 },
];

describe("bon de commande interne : calcul", () => {
  it("multiplie quantité et prix unitaire", () => {
    expect(montantLigne({ quantite: 11, prixUnitaire: 10_000 })).toBe(110_000);
  });

  it("totalise le budget d'équipement à 1 410 000 F", () => {
    expect(totalCommande(BUDGET)).toBe(1_410_000);
  });

  it("regroupe par rubrique dans l'ordre d'apparition, sous-totaux exacts", () => {
    const groupes = regrouperParRubrique(BUDGET);
    expect(groupes.map((g) => [g.rubrique, g.lignes.length, g.sousTotal])).toEqual([
      ["Achat d'ordinateurs", 4, 1_200_000],
      ["Achat de téléphones", 2, 100_000],
      ["Abonnement flotte Orange", 1, 110_000],
    ]);
    expect(groupes.reduce((s, g) => s + g.sousTotal, 0)).toBe(totalCommande(BUDGET));
  });

  it("refuse un montant de ligne hors des entiers sûrs", () => {
    expect(() => montantLigne({ quantite: 1_000_000, prixUnitaire: Number.MAX_SAFE_INTEGER })).toThrow();
  });
});

describe("bon de commande interne : lecture de la saisie", () => {
  it("accepte les nombres saisis avec espaces et ignore les lignes vides", () => {
    const r = lireLignes([
      { rubrique: " Achat de téléphones ", designation: "Téléphone", quantite: "2", prixUnitaire: "50 000" },
      { rubrique: "", designation: "", quantite: "", prixUnitaire: "" },
    ]);
    expect(r).toEqual([{ rubrique: "Achat de téléphones", designation: "Téléphone", quantite: 2, prixUnitaire: 50_000 }]);
  });

  it("refuse une quantité décimale ou nulle", () => {
    expect(lireLignes([{ designation: "Rame", quantite: "1,5", prixUnitaire: "3000" }])).toMatch(/Ligne 1 : quantité/);
    expect(lireLignes([{ designation: "Rame", quantite: "0", prixUnitaire: "3000" }])).toMatch(/Ligne 1 : quantité/);
  });

  it("refuse un prix décimal", () => {
    expect(lireLignes([{ designation: "Stylo", quantite: "1", prixUnitaire: "150.5" }])).toMatch(/prix unitaire/);
  });

  it("exige une désignation quand la ligne est entamée", () => {
    expect(lireLignes([{ designation: "", quantite: "3", prixUnitaire: "100" }])).toMatch(/désignation manquante/);
  });

  it("refuse un bon vide ou à zéro franc", () => {
    expect(lireLignes([])).toMatch(/au moins une ligne/);
    expect(lireLignes([{ designation: "Don", quantite: "1", prixUnitaire: "0" }])).toMatch(/zéro franc/);
  });

  it("refuse ce qui n'est pas une liste", () => {
    expect(lireLignes("n'importe quoi")).toBe("Lignes illisibles.");
  });

  it("met la rubrique en milieu de phrase sans écraser une marque ni un sigle", () => {
    expect(rubriqueEnPhrase("Abonnement flotte Orange")).toBe("abonnement flotte Orange");
    expect(rubriqueEnPhrase("Achat d'ordinateurs")).toBe("achat d'ordinateurs");
    expect(rubriqueEnPhrase("TVA collectée")).toBe("TVA collectée");
    expect(rubriqueEnPhrase("É")).toBe("é");
  });
});

/** Le bon BCI-2026-00002 : la carte de visite offerte, remise à 100 % sur sa ligne. */
const IMPRESSION: LigneCommandeInterne[] = [
  { rubrique: "", designation: "Chemise à rabat recto verso format A4 couleur", quantite: 20, prixUnitaire: 2_500 },
  { rubrique: "", designation: "Brochure recto verso format A4 couleur", quantite: 20, prixUnitaire: 1_000 },
  { rubrique: "", designation: "Carte de visite Responsable Projet", quantite: 1, prixUnitaire: 15_000, remise: { mode: "pourcentage", valeur: 10_000 } },
];

describe("bon de commande interne : remise", () => {
  it("retire un pourcentage arrondi au franc le plus proche, jamais plus que la base", () => {
    expect(montantRemise(85_000, { mode: "pourcentage", valeur: 1_000 })).toBe(8_500);
    expect(montantRemise(333, { mode: "pourcentage", valeur: 1_250 })).toBe(42); // 41,625
    expect(montantRemise(5, { mode: "pourcentage", valeur: 1_000 })).toBe(1); // 0,5 : la moitié au-dessus
    expect(montantRemise(1_000, { mode: "montant", valeur: 5_000 })).toBe(1_000);
    expect(montantRemise(1_000, null)).toBe(0);
  });

  it("reste exacte sur un très grand montant, sans flottant", () => {
    expect(montantRemise(999_999_999_999, { mode: "pourcentage", valeur: 3_333 })).toBe(333_300_000_000); // 333 299 999 999,67
  });

  it("porte le montant net sur la ligne", () => {
    expect(montantLigne(IMPRESSION[2])).toBe(0);
    expect(montantLigne({ quantite: 4, prixUnitaire: 10_000, remise: { mode: "montant", valeur: 5_000 } })).toBe(35_000);
  });

  it("totalise la carte offerte à 70 000 F", () => {
    expect(totalCommande(IMPRESSION)).toBe(70_000);
    expect(decompteCommande(IMPRESSION)).toEqual({ brut: 85_000, remisesLignes: 15_000, sousTotal: 70_000, remise: 0, total: 70_000 });
  });

  it("déduit la remise du bon du sous-total, et les remises retombent sur l'écart", () => {
    const d = decompteCommande(IMPRESSION, { mode: "pourcentage", valeur: 1_000 });
    expect(d).toEqual({ brut: 85_000, remisesLignes: 15_000, sousTotal: 70_000, remise: 7_000, total: 63_000 });
    expect(d.brut - d.remisesLignes - d.remise).toBe(d.total);
    expect(totalCommande(IMPRESSION, { mode: "montant", valeur: 10_000 })).toBe(60_000);
  });

  it("garde des sous-totaux de rubrique nets", () => {
    const [g] = regrouperParRubrique(IMPRESSION);
    expect(g.sousTotal).toBe(70_000);
    expect(g.lignes[2]).toMatchObject({ montant: 0, montantRemise: 15_000 });
  });

  it("lit une remise saisie en pour cent ou en francs", () => {
    expect(lireRemise({ mode: "pourcentage", saisie: "10,5" }, 1_000)).toEqual({ mode: "pourcentage", valeur: 1_050 });
    expect(lireRemise({ mode: "pourcentage", saisie: "12.5 %" }, 1_000)).toEqual({ mode: "pourcentage", valeur: 1_250 });
    expect(lireRemise({ mode: "montant", saisie: "15 000" }, 20_000)).toEqual({ mode: "montant", valeur: 15_000 });
    expect(lireRemise({ mode: "pourcentage", saisie: "" }, 1_000)).toBeNull();
    expect(lireRemise({ mode: "n'importe", saisie: " " }, 1_000)).toBeNull();
    expect(lireRemise({ mode: "montant", saisie: "0" }, 1_000)).toBeNull();
    expect(lireRemise(undefined, 1_000)).toBeNull();
  });

  it("relit une remise déjà propre, telle que la base la garde", () => {
    expect(lireRemise({ mode: "pourcentage", valeur: 1_050 }, 1_000)).toEqual({ mode: "pourcentage", valeur: 1_050 });
    expect(lireRemise({ mode: "montant", valeur: 1.5 }, 1_000)).toMatch(/francs entiers/);
  });

  it("refuse plus de 100 %, plus que le montant, une décimale de franc, trois décimales de pour cent", () => {
    expect(lireRemise({ mode: "pourcentage", saisie: "101" }, 1_000)).toMatch(/100 %/);
    expect(lireRemise({ mode: "montant", saisie: "1 001" }, 1_000)).toMatch(/dépasse/);
    expect(lireRemise({ mode: "montant", saisie: "10,5" }, 1_000)).toMatch(/francs entiers/);
    expect(lireRemise({ mode: "pourcentage", saisie: "10,555" }, 1_000)).toMatch(/deux décimales/);
    expect(lireRemise({ mode: "remise", valeur: 10 }, 1_000)).toMatch(/illisible/);
  });

  it("lit la remise d'une ligne saisie et la nomme dans l'erreur", () => {
    const r = lireLignes([
      { rubrique: "", designation: "Carte de visite", quantite: "1", prixUnitaire: "15 000", remise: { mode: "pourcentage", saisie: "100" } },
      { rubrique: "", designation: "Chemise", quantite: "20", prixUnitaire: "2 500", remise: { mode: "montant", saisie: "" } },
    ]);
    expect(r).toEqual([
      { rubrique: "", designation: "Carte de visite", quantite: 1, prixUnitaire: 15_000, remise: { mode: "pourcentage", valeur: 10_000 } },
      { rubrique: "", designation: "Chemise", quantite: 20, prixUnitaire: 2_500 },
    ]);
    expect(lireLignes([{ designation: "Stylo", quantite: "2", prixUnitaire: "500", remise: { mode: "montant", saisie: "1 500" } }])).toMatch(/^Ligne 1 : la remise dépasse/);
  });

  it("lit seule une ligne offerte, à zéro franc, que l'écran affiche", () => {
    const l = lireLigne({ designation: "Carte de visite", quantite: "1", prixUnitaire: "15000", remise: { mode: "pourcentage", saisie: "100" } }, 3);
    expect(typeof l === "object" && l !== null && montantLigne(l)).toBe(0);
    expect(lireLigne({ designation: "", quantite: "", prixUnitaire: "" }, 1)).toBeNull();
    expect(lireLigne({ designation: "X", quantite: "1", prixUnitaire: "10", remise: { mode: "montant", saisie: "11" } }, 2)).toMatch(/^Ligne 2 : la remise dépasse/);
  });

  it("refuse un bon que les remises de lignes ramènent à zéro", () => {
    expect(lireLignes([{ designation: "Offert", quantite: "1", prixUnitaire: "5000", remise: { mode: "pourcentage", saisie: "100" } }])).toMatch(/zéro franc/);
  });

  it("refuse une remise du bon qui l'annule entièrement", () => {
    expect(lireRemiseCommande({ mode: "pourcentage", saisie: "100" }, IMPRESSION)).toMatch(/zéro franc/);
    expect(lireRemiseCommande({ mode: "montant", saisie: "70 000" }, IMPRESSION)).toMatch(/zéro franc/);
    expect(lireRemiseCommande({ mode: "montant", saisie: "69 999" }, IMPRESSION)).toEqual({ mode: "montant", valeur: 69_999 });
  });

  it("se remontre au formulaire et s'imprime en écriture française", () => {
    expect(pourcentEnSaisie(1_050)).toBe("10,5");
    expect(pourcentEnSaisie(1_000)).toBe("10");
    expect(pourcentEnSaisie(1_205)).toBe("12,05");
    expect(remiseEnSaisie({ mode: "montant", valeur: 15_000 })).toEqual({ mode: "montant", saisie: "15000" });
    expect(remiseEnSaisie(null)).toEqual({ mode: "pourcentage", saisie: "" });
    expect(libelleRemise({ mode: "pourcentage", valeur: 1_250 })).toBe("12,5 %");
    expect(libelleRemise({ mode: "montant", valeur: 15_000 }).replace(/\s/g, " ")).toBe("15 000 F");
  });
});

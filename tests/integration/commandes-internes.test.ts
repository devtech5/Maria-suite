import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { employees, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { creerSalariePour } from "@/modules/personnes/creation";
import { titulairesDesPostes } from "@/modules/personnes/referentiel-postes";
import {
  annulerCommandeInterneDans,
  deciderCommandeInterneDans,
  demanderCommandeInterneDans,
  modifierCommandeInterneDans,
  supprimerCommandeInterneDans,
} from "@/modules/tresorerie/creation-commandes-internes";
import { commandeInterne, listerCommandesInternes } from "@/modules/tresorerie/requetes-commandes-internes";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let demandeur: string;
let pdg: string;

const annee = new Date().toISOString().slice(0, 4);

const EQUIPEMENT = {
  objet: "Équipement — ordinateurs, téléphones et flotte Orange",
  service: "Direction",
  beneficiaire: "Kouassi Aya",
  lignes: [
    { rubrique: "Achat d'ordinateurs", designation: "Ordinateur — poste Technicien", quantite: 1, prixUnitaire: 300_000 },
    { rubrique: "Achat d'ordinateurs", designation: "Ordinateur — poste Assistant", quantite: 1, prixUnitaire: 300_000 },
    { rubrique: "Achat d'ordinateurs", designation: "Ordinateur — poste Commercial", quantite: 1, prixUnitaire: 300_000 },
    { rubrique: "Achat d'ordinateurs", designation: "Ordinateur — poste Informaticien", quantite: 1, prixUnitaire: 300_000 },
    { rubrique: "Achat de téléphones", designation: "Téléphone — poste Commercial", quantite: 1, prixUnitaire: 50_000 },
    { rubrique: "Achat de téléphones", designation: "Téléphone — poste Assistant", quantite: 1, prixUnitaire: 50_000 },
    { rubrique: "Abonnement flotte Orange", designation: "Numéros Orange — 2 mois d'avance", quantite: 11, prixUnitaire: 10_000 },
  ],
};

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: pdg } = await semerEntreprise(db));
  demandeur = newId();
  await db.insert(users).values({ id: demandeur, email: `assistant-${demandeur.slice(0, 8)}@maria-groupe.com`, fullName: "Assistante de direction" });
});
afterAll(async () => fermer());

describe("bon de commande interne", () => {
  it("se numérote BCI-AAAA-NNNNN, sans trou, et fige le total des lignes", async () => {
    const a = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, EQUIPEMENT, demandeur));
    const b = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, { objet: "Fournitures", beneficiaire: "Kouassi Aya", lignes: [{ rubrique: "", designation: "Rame A4", quantite: 10, prixUnitaire: 3_000 }] }, demandeur));
    expect(a.numero).toBe(`BCI-${annee}-00001`);
    expect(b.numero).toBe(`BCI-${annee}-00002`);
    expect(a.total).toBe(1_410_000);

    const lu = await commandeInterne(org, pdg, true, a.id);
    expect(lu).toMatchObject({ objet: EQUIPEMENT.objet, total: 1_410_000, statut: "demande", demandeur: "Assistante de direction", beneficiaire: "Kouassi Aya" });
    expect(lu?.lignes).toHaveLength(7);
  });

  it("exige le nom et le prénom du bénéficiaire, ou sa fiche", async () => {
    const lignes = [{ rubrique: "", designation: "Rame A4", quantite: 1, prixUnitaire: 3_000 }];
    await expect(db.transaction((tx) => demanderCommandeInterneDans(tx, org, { objet: "Sans nom", lignes }, demandeur))).rejects.toThrow(/nom et le prénom/);
    await expect(db.transaction((tx) => demanderCommandeInterneDans(tx, org, { objet: "Prénom seul", beneficiaire: "Aya", lignes }, demandeur))).rejects.toThrow(/nom et le prénom/);
    const { id: konan } = await creerSalariePour(org, { nom: "Konan Michel", poste: "Technicien", debut: "2026-01-05", salaireBase: 150_000 }, pdg);
    const { id } = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, { objet: "Par fiche", fiche: { employeId: konan }, lignes }, demandeur));
    expect((await commandeInterne(org, pdg, true, id))?.beneficiaire).toBe("Konan Michel");
  });

  it("refuse des lignes qui n'ont pas été relues", async () => {
    await expect(
      db.transaction((tx) => demanderCommandeInterneDans(tx, org, { objet: "Faux", beneficiaire: "Kouassi Aya", lignes: [{ rubrique: "", designation: "X", quantite: 1.5, prixUnitaire: 100 }] }, demandeur)),
    ).rejects.toThrow(/quantité/);
  });

  it("ne s'approuve pas par son demandeur, mais par un autre", async () => {
    const { id } = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, EQUIPEMENT, demandeur));
    await expect(db.transaction((tx) => deciderCommandeInterneDans(tx, org, id, { approuve: true }, { userId: demandeur, estProprietaire: false }))).rejects.toThrow(/propre demande/);
    await db.transaction((tx) => deciderCommandeInterneDans(tx, org, id, { approuve: true }, { userId: pdg, estProprietaire: true }));
    expect((await commandeInterne(org, pdg, true, id))?.statut).toBe("approuve");
    await expect(db.transaction((tx) => deciderCommandeInterneDans(tx, org, id, { approuve: false, motif: "Trop tard" }, { userId: pdg, estProprietaire: true }))).rejects.toThrow(/déjà reçu/);
  });

  it("garde le motif d'un refus, puis ne s'annule plus", async () => {
    const { id } = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, EQUIPEMENT, demandeur));
    await db.transaction((tx) => deciderCommandeInterneDans(tx, org, id, { approuve: false, motif: "Budget de décembre" }, { userId: pdg, estProprietaire: true }));
    expect(await commandeInterne(org, pdg, true, id)).toMatchObject({ statut: "rejete", motifRejet: "Budget de décembre" });
    await expect(db.transaction((tx) => annulerCommandeInterneDans(tx, org, id, { userId: demandeur, approuve: false }))).rejects.toThrow(/ne s'annule plus/);
  });

  it("s'annule par son demandeur, pas par un tiers sans droit", async () => {
    const { id } = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, EQUIPEMENT, demandeur));
    await expect(db.transaction((tx) => annulerCommandeInterneDans(tx, org, id, { userId: newId(), approuve: false }))).rejects.toThrow(/Seul le demandeur/);
    await db.transaction((tx) => annulerCommandeInterneDans(tx, org, id, { userId: demandeur, approuve: false }));
    expect((await commandeInterne(org, pdg, true, id))?.statut).toBe("annule");
  });

  it("se modifie sous le même numéro, total refait sur les nouvelles lignes", async () => {
    const { id, numero } = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, EQUIPEMENT, demandeur));
    const r = await db.transaction((tx) =>
      modifierCommandeInterneDans(
        tx,
        org,
        id,
        { objet: "Équipement réduit", beneficiaire: "Kouassi Aya Marie", lignes: [{ rubrique: "Achat de téléphones", designation: "Téléphone", quantite: 3, prixUnitaire: 50_000 }] },
        { userId: demandeur, approuve: false },
      ),
    );
    expect(r).toMatchObject({ numero, total: 150_000, beneficiaire: "Kouassi Aya Marie", approbationRetiree: false });
    const lu = await commandeInterne(org, pdg, true, id);
    expect(lu).toMatchObject({ numero, objet: "Équipement réduit", total: 150_000, statut: "demande", service: null, notes: null });
    expect(lu?.lignes).toHaveLength(1);
  });

  it("renvoie à l'approbation un bon approuvé qu'on modifie", async () => {
    const { id } = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, EQUIPEMENT, demandeur));
    await db.transaction((tx) => deciderCommandeInterneDans(tx, org, id, { approuve: true }, { userId: pdg, estProprietaire: true }));
    const r = await db.transaction((tx) => modifierCommandeInterneDans(tx, org, id, EQUIPEMENT, { userId: demandeur, approuve: false }));
    expect(r.approbationRetiree).toBe(true);
    expect(await commandeInterne(org, pdg, true, id)).toMatchObject({ statut: "demande", approbateur: null, approuveLe: null });
  });

  it("ne se modifie ni par un tiers sans droit, ni refusé, ni annulé", async () => {
    const { id } = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, EQUIPEMENT, demandeur));
    await expect(db.transaction((tx) => modifierCommandeInterneDans(tx, org, id, EQUIPEMENT, { userId: newId(), approuve: false }))).rejects.toThrow(/Seul le demandeur/);
    await db.transaction((tx) => modifierCommandeInterneDans(tx, org, id, { ...EQUIPEMENT, objet: "Par la direction" }, { userId: pdg, approuve: true }));
    await db.transaction((tx) => annulerCommandeInterneDans(tx, org, id, { userId: demandeur, approuve: false }));
    await expect(db.transaction((tx) => modifierCommandeInterneDans(tx, org, id, EQUIPEMENT, { userId: demandeur, approuve: false }))).rejects.toThrow(/ne se modifie plus/);

    const { id: refuse } = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, EQUIPEMENT, demandeur));
    await db.transaction((tx) => deciderCommandeInterneDans(tx, org, refuse, { approuve: false, motif: "Hors budget" }, { userId: pdg, estProprietaire: true }));
    await expect(db.transaction((tx) => modifierCommandeInterneDans(tx, org, refuse, EQUIPEMENT, { userId: demandeur, approuve: false }))).rejects.toThrow(/ne se modifie plus/);
  });

  it("se supprime logiquement : hors liste et impression, numéro jamais réattribué", async () => {
    const { id, numero } = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, EQUIPEMENT, demandeur));
    await expect(db.transaction((tx) => supprimerCommandeInterneDans(tx, org, id, { userId: newId(), approuve: false }))).rejects.toThrow(/Seul le demandeur/);
    expect(await db.transaction((tx) => supprimerCommandeInterneDans(tx, org, id, { userId: demandeur, approuve: false }))).toEqual({ numero });
    expect(await commandeInterne(org, pdg, true, id)).toBeNull();
    expect((await listerCommandesInternes(org, pdg, true)).some((c) => c.id === id)).toBe(false);
    await expect(db.transaction((tx) => modifierCommandeInterneDans(tx, org, id, EQUIPEMENT, { userId: demandeur, approuve: false }))).rejects.toThrow(/introuvable/);
    await expect(db.transaction((tx) => supprimerCommandeInterneDans(tx, org, id, { userId: demandeur, approuve: false }))).rejects.toThrow(/introuvable/);

    const suivant = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, EQUIPEMENT, demandeur));
    expect(suivant.numero > numero).toBe(true);
  });

  it("refuse de supprimer un bon approuvé, accepte une fois annulé", async () => {
    const { id } = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, EQUIPEMENT, demandeur));
    await db.transaction((tx) => deciderCommandeInterneDans(tx, org, id, { approuve: true }, { userId: pdg, estProprietaire: true }));
    await expect(db.transaction((tx) => supprimerCommandeInterneDans(tx, org, id, { userId: pdg, approuve: true }))).rejects.toThrow(/annulez-le/);
    await db.transaction((tx) => annulerCommandeInterneDans(tx, org, id, { userId: pdg, approuve: true }));
    await db.transaction((tx) => supprimerCommandeInterneDans(tx, org, id, { userId: pdg, approuve: true }));
    expect(await commandeInterne(org, pdg, true, id)).toBeNull();
  });

  it("ne montre à qui ne voit pas tout que ses propres bons", async () => {
    await db.transaction((tx) => demanderCommandeInterneDans(tx, org, { objet: "Mon besoin", beneficiaire: "Kouassi Aya", lignes: [{ rubrique: "", designation: "Agrafeuse", quantite: 1, prixUnitaire: 5_000 }] }, pdg));
    const siens = await listerCommandesInternes(org, demandeur, false);
    expect(siens.length).toBeGreaterThan(0);
    expect(siens.every((c) => c.demandeParUserId === demandeur)).toBe(true);
    const tous = await listerCommandesInternes(org, pdg, true);
    expect(tous.some((c) => c.demandeParUserId === pdg)).toBe(true);
  });
});

describe("qui administre les bons de commande internes", () => {
  it("modifie, annule et supprime le bon d'un autre sans pouvoir l'approuver", async () => {
    const administrateur = { userId: newId(), approuve: false, administre: true };
    const { id } = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, EQUIPEMENT, demandeur));
    await db.transaction((tx) => modifierCommandeInterneDans(tx, org, id, EQUIPEMENT, administrateur));
    await db.transaction((tx) => annulerCommandeInterneDans(tx, org, id, administrateur));
    await db.transaction((tx) => supprimerCommandeInterneDans(tx, org, id, administrateur));
    await expect(db.transaction((tx) => demanderCommandeInterneDans(tx, org, EQUIPEMENT, demandeur)).then(({ id: autre }) => db.transaction((tx) => annulerCommandeInterneDans(tx, org, autre, { userId: newId(), approuve: false })))).rejects.toThrow(/Seul le demandeur/);
  });
});

describe("remise sur un bon de commande interne", () => {
  const IMPRESSION = {
    objet: "Impression chemise à rabat et brochure",
    beneficiaire: "Kadio Pierre Michael",
    lignes: [
      { rubrique: "", designation: "Chemise à rabat A4 couleur", quantite: 20, prixUnitaire: 2_500 },
      { rubrique: "", designation: "Brochure A4 couleur", quantite: 20, prixUnitaire: 1_000 },
      { rubrique: "", designation: "Carte de visite", quantite: 1, prixUnitaire: 15_000, remise: { mode: "pourcentage" as const, valeur: 10_000 } },
    ],
  };

  it("fige le total net, garde la remise de ligne et celle du bon", async () => {
    const { id, total } = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, { ...IMPRESSION, remise: { mode: "montant", valeur: 5_000 } }, demandeur));
    expect(total).toBe(65_000);
    const lu = await commandeInterne(org, pdg, true, id);
    expect(lu).toMatchObject({ total: 65_000, remise: { mode: "montant", valeur: 5_000 } });
    expect(lu?.lignes[2].remise).toEqual({ mode: "pourcentage", valeur: 10_000 });
  });

  it("se modifie en changeant de remise, ou en la retirant", async () => {
    const { id } = await db.transaction((tx) => demanderCommandeInterneDans(tx, org, IMPRESSION, demandeur));
    expect((await commandeInterne(org, pdg, true, id))?.remise).toBeNull();
    const r = await db.transaction((tx) => modifierCommandeInterneDans(tx, org, id, { ...IMPRESSION, remise: { mode: "pourcentage", valeur: 1_000 } }, { userId: demandeur, approuve: false }));
    expect(r.total).toBe(63_000);
    await db.transaction((tx) => modifierCommandeInterneDans(tx, org, id, IMPRESSION, { userId: demandeur, approuve: false }));
    expect(await commandeInterne(org, pdg, true, id)).toMatchObject({ total: 70_000, remise: null });
  });

  it("refuse une remise qui n'a pas été relue ou qui annule le bon", async () => {
    await expect(db.transaction((tx) => demanderCommandeInterneDans(tx, org, { ...IMPRESSION, remise: { mode: "pourcentage", valeur: 10_000 } }, demandeur))).rejects.toThrow(/zéro franc/);
    await expect(db.transaction((tx) => demanderCommandeInterneDans(tx, org, { ...IMPRESSION, remise: { mode: "pourcentage", valeur: 20_000 } }, demandeur))).rejects.toThrow(/100 %/);
  });
});

describe("visas du bon : titulaires des postes", () => {
  it("nomme la comptable et la PDG en poste, rien pour un poste vacant ou un départ", async () => {
    const { organizationId: autre, userId: proprietaire } = await semerEntreprise(db);
    const { id: partie } = await creerSalariePour(autre, { nom: "Bamba Mariam", poste: "Comptable", debut: "2019-06-01", salaireBase: 300_000 }, proprietaire);
    await db.update(employees).set({ actif: false }).where(eq(employees.id, partie));
    await creerSalariePour(autre, { nom: "Koné Awa", poste: "Comptable", debut: "2025-03-01", salaireBase: 300_000 }, proprietaire);
    await creerSalariePour(autre, { nom: "Yao Adjoua", poste: "PDG", debut: "2020-01-01", salaireBase: 900_000 }, proprietaire);
    const titulaires = await titulairesDesPostes(autre, ["Comptable", "PDG", "Juriste"]);
    expect(titulaires.get("comptable")).toBe("Koné Awa");
    expect(titulaires.get("pdg")).toBe("Yao Adjoua");
    expect(titulaires.has("juriste")).toBe(false);
  });
});

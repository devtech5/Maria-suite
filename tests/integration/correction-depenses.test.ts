import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { annulerDepensePayeeDans, modifierDepenseDans, supprimerDepenseDans, type ActeurDepense } from "@/modules/projets/correction-depenses";
import { approuverDepenseDans, demanderDepenseDans, payerDepenseDans } from "@/modules/projets/creation";
import { depenses } from "@/modules/projets/schema";
import { creerCompteDans, soldeDuCompte } from "@/modules/tresorerie/creation";
import { enregistrerMouvementDans } from "@/modules/tresorerie/creation-mouvements";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let caisse: string;

const aujourdhui = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ id: caisse } = await db.transaction((tx) => creerCompteDans(tx, org, { nom: "Caisse chantier", nature: "caisse", compte: "571", seuilAlerte: 0 }, user)));
  await db.transaction((tx) => enregistrerMouvementDans(tx, org, { compteId: caisse, nature: "apport", montant: 1_000_000, date: aujourdhui }, user));
});
afterAll(async () => fermer());

const administrateur = (): ActeurDepense => ({ userId: user, approuve: true, administre: true, estProprietaire: true });
const demandeur = (): ActeurDepense => ({ userId: user, approuve: false, administre: false, estProprietaire: false });
const solde = () => soldeDuCompte(db, org, "571");
const ligne = async (id: string) => (await db.select().from(depenses).where(eq(depenses.id, id)))[0];
const correction = { projetId: null, objet: "Ciment CPJ 45 — 40 sacs", categorie: "materiaux", fournisseurId: null, fournisseurLibelle: null, montant: 200_000, tauxTva: 0 };

async function payee(montant: number) {
  const { id } = await db.transaction((tx) => demanderDepenseDans(tx, org, { objet: "Ciment CPJ 45", categorie: "materiaux", montant }, user));
  await db.transaction((tx) => approuverDepenseDans(tx, org, id, { userId: user, estProprietaire: true }));
  await db.transaction((tx) => payerDepenseDans(tx, org, id, { moyen: "especes", compteTresorerieId: caisse }, user));
  return id;
}

describe("dépenses de projet : modifier, annuler, supprimer", () => {
  it("le demandeur corrige sa demande en attente, plus une fois approuvée", async () => {
    const { id } = await db.transaction((tx) => demanderDepenseDans(tx, org, { objet: "Gravier", categorie: "materiaux", montant: 50_000 }, user));
    const r = await db.transaction((tx) => modifierDepenseDans(tx, org, id, { ...correction, objet: "Gravier 5/15", montant: 55_000 }, demandeur()));
    expect(r.correction).toBeNull();
    expect(await ligne(id)).toMatchObject({ objet: "Gravier 5/15", montant: 55_000, statut: "demandee", version: 2 });

    await db.transaction((tx) => approuverDepenseDans(tx, org, id, { userId: user, estProprietaire: true }));
    await expect(db.transaction((tx) => modifierDepenseDans(tx, org, id, { ...correction, montant: 60_000 }, demandeur()))).rejects.toThrow(/demandeur/);

    // Qui administre sans pouvoir approuver la renvoie à l'approbation.
    const sansApprouver = { ...administrateur(), approuve: false };
    const r2 = await db.transaction((tx) => modifierDepenseDans(tx, org, id, { ...correction, montant: 60_000 }, sansApprouver));
    expect(r2.approbationRetiree).toBe(true);
    expect(await ligne(id)).toMatchObject({ statut: "demandee", approuveeLe: null, montant: 60_000 });
  });

  it("payée : le montant changé contrepasse l'écriture et en passe une nouvelle ; l'objet seul ne touche à rien", async () => {
    const avant = await solde();
    const id = await payee(200_000);
    expect(await solde()).toBe(avant - 200_000);

    const seul = await db.transaction((tx) => modifierDepenseDans(tx, org, id, { ...correction, objet: "Ciment CPJ 45 — livraison du lundi" }, administrateur()));
    expect(seul.correction).toBeNull();

    const r = await db.transaction((tx) => modifierDepenseDans(tx, org, id, { ...correction, montant: 180_000 }, administrateur()));
    expect(r.correction).not.toBeNull();
    expect(await solde()).toBe(avant - 180_000);
    expect(await ligne(id)).toMatchObject({ statut: "payee", montant: 180_000, ecriture: r.correction!.nouvelle });

    await expect(db.transaction((tx) => modifierDepenseDans(tx, org, id, { ...correction, montant: 1 }, demandeur()))).rejects.toThrow(/demandeur/);
  });

  it("annuler une dépense payée rend l'argent au compte ; elle reste visible, barrée", async () => {
    const avant = await solde();
    const id = await payee(75_000);
    await expect(db.transaction((tx) => annulerDepensePayeeDans(tx, org, id, "Erreur", demandeur()))).rejects.toThrow(/administre/);
    await expect(db.transaction((tx) => annulerDepensePayeeDans(tx, org, id, " ", administrateur()))).rejects.toThrow(/motif/);
    const a = await db.transaction((tx) => annulerDepensePayeeDans(tx, org, id, "Payée deux fois", administrateur()));
    expect(await solde()).toBe(avant);
    expect(await ligne(id)).toMatchObject({ statut: "annulee", motif: "Payée deux fois", annulationEcriture: a.contrepassee, deletedAt: null });
    await expect(db.transaction((tx) => modifierDepenseDans(tx, org, id, correction, administrateur()))).rejects.toThrow(/close/);
  });

  it("supprimer une dépense payée la contrepasse d'abord ; le demandeur ne retire qu'une demande en attente ou close", async () => {
    const avant = await solde();
    const id = await payee(40_000);
    await expect(db.transaction((tx) => supprimerDepenseDans(tx, org, id, demandeur()))).rejects.toThrow(/demandeur/);
    const s = await db.transaction((tx) => supprimerDepenseDans(tx, org, id, administrateur()));
    expect(s.contrepassee).not.toBeNull();
    expect(await solde()).toBe(avant);
    expect((await ligne(id)).deletedAt).not.toBeNull();

    const { id: attente } = await db.transaction((tx) => demanderDepenseDans(tx, org, { objet: "Clous", categorie: "materiaux", montant: 5_000 }, user));
    const s2 = await db.transaction((tx) => supprimerDepenseDans(tx, org, attente, demandeur()));
    expect(s2.contrepassee).toBeNull();
  });
});

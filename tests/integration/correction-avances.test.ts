import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { creerSalariePour } from "@/modules/personnes/creation";
import { annulerAvanceDans, modifierAvanceDans, supprimerAvanceDans } from "@/modules/tresorerie/correction-avances";
import { creerCompteDans, regulariserAvanceDans, remettreAvanceDans, soldeDuCompte } from "@/modules/tresorerie/creation";
import { enregistrerMouvementDans } from "@/modules/tresorerie/creation-mouvements";
import { listerAvances } from "@/modules/tresorerie/requetes";
import { avancesTresorerie } from "@/modules/tresorerie/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let caisse: string;
let mobile: string;
let awa: string;

const aujourdhui = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ id: caisse } = await db.transaction((tx) => creerCompteDans(tx, org, { nom: "Caisse siège", nature: "caisse", compte: "571", seuilAlerte: 0 }, user)));
  ({ id: mobile } = await db.transaction((tx) => creerCompteDans(tx, org, { nom: "Orange Money", nature: "mobile_money", compte: "5711", seuilAlerte: 0 }, user)));
  await db.transaction((tx) => enregistrerMouvementDans(tx, org, { compteId: caisse, nature: "apport", montant: 500_000, date: aujourdhui }, user));
  await db.transaction((tx) => enregistrerMouvementDans(tx, org, { compteId: mobile, nature: "apport", montant: 200_000, date: aujourdhui }, user));
  ({ id: awa } = await creerSalariePour(org, { nom: "Awa Koné", poste: "Comptable", debut: "2025-01-06", salaireBase: 300_000 }, user));
});
afterAll(async () => fermer());

const solde = (compte: string) => soldeDuCompte(db, org, compte);
const ligne = async (id: string) => (await db.select().from(avancesTresorerie).where(eq(avancesTresorerie.id, id)))[0];
const remettre = (montant: number) => db.transaction((tx) => remettreAvanceDans(tx, org, { caisseId: caisse, fiche: { employeId: awa }, montant, motif: "Mission Bouaké" }, user));
const idDe = async (numero: string) => (await db.select().from(avancesTresorerie).where(eq(avancesTresorerie.numero, numero)))[0].id;

describe("avances au personnel : modifier, annuler, supprimer", () => {
  it("modifie motif et échéance sans écriture ; montant et caisse par contre-passation, jamais sous le régularisé", async () => {
    const avant = await solde("571");
    const id = await idDe((await remettre(80_000)).numero);
    expect(await solde("571")).toBe(avant - 80_000);

    const m = await db.transaction((tx) => modifierAvanceDans(tx, org, id, { caisseId: caisse, montant: 80_000, motif: "Mission Bouaké et Korhogo", echeance: "2027-01-15" }, user));
    expect(m.correction).toBeNull();
    expect(await ligne(id)).toMatchObject({ motif: "Mission Bouaké et Korhogo", echeance: "2027-01-15", version: 2 });

    // 30 000 justifiés : l'avance ne descend plus sous 30 000.
    await db.transaction((tx) => regulariserAvanceDans(tx, org, id, { type: "justification", montant: 30_000, nature: "carburant" }, user));
    await expect(db.transaction((tx) => modifierAvanceDans(tx, org, id, { caisseId: caisse, montant: 20_000, motif: "Mission", echeance: null }, user))).rejects.toThrow(/déjà justifiés/);

    // Passée sur le mobile money, à 50 000 : la caisse retrouve ses 80 000, le mobile money en donne 50 000.
    const m2 = await db.transaction((tx) => modifierAvanceDans(tx, org, id, { caisseId: mobile, montant: 50_000, motif: "Mission", echeance: null }, user));
    expect(m2.correction).not.toBeNull();
    expect(m2.reste).toBe(20_000);
    expect(await solde("571")).toBe(avant);
    expect(await solde("5711")).toBe(200_000 - 50_000);
    expect(await ligne(id)).toMatchObject({ caisseId: mobile, montant: 50_000, statut: "ouverte", ecriture: m2.correction!.nouvelle });

    // Ramenée au régularisé : elle se solde d'elle-même.
    const m3 = await db.transaction((tx) => modifierAvanceDans(tx, org, id, { caisseId: mobile, montant: 30_000, motif: "Mission", echeance: null }, user));
    expect(m3.reste).toBe(0);
    expect((await ligne(id)).statut).toBe("soldee");
  });

  it("annule en contrepassant la remise et ses régularisations ; l'annulée ne compte plus et ne se régularise plus", async () => {
    const avant = await solde("571");
    const id = await idDe((await remettre(60_000)).numero);
    await db.transaction((tx) => regulariserAvanceDans(tx, org, id, { type: "remboursement", montant: 10_000, caisseId: caisse }, user));
    expect(await solde("571")).toBe(avant - 50_000);

    await expect(db.transaction((tx) => annulerAvanceDans(tx, org, id, " ", user))).rejects.toThrow(/motif/);
    const a = await db.transaction((tx) => annulerAvanceDans(tx, org, id, "Remise en double", user));
    expect(await solde("571")).toBe(avant);
    expect(await ligne(id)).toMatchObject({ motifAnnulation: "Remise en double", annulationEcriture: a.contrepassee });
    await expect(db.transaction((tx) => regulariserAvanceDans(tx, org, id, { type: "remboursement", montant: 1_000, caisseId: caisse }, user))).rejects.toThrow(/annulée/);
    await expect(db.transaction((tx) => modifierAvanceDans(tx, org, id, { caisseId: caisse, montant: 60_000, motif: "Mission", echeance: null }, user))).rejects.toThrow(/annulée/);
    await expect(db.transaction((tx) => annulerAvanceDans(tx, org, id, "Encore", user))).rejects.toThrow(/déjà annulée/);
    expect((await listerAvances(org)).find((l) => l.id === id)?.annuleLe).not.toBeNull();

    // Supprimer une annulée : plus d'écriture, elle sort de la liste.
    const s = await db.transaction((tx) => supprimerAvanceDans(tx, org, id, user));
    expect(s.contrepassee).toBeNull();
    expect((await listerAvances(org)).some((l) => l.id === id)).toBe(false);
  });

  it("supprime une avance en cours en rendant l'argent à la caisse", async () => {
    const avant = await solde("571");
    const id = await idDe((await remettre(25_000)).numero);
    const s = await db.transaction((tx) => supprimerAvanceDans(tx, org, id, user));
    expect(s.contrepassee).not.toBeNull();
    expect(await solde("571")).toBe(avant);
    expect((await ligne(id)).deletedAt).not.toBeNull();
  });
});

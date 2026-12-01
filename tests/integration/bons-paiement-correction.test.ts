import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { annulerBonPaiementDans, listerBonsPaiement, modifierBonPaiementDans, supprimerBonPaiementDans } from "@/modules/personnes/correction-bons-paiement";
import { creerIntervenantPour, enregistrerBonPaiementDans, enregistrerPointageDans } from "@/modules/personnes/creation";
import { listerIntervenants } from "@/modules/personnes/requetes";
import { bonsPaiement } from "@/modules/personnes/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
});
afterAll(async () => fermer());

/** Solde d'un compte au grand livre : débits moins crédits. */
async function solde(compte: string): Promise<number> {
  const [l] = await db.execute<{ solde: string }>(sql`
    select coalesce(sum(l.debit - l.credit), 0) as solde
    from lignes_ecriture l join ecritures e on e.id = l.ecriture_id
    where e.organization_id = ${org} and l.compte = ${compte}
  `);
  return Number(l.solde);
}

const du = async (id: string) => (await listerIntervenants(org, true)).find((i) => i.id === id)!.du;
const bon = async (id: string) => (await db.select().from(bonsPaiement).where(eq(bonsPaiement.id, id)))[0];

describe("bons de paiement d'intervenant : modifier, annuler, supprimer", () => {
  it("contrepasse l'écriture quand l'argent change, jamais pour une note ; l'annulé ne compte plus", async () => {
    const { id: macon } = await creerIntervenantPour(org, { nom: "Kouamé Maçon", qualification: "Maçon", taux: 8_000 }, user);
    await db.transaction((tx) => enregistrerPointageDans(tx, org, { workerId: macon, quantite: 10_000 }, user));
    expect(await du(macon)).toBe(80_000);

    const b = await db.transaction((tx) => enregistrerBonPaiementDans(tx, org, { workerId: macon, montant: 50_000, moyen: "especes" }, user));
    expect(await du(macon)).toBe(30_000);
    expect(await solde("571")).toBe(-50_000);
    expect(await solde("637")).toBe(50_000);

    // Référence et notes seules : aucune écriture.
    const n = await db.transaction((tx) => modifierBonPaiementDans(tx, org, b.id, { montant: 50_000, moyen: "especes", reference: "REF-1", notes: "Acompte semaine 41" }, user));
    expect(n.correction).toBeNull();
    expect(await bon(b.id)).toMatchObject({ reference: "REF-1", notes: "Acompte semaine 41", ecritureNumero: b.ecriture, version: 2 });

    // Montant et moyen changés : contre-passation en caisse, nouvelle écriture en mobile money.
    const m = await db.transaction((tx) => modifierBonPaiementDans(tx, org, b.id, { montant: 45_000, moyen: "mobile_money", reference: "MM-778", notes: null }, user));
    expect(m.correction).not.toBeNull();
    expect(await bon(b.id)).toMatchObject({ montant: 45_000, moyen: "mobile_money", ecritureNumero: m.correction!.nouvelle });
    expect(await solde("571")).toBe(0);
    expect(await solde("5711")).toBe(-45_000);
    expect(await solde("637")).toBe(45_000);
    expect(await du(macon)).toBe(35_000);
    await expect(db.transaction((tx) => modifierBonPaiementDans(tx, org, b.id, { montant: 0, moyen: "especes", reference: null, notes: null }, user))).rejects.toThrow(/sans montant/);

    // Annuler : motif exigé ; l'écriture en vigueur est contrepassée, le bon ne compte plus.
    await expect(db.transaction((tx) => annulerBonPaiementDans(tx, org, b.id, " ", user))).rejects.toThrow(/motif/);
    const a = await db.transaction((tx) => annulerBonPaiementDans(tx, org, b.id, "Émis deux fois", user));
    expect(await bon(b.id)).toMatchObject({ motifAnnulation: "Émis deux fois", annulationEcriture: a.contrepassee, numero: b.numero });
    expect(await solde("5711")).toBe(0);
    expect(await solde("637")).toBe(0);
    expect(await du(macon)).toBe(80_000);
    await expect(db.transaction((tx) => annulerBonPaiementDans(tx, org, b.id, "Encore", user))).rejects.toThrow(/déjà annulé/);
    await expect(db.transaction((tx) => modifierBonPaiementDans(tx, org, b.id, { montant: 10_000, moyen: "especes", reference: null, notes: null }, user))).rejects.toThrow(/annulé/);
    expect((await listerBonsPaiement(org)).find((l) => l.id === b.id)?.annuleLe).not.toBeNull();

    // Supprimer un bon annulé : plus d'écriture, il sort de la liste.
    const s = await db.transaction((tx) => supprimerBonPaiementDans(tx, org, b.id, user));
    expect(s.contrepassee).toBeNull();
    expect((await listerBonsPaiement(org)).some((l) => l.id === b.id)).toBe(false);

    // Supprimer un bon en vigueur : son écriture est contrepassée d'abord ; le numéro n'est pas réattribué.
    const c = await db.transaction((tx) => enregistrerBonPaiementDans(tx, org, { workerId: macon, montant: 20_000, moyen: "especes" }, user));
    expect(c.numero).not.toBe(b.numero);
    const s2 = await db.transaction((tx) => supprimerBonPaiementDans(tx, org, c.id, user));
    expect(s2.contrepassee).not.toBeNull();
    expect(await solde("571")).toBe(0);
    expect(await du(macon)).toBe(80_000);
    const d = await db.transaction((tx) => enregistrerBonPaiementDans(tx, org, { workerId: macon, montant: 5_000, moyen: "especes" }, user));
    expect([b.numero, c.numero]).not.toContain(d.numero);
  });
});

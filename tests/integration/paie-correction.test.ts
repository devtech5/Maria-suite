import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { newId } from "@/lib/ids";
import { BAREME_PAR_DEFAUT } from "@/modules/paie/calcul";
import {
  annulerBulletinDans,
  contexteAbsences,
  enregistrerBaremeDans,
  payerSalairesDans,
  preparerPeriodeDans,
  reediterBulletinDans,
  retirerBulletinDans,
  validerPeriodeDans,
  verserDans,
} from "@/modules/paie/creation";
import { etatPaie, listerPeriodes } from "@/modules/paie/requetes";
import { bulletinsPaie, periodesPaie } from "@/modules/paie/schema";
import { creerSalariePour } from "@/modules/personnes/creation";
import { comptesTresorerie } from "@/modules/tresorerie/schema";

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

const MOIS = "2026-09";
const AUJOURDHUI = "2026-10-08";

/** Solde d'un compte au grand livre : débits moins crédits. */
async function solde(compte: string): Promise<number> {
  const [l] = await db.execute<{ solde: string }>(sql`
    select coalesce(sum(l.debit - l.credit), 0) as solde
    from lignes_ecriture l join ecritures e on e.id = l.ecriture_id
    where e.organization_id = ${org} and l.compte = ${compte}
  `);
  return Number(l.solde);
}

const bulletin = async (id: string) => (await db.select().from(bulletinsPaie).where(eq(bulletinsPaie.id, id)))[0];
const periode = async (id: string) => (await db.select().from(periodesPaie).where(eq(periodesPaie.id, id)))[0];

describe("bulletins de paie : retirer, annuler, rééditer", () => {
  it("retire en préparation, puis annule et réédite un bulletin validé par contre-passation", async () => {
    const awa = await creerSalariePour(org, { nom: "Awa Comptable", poste: "Comptable", debut: "2025-01-06", salaireBase: 300_000 }, user);
    const koffi = await creerSalariePour(org, { nom: "Koffi Magasinier", poste: "Magasinier", debut: "2025-01-06", salaireBase: 150_000 }, user);
    const yao = await creerSalariePour(org, { nom: "Yao Parti", poste: "Chauffeur", debut: "2025-01-06", salaireBase: 120_000 }, user);
    await db.transaction((tx) => enregistrerBaremeDans(tx, org, BAREME_PAR_DEFAUT, true, user));

    const preparer = async () => {
      const absences = await contexteAbsences(org, MOIS);
      return db.transaction((tx) => preparerPeriodeDans(tx, org, MOIS, BAREME_PAR_DEFAUT, absences, user));
    };
    const { id: periodeId, bulletins } = await preparer();
    expect(bulletins).toBe(3);

    // Retiré en préparation : suppression logique, qui tient à la préparation suivante.
    const [deYao] = await db.select().from(bulletinsPaie).where(and(eq(bulletinsPaie.periodeId, periodeId), eq(bulletinsPaie.employeId, yao.id)));
    await db.transaction((tx) => retirerBulletinDans(tx, org, deYao.id, user));
    expect((await bulletin(deYao.id)).deletedAt).not.toBeNull();
    expect((await preparer()).bulletins).toBe(2);

    // Un bulletin en préparation ne s'annule pas : il se modifie ou se retire.
    const [deAwa] = await db.select().from(bulletinsPaie).where(and(eq(bulletinsPaie.periodeId, periodeId), eq(bulletinsPaie.employeId, awa.id)));
    await expect(db.transaction((tx) => annulerBulletinDans(tx, org, deAwa.id, "Erreur", user, AUJOURDHUI))).rejects.toThrow(/pas validé/);

    await db.transaction((tx) => validerPeriodeDans(tx, org, periodeId, BAREME_PAR_DEFAUT, user));
    const a = await bulletin(deAwa.id);
    const [deKoffi] = await db.select().from(bulletinsPaie).where(and(eq(bulletinsPaie.periodeId, periodeId), eq(bulletinsPaie.employeId, koffi.id)));
    const k = await bulletin(deKoffi.id);
    expect((await bulletin(deYao.id)).numero).toBeNull();
    expect(await solde("661")).toBe(a.brut + k.brut);

    // Awa est payée, depuis la banque.
    const banque = newId();
    await db.insert(comptesTresorerie).values({ id: banque, organizationId: org, nom: "Banque", nature: "banque", compte: "5211" });
    await db.transaction((tx) => payerSalairesDans(tx, org, periodeId, { compteTresorerieId: banque, date: "2026-10-02", bulletinIds: [a.id] }, user));
    expect(await solde("5211")).toBe(-a.net);

    // Annuler exige un motif ; la part d'Awa et son paiement sont contrepassés.
    await expect(db.transaction((tx) => annulerBulletinDans(tx, org, a.id, " ", user, AUJOURDHUI))).rejects.toThrow(/motif/);
    const annule = await db.transaction((tx) => annulerBulletinDans(tx, org, a.id, "Prime oubliée", user, AUJOURDHUI));
    expect(annule.ecriturePaiement).not.toBeNull();
    const barre = await bulletin(a.id);
    expect(barre).toMatchObject({ numero: a.numero, motifAnnulation: "Prime oubliée", annulationEcriture: annule.ecriture });
    expect(barre.annuleLe).not.toBeNull();
    expect(await solde("661")).toBe(k.brut);
    expect(await solde("5211")).toBe(0);
    expect(await solde("422")).toBe(-k.net);
    expect(await periode(periodeId)).toMatchObject({ totalBrut: k.brut, totalNet: k.net });
    await expect(db.transaction((tx) => annulerBulletinDans(tx, org, a.id, "Encore", user, AUJOURDHUI))).rejects.toThrow(/déjà annulé/);

    // Annulé, il ne compte plus : ni à payer, ni dans les périodes.
    const [p] = await listerPeriodes(org);
    expect(p).toMatchObject({ bulletins: 1, payes: 0 });
    expect((await etatPaie(org, AUJOURDHUI)).montantNonPaye).toBe(k.net);

    // Réédition : nouveau numéro du mois, sa propre écriture, à payer ; les totaux remontent.
    const elements = { salaireBase: 300_000, primesImposables: 20_000, indemnitesNonImposables: 0, retenuesDiverses: 0, joursAbsenceSaisis: 0, rappel: 0, rappelLibelle: null };
    const r = await db.transaction((tx) => reediterBulletinDans(tx, org, a.id, elements, user, AUJOURDHUI));
    expect(r.numero).toBe(`BUL-2026-09-0003`);
    const neuf = await bulletin(r.id);
    expect(neuf).toMatchObject({ remplaceId: a.id, primesImposables: 20_000, brut: 320_000, payeLe: null, annuleLe: null, ecriture: r.ecriture });
    expect(await solde("661")).toBe(k.brut + neuf.brut);
    expect(await periode(periodeId)).toMatchObject({ totalBrut: k.brut + neuf.brut, totalNet: k.net + neuf.net });
    await expect(db.transaction((tx) => reediterBulletinDans(tx, org, a.id, elements, user, AUJOURDHUI))).rejects.toThrow(/déjà un bulletin en vigueur/);

    // Le bulletin réédité s'annule à son tour : c'est sa propre écriture qui est contrepassée.
    await db.transaction((tx) => annulerBulletinDans(tx, org, r.id, "Doublon", user, AUJOURDHUI));
    expect(await solde("661")).toBe(k.brut);
    await db.transaction((tx) => reediterBulletinDans(tx, org, r.id, elements, user, AUJOURDHUI));

    // Une fois la CNPS versée, les montants déclarés ne bougent plus.
    await db.transaction((tx) => verserDans(tx, org, periodeId, "cnps", { compteTresorerieId: banque, date: "2026-10-10" }, user));
    await expect(db.transaction((tx) => annulerBulletinDans(tx, org, k.id, "Erreur", user, AUJOURDHUI))).rejects.toThrow(/déjà versés/);
  });
});

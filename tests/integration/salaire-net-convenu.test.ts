import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { BAREME_ITS_2024, brutPourNet } from "@/modules/paie/calcul";
import {
  annulerBulletinDans,
  contexteAbsences,
  enregistrerBaremeDans,
  modifierElementsDans,
  modifierRemunerationDans,
  preparerPeriodeDans,
  reediterBulletinDans,
  validerPeriodeDans,
} from "@/modules/paie/creation";
import { bulletinsPaie } from "@/modules/paie/schema";
import { creerSalariePour } from "@/modules/personnes/creation";
import { modifierEtatCivilPour, salarieDe } from "@/modules/personnes/dossier";
import { employees } from "@/modules/personnes/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let id: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  await db.transaction((tx) => enregistrerBaremeDans(tx, org, BAREME_ITS_2024, true, user));
  ({ id } = await creerSalariePour(org, { nom: "Collaborateur Exemple", poste: "Comptable", debut: "2025-01-06", salaireBase: 200_000 }, user));
});
afterAll(async () => fermer());

const NET = 250_000;
const RIEN = { primesImposables: 0, indemnitesNonImposables: 0, retenuesDiverses: 0, joursAbsenceSaisis: 0, rappel: 0, rappelLibelle: null };
const preparer = async (mois: string) => {
  const absences = await contexteAbsences(org, mois);
  return db.transaction((tx) => preparerPeriodeDans(tx, org, mois, BAREME_ITS_2024, absences, user));
};
const bulletin = async (periodeId: string) => {
  const [b] = await db.select().from(bulletinsPaie).where(and(eq(bulletinsPaie.periodeId, periodeId), eq(bulletinsPaie.employeId, id), isNull(bulletinsPaie.annuleLe)));
  return b;
};

describe("salaire convenu en net", () => {
  it("déduit le brut, puis le bulletin paie le net convenu", async () => {
    await db.transaction((tx) => modifierRemunerationDans(tx, org, id, { mode: "net", montant: NET }, BAREME_ITS_2024, user));
    expect(await salarieDe(org, id)).toMatchObject({ netConvenu: NET, salaireBase: brutPourNet(NET, BAREME_ITS_2024, 10) });
    const p = await preparer("2027-01");
    expect(await bulletin(p.id)).toMatchObject({ net: NET, netConvenu: NET, retenueAbsence: 0 });
  });

  it("garde le net quand la famille s'agrandit : c'est le brut qui baisse", async () => {
    const avant = (await salarieDe(org, id))!;
    await modifierEtatCivilPour(org, user, id, {
      civilite: null, dateNaissance: null, lieuNaissance: null, nationalite: null, sexe: null, situationFamiliale: "marie", enfantsACharge: 2,
      contactUrgence: null, contactUrgenceLien: null, contactUrgenceTelephone: null, telephone: null, email: null, adresse: null, numeroCnps: null, anniversaireAnnonce: true,
    });
    const apres = (await salarieDe(org, id))!;
    expect(apres.netConvenu).toBe(NET);
    expect(apres.salaireBase).toBeLessThan(avant.salaireBase);
    const p = await preparer("2027-01");
    expect(await bulletin(p.id)).toMatchObject({ net: NET, partsFiscales: 30, salaireBase: apres.salaireBase });
  });

  it("tient aussi quand les parts se corrigent sur le bulletin ; une prime vient en plus", async () => {
    const p = await preparer("2027-01");
    const b = await bulletin(p.id);
    await db.transaction((tx) => modifierElementsDans(tx, org, b.id, { ...RIEN, partsFiscales: 10 }, BAREME_ITS_2024, user));
    expect(await bulletin(p.id)).toMatchObject({ net: NET, partsFiscales: 10 });
    await db.transaction((tx) => modifierElementsDans(tx, org, b.id, { ...RIEN, primesImposables: 20_000 }, BAREME_ITS_2024, user));
    const avecPrime = await bulletin(p.id);
    expect(avecPrime.net).toBeGreaterThan(NET);
    expect(avecPrime.net).toBeLessThan(NET + 20_000);
    await db.transaction((tx) => modifierElementsDans(tx, org, b.id, RIEN, BAREME_ITS_2024, user));
  });

  it("suit un barème changé : sur les fiches tout de suite, sur le bulletin à la validation", async () => {
    const p = await preparer("2027-01");
    const nouveau = { ...BAREME_ITS_2024, cnpsRetraiteSalarieBp: 800 };
    await db.transaction((tx) => enregistrerBaremeDans(tx, org, nouveau, true, user));
    expect((await salarieDe(org, id))!.salaireBase).toBe(brutPourNet(NET, nouveau, 30));
    await db.transaction((tx) => validerPeriodeDans(tx, org, p.id, nouveau, user));
    const b = await bulletin(p.id);
    expect(b).toMatchObject({ net: NET, salaireBase: brutPourNet(NET, nouveau, b.partsFiscales) });
  });

  it("réédité sans toucher au salaire, garde le net ; avec un brut saisi, suit le brut", async () => {
    const p = { id: (await db.select().from(bulletinsPaie).where(eq(bulletinsPaie.employeId, id)))[0].periodeId };
    const rejouer = async (saisie: Parameters<typeof reediterBulletinDans>[3]) => {
      const b = await bulletin(p.id);
      await db.transaction(async (tx) => {
        await annulerBulletinDans(tx, org, b.id, "Correction", user, "2027-02-02");
        await reediterBulletinDans(tx, org, b.id, saisie, user, "2027-02-02");
      });
      return bulletin(p.id);
    };
    const base = (await bulletin(p.id)).salaireBase;
    expect(await rejouer({ ...RIEN, salaireBase: base, partsFiscales: 20 })).toMatchObject({ net: NET, netConvenu: NET, partsFiscales: 20 });
    expect(await rejouer({ ...RIEN, salaireBase: 400_000 })).toMatchObject({ salaireBase: 400_000, netConvenu: null });
  });

  it("revient au brut, et la base refuse un net à zéro", async () => {
    await db.transaction((tx) => modifierRemunerationDans(tx, org, id, { mode: "brut", montant: 310_000 }, BAREME_ITS_2024, user));
    expect(await salarieDe(org, id)).toMatchObject({ netConvenu: null, salaireBase: 310_000 });
    await expect(db.transaction((tx) => modifierRemunerationDans(tx, org, id, { mode: "net", montant: 0 }, BAREME_ITS_2024, user))).rejects.toThrow(/supérieur à zéro/);
    await expect(db.update(employees).set({ netConvenu: 0 }).where(eq(employees.id, id))).rejects.toThrow();
  });
});

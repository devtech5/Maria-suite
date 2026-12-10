import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { seriesTableauDeBord } from "@/lib/series-tableau-de-bord";
import { CATEGORIES_VALIDATION } from "@/modules/validations/regles";
import { etatValidations } from "@/modules/validations/requetes";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
});
afterAll(async () => fermer());

describe("validations et séries du tableau de bord", () => {
  it("interrogent chaque table du catalogue sans erreur, à zéro pour une entreprise neuve", async () => {
    const { organizationId } = await semerEntreprise(db);
    const etats = await etatValidations(organizationId, CATEGORIES_VALIDATION);
    expect(etats.map((e) => e.cle)).toEqual(CATEGORIES_VALIDATION.map((c) => c.cle));
    for (const e of etats) {
      expect(e).toMatchObject({ enAttente: 0, valideesDuMois: 0, rejeteesDuMois: 0, dernieres: [] });
    }
  });

  it("rendent six mois complets, même vides", async () => {
    const { organizationId } = await semerEntreprise(db, "Séries");
    const s = await seriesTableauDeBord(organizationId, "2026-12-10", { ventes: true, caisse: true });
    expect(s.mois).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(s.factureHt).toEqual([0, 0, 0, 0, 0, 0]);
    expect(s.encaisse).toEqual([0, 0, 0, 0, 0, 0]);
    expect(s.decaisse).toEqual([0, 0, 0, 0, 0, 0]);
    expect(s.depensesParNature).toEqual([]);
  });
});

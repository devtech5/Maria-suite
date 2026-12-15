import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { depensesPostesDqe, projets } from "@/db/schema";
import { newId } from "@/lib/ids";
import { budgetChantier, rattacherDepensePour } from "@/modules/projets/budget";
import { demanderDepenseDans } from "@/modules/projets/creation";
import { ajouterPostePour, supprimerPostePour } from "@/modules/projets/dqe";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let projet: string;
let autreProjet: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  projet = newId();
  autreProjet = newId();
  await db.insert(projets).values([
    { id: projet, organizationId: org, code: "CH-030", nom: "Immeuble R+3", statut: "en_cours" },
    { id: autreProjet, organizationId: org, code: "CH-031", nom: "Clôture", statut: "en_cours" },
  ]);
});
afterAll(async () => fermer());

describe("budget du chantier par poste sur une vraie base", () => {
  let fondations: string;
  let etranger: string;
  let depense: string;

  it("rattache une dépense à un poste de SON projet seulement", async () => {
    ({ id: fondations } = await ajouterPostePour(org, user, projet, { source: "libre", lot: "fondations", designation: "Semelles", unite: "m3", quantiteMilliemes: 10_000, prixUnitaire: 150_000 }));
    ({ id: etranger } = await ajouterPostePour(org, user, autreProjet, { source: "libre", lot: "vrd", designation: "Clôture", unite: "ml", quantiteMilliemes: 1_000, prixUnitaire: 1_000 }));
    ({ id: depense } = await db.transaction((tx) => demanderDepenseDans(tx, org, { projetId: projet, objet: "Ciment", categorie: "materiaux", montant: 590_000, tauxTva: 1_800 }, user)));
    await expect(rattacherDepensePour(org, user, depense, etranger)).rejects.toThrow(/n'appartient pas/);
    await rattacherDepensePour(org, user, depense, fondations);
    const b = await budgetChantier(org, projet);
    expect(b.depenses[0].posteId).toBe(fondations);
    expect(b.suivi.postes[0].enAttente).toBe(500_000);
    expect(b.suivi.horsDqe.nombre).toBe(0);
    expect(b.marcheHt).toBe(1_500_000);
  });

  it("change de poste puis détache sans doublon", async () => {
    const { id: autre } = await ajouterPostePour(org, user, projet, { source: "libre", lot: "gros_oeuvre", designation: "Poteaux", unite: "m3", quantiteMilliemes: 1_000, prixUnitaire: 100_000 });
    await rattacherDepensePour(org, user, depense, autre);
    expect(await db.select().from(depensesPostesDqe).where(eq(depensesPostesDqe.depenseId, depense))).toHaveLength(1);
    await rattacherDepensePour(org, user, depense, null);
    expect(await db.select().from(depensesPostesDqe).where(eq(depensesPostesDqe.depenseId, depense))).toHaveLength(0);
  });

  it("range hors DQE la dépense d'un poste retiré", async () => {
    await rattacherDepensePour(org, user, depense, fondations);
    await supprimerPostePour(org, user, fondations);
    const b = await budgetChantier(org, projet);
    expect(b.suivi.horsDqe.nombre).toBe(1);
  });
});

import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { ouvrages, postesDqe, projets } from "@/db/schema";
import { newId } from "@/lib/ids";
import { chargerBibliothequeDepartPour, genererDqePour } from "@/modules/projets/generateur";
import { GABARIT } from "@/modules/projets/generateur-regles";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let projet: string;
let projetClos: string;

const saisie = { type: "villa", finition: "standard", emprise: 150, niveaux: 1 };

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  projet = newId();
  projetClos = newId();
  await db.insert(projets).values([
    { id: projet, organizationId: org, code: "CH-030", nom: "Villa Bingerville", statut: "en_cours" },
    { id: projetClos, organizationId: org, code: "CH-031", nom: "Clos", statut: "termine" },
  ]);
});
afterAll(async () => fermer());

const postesDe = (id: string) =>
  db
    .select()
    .from(postesDqe)
    .where(and(eq(postesDqe.organizationId, org), eq(postesDqe.projetId, id), isNull(postesDqe.deletedAt)));

describe("générateur de DQE en base", () => {
  it("charge la bibliothèque de départ une seule fois", async () => {
    expect((await chargerBibliothequeDepartPour(org, user)).ajoutes).toBe(GABARIT.length);
    expect((await chargerBibliothequeDepartPour(org, user)).ajoutes).toBe(0);
    const lus = await db.select().from(ouvrages).where(eq(ouvrages.organizationId, org));
    expect(lus).toHaveLength(GABARIT.length);
  });

  it("verse les postes, reliés à la bibliothèque, puis refuse sans « compléter »", async () => {
    const { postes, generation } = await genererDqePour(org, user, projet, saisie, false);
    const lus = await postesDe(projet);
    expect(lus).toHaveLength(postes);
    expect(generation.prixIndicatifs).toBe(0);
    expect(lus.every((p) => p.ouvrageId !== null)).toBe(true);
    await expect(genererDqePour(org, user, projet, saisie, false)).rejects.toThrow(/déjà des postes/);
    await genererDqePour(org, user, projet, saisie, true);
    const apres = await postesDe(projet);
    expect(apres).toHaveLength(postes * 2);
    const cles = apres.map((p) => `${p.lot}-${p.rang}`);
    expect(new Set(cles).size).toBe(cles.length);
  });

  it("refuse un projet clos", async () => {
    await expect(genererDqePour(org, user, projetClos, saisie, false)).rejects.toThrow(/clos/);
  });
});

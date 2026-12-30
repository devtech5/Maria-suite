import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { journauxChantier, projets, relevesPlanning } from "@/db/schema";
import { newId } from "@/lib/ids";
import { avancementsProjets } from "@/modules/projets/avancement";
import { avancerLignePour, enregistrerLignePour, supprimerLignePour } from "@/modules/projets/planificateur";
import { listerProjets } from "@/modules/projets/requetes";
import { annulerSituationPour, enregistrerConditionsPour, etablirSituationPour } from "@/modules/projets/situations";
import { conditionsDefaut } from "@/modules/projets/situations-regles";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let autre: string;
let user: string;
const projet = newId();
const etat = async () => (await avancementsProjets(org)).get(projet);

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ organizationId: autre } = await semerEntreprise(db, "Autre entreprise"));
  await db.insert(projets).values({ id: projet, organizationId: org, code: "CH-060", nom: "Villas", statut: "en_cours", debut: "2026-01-05", prixVente: 10_000_000 });
});
afterAll(async () => fermer());

describe("avancement d'un projet sur une vraie base", () => {
  it("n'invente rien, puis suit le journal et les situations", async () => {
    expect(await etat()).toEqual({ taux: null, source: null, le: null });
    await db.insert(journauxChantier).values([
      { id: newId(), organizationId: org, projetId: projet, jour: "2026-02-01", avancement: 10, redigeParUserId: user },
      { id: newId(), organizationId: org, projetId: projet, jour: "2026-02-02", avancement: 15, redigeParUserId: user },
      { id: newId(), organizationId: org, projetId: projet, jour: "2026-02-03", redigeParUserId: user },
    ]);
    expect(await etat()).toEqual({ taux: 15, source: "journal", le: "2026-02-02" });

    await enregistrerConditionsPour(org, user, projet, { montantMarcheHt: 10_000_000, ...conditionsDefaut(), avanceDemarrage: 0 });
    const s = await etablirSituationPour(org, user, { projetId: projet, cumulTravauxHt: 2_599_000, arreteeAu: "2026-02-10" } as Parameters<typeof etablirSituationPour>[2]);
    expect(await etat()).toEqual({ taux: 25, source: "situation", le: "2026-02-10" });
    await annulerSituationPour(org, user, s.id, "Métré à reprendre");
    expect(await etat()).toMatchObject({ source: "journal" });
  });

  it("préfère le planning relevé, tant qu'il a des tâches", async () => {
    const saisie = { titre: "Fouilles", jalon: false, duree: 4, pasAvant: null, cout: null, notes: "", parentId: null, predecesseurs: [], affectations: [] };
    const { id } = await enregistrerLignePour(org, user, projet, null, saisie);
    expect(await etat()).toMatchObject({ source: "journal" });
    await avancerLignePour(org, user, projet, id, { avancement: 60, debutReel: null, finReelle: null });
    expect(await etat()).toMatchObject({ taux: 60, source: "planning" });
    expect((await listerProjets(org)).find((p) => p.id === projet)!.avancement).toMatchObject({ taux: 60, source: "planning" });

    // Remis à zéro un autre jour, l'ancien relevé ne reste pas affiché.
    await db.update(relevesPlanning).set({ jour: "2026-02-20" }).where(and(eq(relevesPlanning.organizationId, org), eq(relevesPlanning.projetId, projet)));
    await avancerLignePour(org, user, projet, id, { avancement: 0, debutReel: null, finReelle: null });
    expect(await etat()).toMatchObject({ source: "journal" });

    await avancerLignePour(org, user, projet, id, { avancement: 40, debutReel: null, finReelle: null });
    await supprimerLignePour(org, user, projet, id);
    expect(await etat()).toMatchObject({ source: "journal" });
  });

  it("rend 100 % pour un projet terminé et ne sort pas de l'entreprise", async () => {
    await db.update(projets).set({ statut: "termine", termineLe: "2026-03-01" }).where(eq(projets.id, projet));
    expect(await etat()).toEqual({ taux: 100, source: "termine", le: "2026-03-01" });
    expect((await avancementsProjets(autre)).size).toBe(0);
  });
});

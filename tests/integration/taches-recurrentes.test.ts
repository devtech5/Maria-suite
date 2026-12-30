import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, notifications, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { creerSalariePour } from "@/modules/personnes/creation";
import { employees } from "@/modules/personnes/schema";
import { basculerRecurrenceDans, creerRecurrenceDans, creerTachesDuesPour, listerRecurrences, supprimerRecurrenceDans, type NouvelleRecurrence } from "@/modules/taches/recurrences";
import { taches, tachesRecurrentes } from "@/modules/taches/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let chef: string;
let agent: string;

async function compte(nom: string): Promise<string> {
  const userId = newId();
  await db.insert(users).values({ id: userId, fullName: nom, email: `${userId}@exemple.test` });
  const roleId = newId();
  await db.insert(roles).values({ id: roleId, organizationId: org, key: `r-${roleId}`, name: "Équipe" });
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId, roleId, status: "actif" });
  return userId;
}

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  chef = await compte("Chef");
  agent = await compte("Agent");
});
afterAll(async () => fermer());

const midi = (jour: string) => new Date(`${jour}T12:00:00Z`);
const creer = (r: Partial<NouvelleRecurrence>, acteur = { userId: chef, attribue: true }, jour = "2027-01-04") =>
  db.transaction((tx) => creerRecurrenceDans(tx, org, { titre: "Préparer la paie", priorite: "haute", frequence: "mois", premiereEcheance: "2027-01-31", avanceJours: 5, ...r }, acteur, jour));
const occurrences = async (id: string) => (await db.select().from(taches).where(eq(taches.recurrenceId, id)).orderBy(asc(taches.echeance))).map((t) => ({ echeance: t.echeance, pour: t.assigneeUserId }));

describe("tâches répétées", () => {
  it("crée chaque tâche une seule fois, à l'avance voulue, chez la personne", async () => {
    const { id: salarie } = await creerSalariePour(org, { nom: "Agent", poste: "Comptable", debut: "2026-01-05", salaireBase: 90_000 }, chef);
    await db.update(employees).set({ userId: agent }).where(eq(employees.id, salarie));
    const { id } = await creer({ employeId: salarie });
    await creerTachesDuesPour(org, midi("2027-01-25"));
    expect(await occurrences(id)).toEqual([]);
    await Promise.all([creerTachesDuesPour(org, midi("2027-01-26")), creerTachesDuesPour(org, midi("2027-01-26"))]);
    await creerTachesDuesPour(org, midi("2027-01-27"));
    expect(await occurrences(id)).toEqual([{ echeance: "2027-01-31", pour: agent }]);
    expect((await db.select().from(notifications).where(eq(notifications.userId, agent))).map((n) => n.titre)).toEqual([expect.stringMatching(/Préparer la paie/)]);
    // Serveur éteint tout le mois de février : pas de tâche périmée au réveil.
    await creerTachesDuesPour(org, midi("2027-03-30"));
    expect((await occurrences(id)).map((o) => o.echeance)).toEqual(["2027-01-31", "2027-03-31"]);

    // Parti du Personnel : le modèle s'arrête et le dit, sans rien créer.
    await db.update(employees).set({ actif: false }).where(eq(employees.id, salarie));
    await creerTachesDuesPour(org, midi("2027-04-30"));
    expect(await occurrences(id)).toHaveLength(2);
    const [m] = await db.select().from(tachesRecurrentes).where(eq(tachesRecurrentes.id, id));
    expect(m).toMatchObject({ actif: false, motifArret: expect.stringMatching(/Personnel/) });
    await expect(db.transaction((tx) => basculerRecurrenceDans(tx, org, id, true, { userId: chef, attribue: true }, "2027-05-01"))).rejects.toThrow(/Personnel/);
  });

  it("s'arrête à sa date de fin ; suspendue, ne crée rien", async () => {
    const moi = { userId: agent, attribue: false };
    const { id } = await creer({ titre: "Point du lundi", frequence: "semaine", premiereEcheance: "2027-01-04", finLe: "2027-01-12", avanceJours: 0 }, moi);
    await db.transaction((tx) => basculerRecurrenceDans(tx, org, id, false, moi, "2027-01-04"));
    await creerTachesDuesPour(org, midi("2027-01-04"));
    expect(await occurrences(id)).toEqual([]);
    await db.transaction((tx) => basculerRecurrenceDans(tx, org, id, true, moi, "2027-01-05"));
    await creerTachesDuesPour(org, midi("2027-01-11"));
    expect((await occurrences(id)).map((o) => o.echeance)).toEqual(["2027-01-11"]);
    expect((await db.select().from(tachesRecurrentes).where(eq(tachesRecurrentes.id, id)))[0]).toMatchObject({ actif: false, motifArret: "Date de fin atteinte." });
  });

  it("chacun ne voit et ne touche que les siennes, sauf qui attribue", async () => {
    const { id } = await creer({ titre: "Agenda du chef" });
    const agentSeul = { userId: agent, attribue: false };
    expect((await listerRecurrences(org, agentSeul)).map((r) => r.id)).not.toContain(id);
    expect((await listerRecurrences(org, { userId: chef, attribue: true })).map((r) => r.titre)).toEqual(expect.arrayContaining(["Agenda du chef", "Point du lundi"]));
    await expect(db.transaction((tx) => supprimerRecurrenceDans(tx, org, id, agentSeul))).rejects.toThrow(/introuvable/);
    const { id: autre } = await creerSalariePour(org, { nom: "Autre", poste: "Magasinier", debut: "2026-01-05", salaireBase: 90_000 }, chef);
    await expect(creer({ employeId: autre }, agentSeul)).rejects.toThrow(/attribuer/);
  });
});

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { employees } from "@/modules/personnes/schema";
import { creerTacheDans } from "@/modules/taches/creation";
import { attendus, enregistrerRapportDans, examinerRapportDans, ficheAuteur, rapportDu, rapportsPeriode, subordonnesDe, tachesProposees } from "@/modules/taches/rapports";
import { recapParService, type LigneRapport } from "@/modules/taches/rapports-regles";
import { taches } from "@/modules/taches/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let chef: string;
let agent: string;

async function compte(nom: string, service: string, superieurId: string | null = null): Promise<{ userId: string; employeeId: string }> {
  const userId = newId();
  await db.insert(users).values({ id: userId, fullName: nom, email: `${userId}@exemple.test` });
  const roleId = newId();
  await db.insert(roles).values({ id: roleId, organizationId: org, key: `r-${roleId}`, name: "Équipe" });
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId, roleId, status: "actif" });
  const employeeId = newId();
  await db.insert(employees).values({ id: employeeId, organizationId: org, matricule: `S${employeeId.slice(-6)}`, nom, poste: "Agent", service, debut: "2024-01-01", userId, superieurId });
  return { userId, employeeId };
}

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  const c = await compte("Kouassi Jean-Marc", "Études techniques");
  chef = c.userId;
  agent = (await compte("Konan Aya", "Études techniques", c.employeeId)).userId;
});
afterAll(async () => fermer());

const ligne = (l: Partial<LigneRapport>): LigneRapport => ({ tacheId: null, numero: null, libelle: "Réunion de chantier", statut: "terminee", avancement: 100, minutes: 60, commentaire: "", ...l });

describe("rapport journalier des tâches", () => {
  it("connaît le supérieur de l'organigramme et son équipe", async () => {
    expect((await ficheAuteur(org, agent)).superieurUserId).toBe(chef);
    expect([...(await subordonnesDe(org, chef))]).toEqual([agent]);
    expect((await attendus(org)).map((a) => a.nom)).toEqual(["Konan Aya", "Kouassi Jean-Marc"]);
  });

  it("propose les tâches ouvertes, se soumet, termine la tâche liée, se renvoie, se valide puis se fige", async () => {
    const jour = "2026-12-16";
    const moi = { userId: agent, attribue: false };
    const { id: tacheId } = await db.transaction((tx) => creerTacheDans(tx, org, { titre: "Métré gros œuvre Bingerville", priorite: "normale" }, moi));
    expect((await tachesProposees(org, agent, jour)).map((t) => t.id)).toContain(tacheId);

    const lignes = [ligne({ tacheId, libelle: "ignoré", statut: "terminee", minutes: 135, commentaire: "Métré envoyé au commercial." }), ligne({})];
    const brouillon = await db.transaction((tx) => enregistrerRapportDans(tx, org, moi, { jour, lignes, difficultes: null, prevuDemain: null }, false, "2026-12-17"));
    expect(brouillon).toMatchObject({ statut: "brouillon", numero: null });

    const soumis = await db.transaction((tx) => enregistrerRapportDans(tx, org, moi, { jour, lignes, difficultes: "Attente du BET", prevuDemain: "Coupes" }, true, "2026-12-17"));
    expect(soumis).toMatchObject({ id: brouillon.id, statut: "soumis", tachesMisesAJour: 1 });
    expect(soumis.numero).toMatch(/^RJT-2026-\d{5}$/);
    const [t] = await db.select().from(taches).where(eq(taches.id, tacheId));
    expect(t).toMatchObject({ statut: "terminee", compteRendu: "Métré envoyé au commercial." });
    const r = (await rapportDu(org, agent, jour))!;
    expect(r).toMatchObject({ minutes: 195, lignes: [{ libelle: "Métré gros œuvre Bingerville", numero: t.numero }, { tacheId: null }] });

    await expect(db.transaction((tx) => examinerRapportDans(tx, org, r.id, agent, "valider", null))).rejects.toThrow(/propre rapport/);
    await expect(db.transaction((tx) => examinerRapportDans(tx, org, r.id, chef, "renvoyer", ""))).rejects.toThrow(/reprendre/);
    await db.transaction((tx) => examinerRapportDans(tx, org, r.id, chef, "renvoyer", "Précisez le temps de la réunion"));
    expect((await rapportDu(org, agent, jour))?.statut).toBe("a_reprendre");

    await db.transaction((tx) => enregistrerRapportDans(tx, org, moi, { jour, lignes: [ligne({ minutes: 90 })], difficultes: null, prevuDemain: null }, true, "2026-12-17"));
    const repris = (await rapportDu(org, agent, jour))!;
    expect(repris).toMatchObject({ statut: "soumis", numero: soumis.numero, minutes: 90 });
    await db.transaction((tx) => examinerRapportDans(tx, org, r.id, chef, "valider", "Bien."));
    expect((await rapportDu(org, agent, jour))?.statut).toBe("valide");
    await expect(db.transaction((tx) => enregistrerRapportDans(tx, org, moi, { jour, lignes, difficultes: null, prevuDemain: null }, false, "2026-12-17"))).rejects.toThrow(/validé/);
  });

  it("refuse un jour à venir, un rattrapage trop ancien, un rapport vide soumis et la tâche d'un autre", async () => {
    const moi = { userId: agent, attribue: false };
    const vide = { lignes: [], difficultes: null, prevuDemain: null };
    await expect(db.transaction((tx) => enregistrerRapportDans(tx, org, moi, { jour: "2026-12-18", ...vide }, false, "2026-12-17"))).rejects.toThrow(/avance/);
    await expect(db.transaction((tx) => enregistrerRapportDans(tx, org, moi, { jour: "2026-12-01", ...vide }, false, "2026-12-17"))).rejects.toThrow(/7 jours/);
    await expect(db.transaction((tx) => enregistrerRapportDans(tx, org, moi, { jour: "2026-12-17", ...vide }, true, "2026-12-17"))).rejects.toThrow(/au moins une activité/);

    const { id: autre } = await db.transaction((tx) => creerTacheDans(tx, org, { titre: "Tâche du chef", priorite: "normale" }, { userId: chef, attribue: false }));
    await expect(db.transaction((tx) => enregistrerRapportDans(tx, org, moi, { jour: "2026-12-17", lignes: [ligne({ tacheId: autre })], difficultes: null, prevuDemain: null }, false, "2026-12-17"))).rejects.toThrow(/pas l'une de vos tâches/);
  });

  it("fait le récap par service de la semaine", async () => {
    const rapports = await rapportsPeriode(org, "2026-12-14", "2026-12-19");
    const { services, total } = recapParService(rapports, await attendus(org), 3);
    expect(services).toEqual([{ service: "Études techniques", attendus: 6, rendus: 1, valides: 1, terminees: 1, bloquees: 0, minutes: 90 }]);
    expect(total.rendus).toBe(1);
    expect(rapports[0]).toMatchObject({ nom: "Konan Aya", service: "Études techniques" });
  });
});

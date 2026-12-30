import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { poserReglages, REGLAGES_PAR_DEFAUT } from "@/lib/reglages";
import { employees } from "@/modules/personnes/schema";
import { appliquerGesteDans, creerTacheDans } from "@/modules/taches/creation";
import { classement, enregistrerEvaluationDans, etablirEvaluationDans, etablirToutesDans, evaluationComplete, evaluationsDePeriode, listeEvaluations, retirerEvaluationDans, tachesFixees } from "@/modules/taches/evaluations";
import { taches } from "@/modules/taches/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let pdg: string;
let agent: { userId: string; employeeId: string };

async function compte(nom: string): Promise<{ userId: string; employeeId: string }> {
  const userId = newId();
  await db.insert(users).values({ id: userId, fullName: nom, email: `${userId}@exemple.test` });
  const roleId = newId();
  await db.insert(roles).values({ id: roleId, organizationId: org, key: `r-${roleId}`, name: "Équipe" });
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId, roleId, status: "actif" });
  const employeeId = newId();
  await db.insert(employees).values({ id: employeeId, organizationId: org, matricule: `S${employeeId.slice(-6)}`, nom, poste: "Agent", service: "Études", debut: "2024-01-01", userId });
  return { userId, employeeId };
}

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  pdg = (await compte("Direction Générale")).userId;
  agent = await compte("Konan Aya");
});
afterAll(async () => fermer());

describe("évaluation des collaborateurs sur leurs tâches", () => {
  it("compte les tâches fixées par un autre dans la période, note, publie et fige", async () => {
    const direction = { userId: pdg, attribue: true };
    const confier = (titre: string, priorite: "basse" | "normale" | "haute" | "urgente", echeance: string) =>
      db.transaction((tx) => creerTacheDans(tx, org, { titre, priorite, echeance, executant: { employeId: agent.employeeId } }, direction));

    const aTemps = await confier("Métré gros œuvre", "normale", "2026-11-10");
    const enRetard = await confier("Plan d'exécution", "haute", "2026-11-12");
    const ratee = await confier("Note de calcul", "basse", "2026-11-20");
    const annulee = await confier("Visite annulée", "urgente", "2026-11-15");
    const horsPeriode = await confier("Décembre", "normale", "2026-12-05");
    const perso = await db.transaction((tx) => creerTacheDans(tx, org, { titre: "Ma note perso", priorite: "urgente", echeance: "2026-11-10" }, { userId: agent.userId, attribue: false }));

    const moi = { userId: agent.userId, attribue: false };
    await db.transaction((tx) => appliquerGesteDans(tx, org, aTemps.id, "terminer", moi, "Fait."));
    await db.transaction((tx) => appliquerGesteDans(tx, org, enRetard.id, "terminer", moi, "Fait."));
    await db.transaction((tx) => appliquerGesteDans(tx, org, annulee.id, "annuler", direction, "Report du client"));
    await db.update(taches).set({ termineeLe: new Date("2026-11-09T10:00:00Z") }).where(eq(taches.id, aTemps.id));
    await db.update(taches).set({ termineeLe: new Date("2026-11-14T10:00:00Z") }).where(eq(taches.id, enRetard.id));

    const fixees = (await tachesFixees(org, "2026-11-01", "2026-11-30")).get(agent.employeeId)!;
    expect(fixees.map((t) => t.id).sort()).toEqual([aTemps.id, enRetard.id, ratee.id].sort());
    expect(fixees.map((t) => t.id)).not.toContain(perso.id);
    expect(fixees.map((t) => t.id)).not.toContain(horsPeriode.id);
    expect(fixees.map((t) => t.id)).not.toContain(annulee.id);

    // normale à temps 2×100, haute en retard 3×75, basse ratée 1×0 : 425/600 × 20 = 14,2
    const [ligne] = (await classement(org, "2026-11-01", "2026-11-30", "2026-12-18")).filter((l) => l.employeeId === agent.employeeId);
    expect(ligne.bilan).toMatchObject({ comptees: 3, terminees: 2, aTemps: 1, tauxRealisation: 83, tauxPonctualite: 50, noteTaches: 142 });
    expect(ligne.evaluation).toBeNull();

    const ev = await db.transaction((tx) => etablirEvaluationDans(tx, org, { employeeId: agent.employeeId, debut: "2026-11-01", fin: "2026-11-30" }, pdg, "2026-12-18"));
    expect(ev.numero).toMatch(/^EVA-2026-\d{5}$/);
    expect(ev.nouvelle).toBe(true);
    const encore = await db.transaction((tx) => etablirEvaluationDans(tx, org, { employeeId: agent.employeeId, debut: "2026-11-01", fin: "2026-11-30" }, pdg, "2026-12-18"));
    expect(encore).toMatchObject({ id: ev.id, nouvelle: false });

    // Rien de publié : le collaborateur ne voit rien.
    expect(await listeEvaluations(org, { userId: agent.userId })).toHaveLength(0);

    const r = await db.transaction((tx) => enregistrerEvaluationDans(tx, org, ev.id, { appreciation: 160, commentaire: "Rigoureuse.", publier: true }, pdg, "2026-12-18"));
    // 0,7 × 142 + 0,3 × 160 = 147,4
    expect(r).toMatchObject({ userId: agent.userId, noteFinale: 147 });
    const lue = (await evaluationComplete(org, ev.id))!;
    expect(lue.evaluation).toMatchObject({ statut: "publiee", noteTaches: 142, noteAppreciation: 160, noteFinale: 147, tauxRealisation: 83, tachesComptees: 3 });
    expect(lue.evaluation.publieeLe).not.toBeNull();
    expect((await listeEvaluations(org, { userId: agent.userId })).map((e) => e.id)).toEqual([ev.id]);

    // Publiée : figée, même si une tâche change ensuite.
    await expect(db.transaction((tx) => enregistrerEvaluationDans(tx, org, ev.id, { appreciation: 200, commentaire: null, publier: false }, pdg, "2026-12-18"))).rejects.toThrow(/publiée/);
    await expect(db.transaction((tx) => retirerEvaluationDans(tx, org, ev.id, pdg))).rejects.toThrow(/publiée/);

    // Une règle changée ensuite vaut pour la prochaine fiche, pas pour celle-ci.
    poserReglages({ ...REGLAGES_PAR_DEFAUT, parametres: { partTaches: 50, creditRetard: 50 } });
    expect((await evaluationComplete(org, ev.id))!.evaluation).toMatchObject({ partTaches: 70, creditRetard: 75, noteFinale: 147 });
    const suivante = await db.transaction((tx) => etablirEvaluationDans(tx, org, { employeeId: agent.employeeId, debut: "2026-11-05", fin: "2026-11-30" }, pdg, "2026-12-18"));
    // En retard à 50 % : 200 + 150 sur 600.
    expect((await evaluationComplete(org, suivante.id))!.evaluation).toMatchObject({ partTaches: 50, creditRetard: 50, noteTaches: 117 });
    poserReglages(REGLAGES_PAR_DEFAUT);
  });

  it("un brouillon se retire", async () => {
    const ev = await db.transaction((tx) => etablirEvaluationDans(tx, org, { employeeId: agent.employeeId, debut: "2026-10-01", fin: "2026-10-31" }, pdg, "2026-12-18"));
    await db.transaction((tx) => retirerEvaluationDans(tx, org, ev.id, pdg));
    expect(await evaluationComplete(org, ev.id)).toBeNull();
  });

  it("établit d'un coup une fiche par collaborateur qui a des tâches fixées, sans doublon", async () => {
    const direction = { userId: pdg, attribue: true };
    const autre = await compte("Yao Serge");
    await db.transaction((tx) => creerTacheDans(tx, org, { titre: "Relevé", priorite: "normale", echeance: "2026-09-10", executant: { employeId: agent.employeeId } }, direction));
    await db.transaction((tx) => creerTacheDans(tx, org, { titre: "Devis", priorite: "haute", echeance: "2026-09-12", executant: { employeId: autre.employeeId } }, direction));
    expect(await db.transaction((tx) => etablirToutesDans(tx, org, "2026-09-01", "2026-09-30", pdg, "2026-12-18"))).toBe(2);
    expect(await db.transaction((tx) => etablirToutesDans(tx, org, "2026-09-01", "2026-09-30", pdg, "2026-12-18"))).toBe(0);
    const fiches = await evaluationsDePeriode(org, "2026-09-01", "2026-09-30");
    expect(fiches.map((f) => f.nom)).toEqual(["Konan Aya", "Yao Serge"]);
    expect(fiches.every((f) => f.evaluation.tauxRealisation === 0 && f.evaluation.noteTaches === 0)).toBe(true);
  });
});

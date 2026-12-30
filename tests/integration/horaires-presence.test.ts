import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { creerSalariePour } from "@/modules/personnes/creation";
import { demanderPermissionPour, pointerManuellementPour, poserHorairePour, reglagesDe, retirerHorairePour } from "@/modules/presences/creation";
import { registre } from "@/modules/presences/requetes";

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

const REGLEMENT = { des: "2026-12-01", heureArrivee: "08:30", heureDepart: "17:00", pauseDebut: "12:30", pauseFin: "13:30" };

describe("horaires de travail datés", () => {
  it("ne rejuge pas les journées passées et déduit la pause des permissions", async () => {
    const { id: salarie } = await creerSalariePour(org, { nom: "Awa Essai", poste: "Comptable", debut: "2026-01-05", salaireBase: 300_000 }, user);
    // Arrivée à 8 h 40 la veille du changement, puis le jour même.
    for (const jour of ["2026-11-30", "2026-12-01"]) await pointerManuellementPour(org, user, { employeeId: salarie, jour, arrivee: "08:40", depart: "17:00", motif: "Essai du registre" });
    await poserHorairePour(org, user, REGLEMENT);

    const r = await reglagesDe(org);
    expect(r.horaires).toHaveLength(2);
    const retard = async (jour: string) => (await registre(org, jour, jour, await reglagesDe(org), "2026-12-02", "12:00")).lignes[0].jours[0];
    expect(await retard("2026-11-30")).toMatchObject({ etat: "present", retard: 40 });
    expect(await retard("2026-12-01")).toMatchObject({ etat: "present", retard: 0 });

    // De 11 h 30 à 14 h 30 : trois heures, dont une de pause. Sur une journée de 7 h 30, 2 h valent 0,27 jour.
    const base = { employeeId: salarie, genre: "heures" as const, motif: "medical" as const, precision: null, debut: "2026-12-02", fin: "2026-12-02" };
    const p = await demanderPermissionPour(org, user, { ...base, heureDebut: "11:30", heureFin: "14:30" }, { aujourdhui: "2026-12-02", accorder: "deduite_conges" });
    expect(p.minutes).toBe(120);
    const [enBase] = await db.query.demandesPermission.findMany();
    expect(enBase.centiemesDeduits).toBe(27);
    await expect(demanderPermissionPour(org, user, { ...base, debut: "2026-12-03", fin: "2026-12-03", heureDebut: "12:30", heureFin: "13:30" }, { aujourdhui: "2026-12-02", accorder: null })).rejects.toThrow(/pause/);
  });

  it("remplace la même date, refuse l'incohérent, retire", async () => {
    await poserHorairePour(org, user, { ...REGLEMENT, heureArrivee: "08:15" });
    expect((await reglagesDe(org)).horaires).toHaveLength(2);
    expect((await reglagesDe(org)).horaires[1].heureArrivee).toBe("08:15");
    await expect(poserHorairePour(org, user, { ...REGLEMENT, pauseFin: null })).rejects.toThrow(/pause/);
    await retirerHorairePour(org, user, "2026-12-01");
    expect((await reglagesDe(org)).horaires).toHaveLength(1);
    await expect(retirerHorairePour(org, user, "2026-12-01")).rejects.toThrow(/introuvables/);
  });
});

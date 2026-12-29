import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, notifications, roles, services, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import type { ActeurBesoin } from "@/modules/besoins/regles";
import {
  annulerLignePour,
  besoinPour,
  creerBesoinPour,
  departementsDuCompte,
  departementsPossibles,
  fileDe,
  mesBesoins,
  reorienterLignePour,
  tousLesBesoins,
  traiterLignePour,
} from "@/modules/besoins/requetes";
import { creerSalariePour } from "@/modules/personnes/creation";
import { employees } from "@/modules/personnes/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let architecte: string;
let informaticien: string;
let logisticien: string;
let gerant: string;
const dep: Record<string, string> = {};

async function compte(nom: string, service: string | null, cleRole = "secretaire"): Promise<string> {
  const userId = newId();
  await db.insert(users).values({ id: userId, fullName: nom, email: `${userId}@exemple.test` });
  let [role] = await db.select().from(roles).where(and(eq(roles.organizationId, org), eq(roles.key, cleRole)));
  if (!role) [role] = await db.insert(roles).values({ id: newId(), organizationId: org, key: cleRole, name: cleRole, isSystem: true }).returning();
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId, roleId: role.id, status: "actif" });
  if (service) {
    const { id } = await creerSalariePour(org, { nom, poste: "Agent", debut: "2026-01-05", salaireBase: 200_000, service }, userId);
    await db.update(employees).set({ userId }).where(eq(employees.id, id));
  }
  return userId;
}

const acteur = async (userId: string, superviser = false): Promise<ActeurBesoin> => ({ userId, estProprietaire: false, superviser, serviceIds: (await departementsDuCompte(org, userId)).map((d) => d.id) });
const cloche = async (u: string) => (await db.select({ t: notifications.titre, c: notifications.corps }).from(notifications).where(and(eq(notifications.userId, u), eq(notifications.categorie, "besoin")))).map((n) => `${n.t} | ${n.c}`);

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  for (const [code, libelle] of [["BET", "Bureau d'études"], ["DSI", "Informatique"], ["MGL", "Moyens généraux"], ["JUR", "Juridique"]]) {
    const [s] = await db.insert(services).values({ id: newId(), organizationId: org, code, libelle }).returning();
    dep[code] = s.id;
  }
  architecte = await compte("Architecte", "Bureau d'études");
  informaticien = await compte("Informaticien", "Informatique");
  logisticien = await compte("Logisticien", "Moyens généraux");
  gerant = await compte("Gérante", null, "gerant");
});
afterAll(async () => fermer());

describe("expression de besoins sur une vraie base", () => {
  it("un formulaire, plusieurs départements : chacun reçoit et traite ses seules lignes", async () => {
    const { id, numero, departements } = await creerBesoinPour(org, architecte, {
      objet: "Poste d'architecte",
      lignes: [
        { serviceId: dep.DSI, designation: "Disque dur", quantite: 1, urgence: "urgente" },
        { serviceId: dep.MGL, designation: "Ramette A3", quantite: 5 },
        { serviceId: dep.DSI, designation: "Ordinateur", quantite: 1 },
      ],
    });
    expect(numero).toMatch(/^EB-\d{4}-00001$/);
    expect(departements).toEqual(["Informatique", "Moyens généraux"]);
    // Une seule notification par département, même pour deux lignes.
    expect(await cloche(informaticien)).toEqual([expect.stringMatching(/Urgent.*2 besoins pour Informatique \| Architecte demande : 1 × Disque dur, 1 × Ordinateur/)]);
    expect(await cloche(logisticien)).toHaveLength(1);
    expect(await cloche(gerant)).toHaveLength(0);

    const info = await acteur(informaticien);
    const [file] = await fileDe(org, info);
    expect(file.lignes.map((l) => l.designation)).toEqual(["Disque dur", "Ordinateur"]);
    const [disque, ordinateur] = file.lignes;
    const papier = (await fileDe(org, await acteur(logisticien)))[0].lignes[0];
    expect(await fileDe(org, await acteur(architecte))).toEqual([]);

    await expect(traiterLignePour(org, info, papier.id, "accepter", "")).rejects.toThrow(/autre département/);
    await expect(traiterLignePour(org, info, disque.id, "refuser", " ")).rejects.toThrow(/pourquoi/);
    await traiterLignePour(org, info, disque.id, "accepter", "Vendredi");
    await expect(traiterLignePour(org, info, disque.id, "accepter", "")).rejects.toThrow(/déjà/);
    await traiterLignePour(org, info, ordinateur.id, "refuser", "Parc renouvelé en mars");
    expect((await cloche(architecte)).some((n) => /Tous les départements/.test(n))).toBe(false);
    await traiterLignePour(org, await acteur(logisticien), papier.id, "fournir", "");
    expect((await cloche(architecte)).filter((n) => /Tous les départements/.test(n))).toHaveLength(1);
    // La remise d'une ligne déjà acceptée n'annonce pas une seconde fois la fin du tour.
    await traiterLignePour(org, info, disque.id, "fournir", "");
    expect((await cloche(architecte)).filter((n) => /Tous les départements/.test(n))).toHaveLength(1);

    const [b] = await mesBesoins(org, architecte);
    expect(b.lignes.map((l) => [l.statut, l.reponse])).toEqual([["fourni", "Vendredi"], ["fourni", null], ["refuse", "Parc renouvelé en mars"]]);
    expect(await besoinPour(org, info, id)).not.toBeNull();
    expect(await besoinPour(org, { ...info, userId: newId(), serviceIds: [dep.JUR] }, id)).toBeNull();
    expect(await tousLesBesoins(org, dep.JUR)).toEqual([]);
    expect(await tousLesBesoins(org, dep.MGL)).toHaveLength(1);
  });

  it("un département sans compte, ou réduit au demandeur, revient à la supervision", async () => {
    expect((await departementsPossibles(org)).filter((d) => d.sansCompte).map((d) => d.libelle)).toEqual(["Juridique"]);
    await creerBesoinPour(org, informaticien, { objet: "Divers", lignes: [{ serviceId: dep.JUR, designation: "Relecture d'un contrat", quantite: 1 }, { serviceId: dep.DSI, designation: "Câble réseau", quantite: 3 }] });
    expect(await cloche(gerant)).toHaveLength(2);
    const direction = await acteur(gerant, true);
    const [file] = await fileDe(org, direction);
    expect(file.lignes.map((l) => l.designation)).toEqual(["Relecture d'un contrat", "Câble réseau"]);
    await expect(traiterLignePour(org, await acteur(informaticien), file.lignes[1].id, "accepter", "")).rejects.toThrow(/propre demande/);
    await traiterLignePour(org, direction, file.lignes[1].id, "accepter", "");
  });

  it("une ligne mal adressée se réoriente, une ligne en attente s'annule", async () => {
    await creerBesoinPour(org, architecte, { objet: "Véhicule", lignes: [{ serviceId: dep.DSI, designation: "Voiture pour visite", quantite: 1 }, { serviceId: dep.DSI, designation: "Souris", quantite: 1 }] });
    const info = await acteur(informaticien);
    const lignes = (await fileDe(org, info)).find((b) => b.objet === "Véhicule")!.lignes;
    expect(await reorienterLignePour(org, info, lignes[0].id, dep.MGL)).toBe("Moyens généraux");
    expect(await cloche(logisticien)).toHaveLength(2);
    expect((await fileDe(org, await acteur(logisticien))).flatMap((b) => b.lignes.map((l) => l.designation))).toEqual(["Voiture pour visite"]);
    await expect(annulerLignePour(org, informaticien, lignes[1].id)).rejects.toThrow(/demandeur/);
    await annulerLignePour(org, architecte, lignes[1].id);
    await expect(traiterLignePour(org, info, lignes[1].id, "accepter", "")).rejects.toThrow(/annulé/);
  });

  it("refuse un département inconnu ou retiré", async () => {
    await expect(creerBesoinPour(org, architecte, { objet: "Essai", lignes: [{ serviceId: newId(), designation: "X", quantite: 1 }] })).rejects.toThrow(/n'existe plus/);
  });
});

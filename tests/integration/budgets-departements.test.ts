import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { bonsCaisse, comptesTresorerie, depenses, employees, memberships, notifications, projets, roles, services, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { agirSurBudgetPour, budgetPour, budgetsDe, creerBudgetPour, departementDuCompte, enregistrerLignesPour, supprimerBudgetPour } from "@/modules/budgets/budgets";
import { depensesDepartements, rattacherDepensePour } from "@/modules/budgets/depenses";
import type { ActeurBudget, ActionBudget, LigneBudget } from "@/modules/budgets/regles";
import { CATEGORIES_VALIDATION } from "@/modules/validations/regles";
import { etatValidations } from "@/modules/validations/requetes";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let agent: ActeurBudget;
let pdg: ActeurBudget;
let comptable: ActeurBudget;
const [it_, rh] = [newId(), newId()];
const LIGNES: LigneBudget[] = [{ poste: "telecom", libelle: "Internet", montant: 600_000, justification: null }];

async function compte(nom: string, roleCle: string, serviceId: string, plus: Partial<ActeurBudget> = {}): Promise<ActeurBudget> {
  const [userId, roleId] = [newId(), newId()];
  await db.insert(users).values({ id: userId, fullName: nom, email: `${userId}@exemple.test` });
  await db.insert(roles).values({ id: roleId, organizationId: org, key: roleCle, name: nom, isSystem: true });
  await db.insert(memberships).values({ organizationId: org, userId, roleId, status: "actif" });
  await db.insert(employees).values({ organizationId: org, matricule: nom, nom, poste: nom, debut: "2025-01-01", service: serviceId === it_ ? "Informatique" : "Ressources humaines", userId });
  return { userId, estProprietaire: false, serviceId, preparer: true, direction: false, comptabilite: false, ...plus };
}
const lire = async (id: string) => (await budgetPour(org, pdg, id))!.budget;
const agir = async (acteur: ActeurBudget, id: string, action: ActionBudget, mot: string | null = null) => agirSurBudgetPour(org, acteur, id, (await lire(id)).version, action, mot);
const titres = async (a: ActeurBudget) => (await db.select().from(notifications).where(eq(notifications.userId, a.userId))).map((n) => n.titre);

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  await db.insert(services).values([
    { id: it_, organizationId: org, code: "DSI", libelle: "Informatique" },
    { id: rh, organizationId: org, code: "RH", libelle: "Ressources humaines" },
  ]);
  agent = await compte("Agent", "collaborateur", it_);
  // Le responsable informatique tient tous les droits : il reçoit ici l'étape de la direction.
  pdg = await compte("Direction", "responsable_informatique", rh, { direction: true });
  comptable = await compte("Comptable", "comptable", rh, { comptabilite: true });
});
afterAll(async () => fermer());

describe("budget d'un département", () => {
  it("va du département à la direction, revient corrigé, puis passe la comptabilité", async () => {
    expect(await departementDuCompte(org, agent.userId)).toEqual({ id: it_, libelle: "Informatique" });
    await expect(creerBudgetPour(org, agent, { serviceId: rh, exercice: 2027 })).rejects.toThrow(/votre département/);
    const id = await creerBudgetPour(org, agent, { serviceId: it_, exercice: 2027 });
    expect(await creerBudgetPour(org, agent, { serviceId: it_, exercice: 2027 })).toBe(id);
    await expect(agir(agent, id, "soumettre")).rejects.toThrow(/au moins une ligne/);

    const version = await enregistrerLignesPour(org, agent, id, 1, { lignes: LIGNES, note: null });
    await expect(enregistrerLignesPour(org, agent, id, 1, { lignes: [], note: null })).rejects.toThrow(/changé entre-temps/);
    expect(version).toBe(2);
    await agir(agent, id, "soumettre");
    expect(await lire(id)).toMatchObject({ statut: "soumis", numero: "BUD-2027-00001", total: 600_000 });
    expect(await titres(pdg)).toEqual(["Budget 2027 · Informatique à valider"]);
    expect(await titres(comptable)).toEqual([]);

    await expect(agir(comptable, id, "valider_comptabilite")).rejects.toThrow(/étape/);
    await expect(agir(agent, id, "valider_direction")).rejects.toThrow(/étape/);
    await expect(agir(pdg, id, "renvoyer", " ")).rejects.toThrow(/motif/);
    await agir(pdg, id, "renvoyer", "Internet trop cher");
    expect(await lire(id)).toMatchObject({ statut: "a_corriger", motif: "Internet trop cher" });
    expect(await titres(agent)).toEqual(["Budget 2027 · Informatique : à corriger"]);
    await expect(supprimerBudgetPour(org, agent, id, (await lire(id)).version)).rejects.toThrow(/jamais soumis/);

    await agir(agent, id, "soumettre");
    await agir(pdg, id, "valider_direction");
    const compta = CATEGORIES_VALIDATION.filter((c) => c.cle === "budgets-comptabilite");
    expect((await etatValidations(org, compta))[0]).toMatchObject({ enAttente: 1, dernieres: [{ numero: "BUD-2027-00001", libelle: "Informatique · 2027", montant: 600_000 }] });
    await agir(comptable, id, "valider_comptabilite");
    expect(await lire(id)).toMatchObject({ statut: "valide", numero: "BUD-2027-00001", motif: null, directionParUserId: pdg.userId, comptabiliteParUserId: comptable.userId });
    expect((await budgetPour(org, agent, id))!.etapes.map((e) => e.action)).toEqual(["soumettre", "renvoyer", "soumettre", "valider_direction", "valider_comptabilite"]);
    expect(await titres(comptable)).toContain("Budget 2027 · Informatique à valider par la comptabilité");
    await expect(enregistrerLignesPour(org, agent, id, (await lire(id)).version, { lignes: LIGNES, note: null })).rejects.toThrow(/ne se modifie plus/);
  });

  it("reste invisible aux autres départements, et se remplace une fois rejeté", async () => {
    const id = await creerBudgetPour(org, agent, { serviceId: it_, exercice: 2026 });
    const voisin: ActeurBudget = { ...agent, userId: newId(), serviceId: rh };
    expect(await budgetPour(org, voisin, id)).toBeNull();
    expect(await budgetsDe(org, voisin, 2026)).toEqual([]);
    expect(await budgetsDe(org, comptable, 2026)).toHaveLength(1);
    await enregistrerLignesPour(org, agent, id, 1, { lignes: LIGNES, note: null });
    await agir(agent, id, "soumettre");
    await agir(pdg, id, "rejeter", "Pas cette année");
    const autre = await creerBudgetPour(org, agent, { serviceId: it_, exercice: 2026 });
    expect(autre).not.toBe(id);
    await supprimerBudgetPour(org, agent, autre, 1);
    expect(await budgetPour(org, agent, autre)).toBeNull();
  });
});

describe("dépenses d'un département", () => {
  it("suivent le demandeur, sans les chantiers, jusqu'à ce que la comptabilité corrige", async () => {
    const [caisse, bon, projet] = [newId(), newId(), newId()];
    await db.insert(comptesTresorerie).values({ id: caisse, organizationId: org, nom: "Caisse", nature: "caisse", compte: "571" });
    const decaisse = { organizationId: org, caisseId: caisse, beneficiaire: "Orange", motif: "Internet", statut: "decaisse" as const, demandeParUserId: agent.userId, ecriture: "CA-1" };
    await db.insert(bonsCaisse).values([
      { ...decaisse, id: bon, numero: "BC-1", nature: "telecom", montant: 50_000, decaisseLe: new Date("2027-03-01T10:00:00Z") },
      { ...decaisse, numero: "BC-2", nature: "telecom", montant: 9_000, decaisseLe: new Date("2026-12-31T23:30:00Z") },
      { ...decaisse, numero: "BC-3", nature: "telecom", montant: 7_000, statut: "approuve", ecriture: null },
    ]);
    await db.insert(projets).values({ id: projet, organizationId: org, code: "P1", nom: "Villa" });
    const payee = { organizationId: org, objet: "Achat", montant: 80_000, statut: "payee" as const, demandeeParUserId: agent.userId, payeeLe: new Date("2027-04-01T10:00:00Z"), moyen: "especes" as const };
    await db.insert(depenses).values([
      { ...payee, numero: "D-1", categorie: "entretien" },
      { ...payee, numero: "D-2", categorie: "materiaux", projetId: projet },
      { ...payee, numero: "D-3", categorie: "location", demandeeParUserId: null },
    ]);
    const vues = async (serviceId: string | null) => (await depensesDepartements(org, 2027, { serviceId })).map((d) => [d.piece, d.poste, d.montant]);
    expect(await vues(it_)).toEqual([["D-1", "entretien", 80_000], ["BC-1", "telecom", 50_000]]);
    expect(await vues(null)).toEqual([["D-3", "loyers", 80_000]]);

    const saisie = { source: "bon_caisse", sourceId: bon, exercice: 2027, poste: "services" };
    expect(await rattacherDepensePour(org, comptable.userId, { ...saisie, serviceId: rh })).toEqual({ piece: "BC-1", departement: "Ressources humaines" });
    expect(await vues(rh)).toEqual([["BC-1", "services", 50_000]]);
    await rattacherDepensePour(org, comptable.userId, { ...saisie, serviceId: null });
    expect(await vues(rh)).toEqual([]);
    expect((await vues(null)).map(([piece]) => piece)).toEqual(["D-3"]);
    const autre = await semerEntreprise(db, "Autre");
    await expect(rattacherDepensePour(autre.organizationId, autre.userId, { ...saisie, serviceId: rh })).rejects.toThrow(/introuvable/);
  });
});

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { annulerContratPour, genererContratPour, listerContrats, marquerContratSignePour, type SaisieContrat } from "@/modules/personnes/contrats-donnees";
import { creerSalariePour } from "@/modules/personnes/creation";
import { contratsTravail, employees } from "@/modules/personnes/schema";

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

const saisie = (employeeId: string, plus: Partial<SaisieContrat> = {}): SaisieContrat => ({
  employeeId,
  modele: "cdi",
  debut: "2026-01-05",
  fin: null,
  motifCdd: null,
  essaiMois: 1,
  dureeHebdo: 40,
  lieuTravail: "Abidjan",
  avantages: null,
  clausesParticulieres: null,
  signataireNom: "Koffi Bernard",
  signataireQualite: "Gérant",
  ...plus,
});

describe("contrats de travail en base", () => {
  it("numérote sans trou, fige fiche et texte, se signe et s'annule sans disparaître", async () => {
    const { id: employeeId } = await creerSalariePour(org, { nom: "DIARRA Sékou", poste: "Magasinier", contrat: "cdi", debut: "2026-01-05", salaireBase: 210_000, civilite: "M" }, user);

    const premier = await genererContratPour(org, user, saisie(employeeId));
    const second = await genererContratPour(org, user, saisie(employeeId, { modele: "cdd", fin: "2026-12-31", motifCdd: "Chantier de Cocody" }));
    const annee = new Date().getFullYear();
    expect(premier.numero).toBe(`CTR-${annee}-00001`);
    expect(second.numero).toBe(`CTR-${annee}-00002`);

    await db.update(employees).set({ poste: "Chef magasinier", salaireBase: 300_000 }).where(eq(employees.id, employeeId));
    const [fige] = await db.select().from(contratsTravail).where(eq(contratsTravail.id, premier.id));
    expect(fige.poste).toBe("Magasinier");
    expect(fige.donnees.salaireBase).toBe(210_000);
    expect(fige.articles.some((a) => a.paragraphes.some((p) => p.includes("210 000 FCFA")))).toBe(true);

    const [cdd] = await db.select().from(contratsTravail).where(eq(contratsTravail.id, second.id));
    expect(cdd.fin).toBe("2026-12-31");
    expect(cdd.articles.some((a) => a.paragraphes.some((p) => p.includes("Chantier de Cocody")))).toBe(true);

    await expect(marquerContratSignePour(org, user, premier.id, "2000-01-01")).rejects.toThrow(/précéder/);
    await marquerContratSignePour(org, user, premier.id, "2099-01-01");
    await annulerContratPour(org, user, second.id, "Erreur de date");
    await expect(annulerContratPour(org, user, second.id, "encore")).rejects.toThrow(/déjà annulé/);
    await expect(marquerContratSignePour(org, user, second.id, "2099-01-01")).rejects.toThrow(/annulé/);
    const liste = await listerContrats(org);
    expect(liste).toHaveLength(2);
    expect(liste.find((c) => c.id === premier.id)?.signeLe).toBe("2099-01-01");
  });

  it("refuse un CDD sans fin ou de plus de deux ans, et un collaborateur d'une autre entreprise", async () => {
    const { id: employeeId } = await creerSalariePour(org, { nom: "YAO Prince", poste: "Maçon", contrat: "cdi", debut: "2025-01-01", salaireBase: 120_000 }, user);
    await expect(genererContratPour(org, user, saisie(employeeId, { modele: "cdd" }))).rejects.toThrow(/date de fin/);
    await expect(genererContratPour(org, user, saisie(employeeId, { modele: "cdd", fin: "2028-02-01" }))).rejects.toThrow(/deux ans/);
    const autre = await semerEntreprise(db, "Autre entreprise");
    const { id: etranger } = await creerSalariePour(autre.organizationId, { nom: "KONAN Michel", poste: "Livreur", contrat: "cdi", debut: "2025-01-01", salaireBase: 155_000 }, autre.userId);
    await expect(genererContratPour(org, user, saisie(etranger))).rejects.toThrow(/inconnu/);
  });
});

import { and, eq } from "drizzle-orm";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import { auditLogs, bilansReference, employees, memberships, organizations, projets, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { ajouterJours, jourLocal } from "@/modules/presences/calcul";

import { ouvrirBaseDeTest } from "./base";
import { semerActivite } from "./semences-tableaux";

const etat = vi.hoisted(() => ({ session: { organizationId: "", userId: "" }, droits: new Set<string>() }));
vi.mock("@/lib/auth/dal", () => ({ exigerEntreprise: async () => etat.session }));
vi.mock("@/lib/droits/garde", () => ({ droitsActifs: async () => etat.droits, peut: async (d: string) => etat.droits.has(d) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/font/local", () => ({ default: () => ({ className: "", variable: "" }) }));

const { bilanGeneral, enregistrerReferencePour, exercicesDuBilan, referenceDe } = await import("@/modules/bilan/bilan");
const { enregistrerReference } = await import("@/modules/bilan/actions");
const { mesurer } = await import("@/modules/bilan/mesures");
const { CLES_BILAN } = await import("@/modules/bilan/regles");
const { DocumentBilan } = await import("@/components/bilan/document-bilan");
const { identiteEntreprise } = await import("@/lib/identite");
const { soldesAuJour } = await import("@/modules/comptabilite/requetes");

const J = jourLocal(new Date());
const annee = Number(J.slice(0, 4));
let db: typeof Db;
let fermer: () => Promise<void>;
let pleine: string;
let vide: string;
let agent: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  [pleine, vide, agent] = [newId(), newId(), newId()];
  // Des données connues depuis longtemps : rien ne manque au point précédent.
  await db.insert(organizations).values([{ id: pleine, name: "Pleine", slug: "pleine", createdAt: new Date("2021-01-01T00:00:00Z") }, { id: vide, name: "Vide", slug: "vide" }]);
  await db.insert(users).values({ id: agent, fullName: "Agent Un", email: "agent@exemple.test" });
  const roleId = newId();
  await db.insert(roles).values({ id: roleId, organizationId: pleine, key: "comptable", name: "Comptable" });
  await db.insert(memberships).values({ organizationId: pleine, roleId, userId: agent, status: "actif" });
  await semerActivite(db, pleine, agent);
});
afterAll(async () => fermer());

describe("les chiffres d'une période", () => {
  it("se lisent tous, sans panne, dans une entreprise vide comme remplie", async () => {
    for (const org of [vide, pleine]) {
      const { mesures, pannes } = await mesurer(org, ajouterJours(J, -365), J);
      expect(pannes).toEqual([]);
      for (const c of CLES_BILAN) {
        expect(mesures, c).toHaveProperty(c);
        expect(mesures[c] === null || Number.isSafeInteger(mesures[c]), c).toBe(true);
      }
    }
  });
  it("sont ceux des modules", async () => {
    const { mesures } = await mesurer(pleine, ajouterJours(J, -120), J);
    expect(mesures).toMatchObject({
      chiffre_affaires: 26_000_000, encaissements: 13_900_000, charges: 450_000, resultat: -450_000,
      // 14 160 000 + 10 620 000 + 5 900 000 facturés TTC, 13 900 000 reçus.
      dettes: 3_540_000, achats: 3_000_000, clients_factures: 2, devis_emis: 4, transformation: 25,
      affaires_gagnees: 1, montant_gagne: 25_000_000, projets_en_cours: 2, carburant: 83_000, visiteurs: 2, effectif: 6,
    });
    const compta = (await soldesAuJour(pleine, J)).filter((c) => c.compte.startsWith("5")).reduce((s, c) => s + c.debit - c.credit, 0);
    expect(mesures.tresorerie).toBe(compta);
  });
  it("lisent une photo au soir de la période, pas aujourd'hui", async () => {
    // Avant les factures de cette année d'essai : rien n'est dû, le projet n'a pas commencé.
    const { mesures } = await mesurer(pleine, ajouterJours(J, -200), ajouterJours(J, -101));
    expect(mesures).toMatchObject({ creances: 0, dettes: 0, projets_en_cours: 0, effectif: 5 });
  });
  it("datent un départ du jour où il a été enregistré", async () => {
    const id = newId();
    await db.insert(employees).values({ id, organizationId: vide, matricule: "V1", nom: "Agent Parti", poste: "Agent", debut: "2024-01-01", actif: false });
    await db.insert(auditLogs).values({ organizationId: vide, action: "salarie.sortir", entity: "salarie", entityId: id, createdAt: new Date(`${ajouterJours(J, -10)}T10:00:00Z`) });
    expect((await mesurer(vide, ajouterJours(J, -30), ajouterJours(J, -11))).mesures).toMatchObject({ effectif: 1, departs: 0 });
    expect((await mesurer(vide, ajouterJours(J, -10), J)).mesures).toMatchObject({ effectif: 0, departs: 1 });
  });
});

describe("le bilan", () => {
  it("compare deux exercices connus, et les pôles", async () => {
    const b = await bilanGeneral(pleine, annee, "annee", "an", J);
    expect(b).toMatchObject({ couverture: "complete", incomplete: false, pannes: [] });
    expect(b.tendance.tendance).not.toBe("inconnue");
    expect(b.chiffreAffaires.reduce((a, c) => a + c, 0)).toBe(b.chiffres.find((c) => c.cle === "chiffre_affaires")!.valeur);
    expect(b.chiffreAffairesAvant).toHaveLength(b.mois.length);
    expect(b.poles.map((p) => p.service)).toContain("Comptabilité d'essai");
    expect(b.enCours.find((p) => p.nom === "Immeuble Cocody")).toMatchObject({ client: "Client Alpha", avancement: 64 });
  });
  it("ne montre aucun écart quand les données commencent après", async () => {
    const b = await bilanGeneral(vide, annee, "annee", "an", J);
    expect(b.couverture).toBe("aucune");
    expect(b.tendance.tendance).toBe("inconnue");
    expect(b.chiffres.every((c) => c.ecart === null)).toBe(true);
    expect(b).toMatchObject({ chiffreAffairesAvant: null, poles: [], enCours: [], livres: [], meilleursClients: [] });
  });
  it("range un projet livré dans la période de sa fin", async () => {
    await db.insert(projets).values({ organizationId: vide, code: "V-1", nom: "Maison livrée", statut: "termine", debut: `${annee - 2}-01-10`, termineLe: `${annee - 1}-06-30` });
    const b = await bilanGeneral(vide, annee - 1, "s1", "an", J);
    expect(b.livres).toMatchObject([{ nom: "Maison livrée", le: `${annee - 1}-06-30` }]);
    expect((await bilanGeneral(vide, annee - 1, "s2", "an", J)).livres).toEqual([]);
  });
  it("s'imprime sans trou, vide ou rempli", async () => {
    for (const org of [vide, pleine]) {
      const html = renderToStaticMarkup(DocumentBilan({ identite: await identiteEntreprise(org), bilan: await bilanGeneral(org, annee, "annee", "an", J), etabliLe: J }));
      expect(html).toContain("Bilan général");
      expect(html).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
  it("propose l'année en cours en tête", async () => {
    expect((await exercicesDuBilan(vide, J))[0]).toBe(annee);
  });
});

describe("les chiffres de référence", () => {
  const poser = (droits: string[]) => {
    etat.session = { organizationId: vide, userId: agent };
    etat.droits = new Set(droits);
  };
  it("comblent le point précédent, se corrigent, et se tracent", async () => {
    await enregistrerReferencePour(vide, agent, annee - 1, { chiffre_affaires: 90_000_000, tresorerie: 5 }, "États financiers", J);
    await enregistrerReferencePour(vide, agent, annee - 1, { chiffre_affaires: 100_000_000 }, null, J);
    expect(await referenceDe(vide, annee - 1)).toEqual({ valeurs: { chiffre_affaires: 100_000_000 }, source: null });
    expect(await db.select().from(bilansReference).where(eq(bilansReference.organizationId, vide))).toHaveLength(1);
    expect(await db.select().from(auditLogs).where(and(eq(auditLogs.organizationId, vide), eq(auditLogs.action, "bilan.reference")))).toHaveLength(2);
    // Une autre entreprise ne les lit pas.
    expect(await referenceDe(pleine, annee - 1)).toBeNull();
  });
  it("se refusent à un associé, à une année en cours et à un chiffre faux", async () => {
    poser(["bilan.consulter"]);
    expect(await enregistrerReference(annee - 2, { effectif: "4" }, "")).toMatchObject({ ok: false });
    poser(["bilan.consulter", "comptabilite.ecriture.enregistrer"]);
    expect(await enregistrerReference(annee - 2, { effectif: "4,5" }, "")).toMatchObject({ ok: false, message: expect.stringContaining("Effectif") });
    expect(await enregistrerReference(annee, { effectif: "4" }, "")).toMatchObject({ ok: false });
    expect(await enregistrerReference(annee - 2, { effectif: "4" }, "Registre")).toMatchObject({ ok: true });
    expect(await referenceDe(vide, annee - 2)).toEqual({ valeurs: { effectif: 4 }, source: "Registre" });
  });
});

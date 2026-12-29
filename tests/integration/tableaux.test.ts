import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";

import type { db as Db } from "@/db";
import { memberships, organizations, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";

import { ouvrirBaseDeTest } from "./base";
import { semerActivite } from "./semences-tableaux";

/** Le compte que voient les lectures, changé test par test. */
const etat = vi.hoisted(() => ({
  session: { organizationId: "", userId: "", nom: "Agent Un", roleCle: "comptable", estProprietaire: false, entreesMasquees: [] as string[] },
  droits: new Set<string>(),
}));
vi.mock("@/lib/auth/dal", () => ({ exigerEntreprise: async () => etat.session }));
vi.mock("@/lib/droits/garde", () => ({ droitsActifs: async () => etat.droits, peut: async (d: string) => etat.droits.has(d) }));

const { TOUS_LES_DROITS } = await import("@/lib/droits/catalogue");
const { CARTES, INDICATEURS } = await import("@/modules/tableaux/composition");
const { CHIFFRES } = await import("@/components/tableaux/chiffres");
const { CARTES_RENDUES } = await import("@/components/tableaux/cartes");
const { bilanPlans } = await import("@/modules/tableaux/architecture");
const { alertesDuCompte } = await import("@/modules/tableaux/alertes");
const d = await import("@/modules/tableaux/donnees");
const { chiffresSemaine, commerciauxSuivis, fixerObjectifsPour } = await import("@/modules/activite-commerciale/requetes");
const { OBJECTIFS_DEPART } = await import("@/modules/activite-commerciale/regles");

let db: typeof Db;
let fermer: () => Promise<void>;
let pleine: string;
let vide: string;
let agent: string;
const tous = () => new Set<string>(TOUS_LES_DROITS);
const rendre = async (cle: keyof typeof CARTES_RENDUES) => renderToStaticMarkup((await CARTES_RENDUES[cle]()) as ReactElement);

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  [pleine, vide, agent] = [newId(), newId(), newId()];
  await db.insert(organizations).values([{ id: pleine, name: "Pleine", slug: "pleine" }, { id: vide, name: "Vide", slug: "vide" }]);
  await db.insert(users).values({ id: agent, fullName: "Agent Un", email: "agent@exemple.test" });
  const roleId = newId();
  await db.insert(roles).values({ id: roleId, organizationId: pleine, key: "comptable", name: "Comptable" });
  await db.insert(memberships).values({ organizationId: pleine, roleId, userId: agent, status: "actif" });
  await semerActivite(db, pleine, agent);
});
afterAll(async () => fermer());

const poser = (org: string, droits: Set<string>) => {
  etat.session = { ...etat.session, organizationId: org, userId: agent };
  etat.droits = droits;
};

describe.each([["une entreprise vide", () => vide], ["une entreprise en activité", () => pleine]])("dans %s", (_, org) => {
  it.each(Object.keys(INDICATEURS) as (keyof typeof INDICATEURS)[])("le chiffre %s se lit", async (cle) => {
    poser(org(), tous());
    const c = await CHIFFRES[cle]();
    expect(`${c.valeur} ${c.detail} ${c.taux ?? ""}`).not.toMatch(/NaN|undefined|Infinity|null/);
    expect(c.libelle && c.valeur && c.detail).toBeTruthy();
  });
  it.each(Object.keys(CARTES) as (keyof typeof CARTES)[])("la carte %s se dessine", async (cle) => {
    poser(org(), tous());
    expect(await rendre(cle)).not.toMatch(/NaN|undefined|Infinity/);
  });
  it("les alertes se lisent", async () => {
    poser(org(), tous());
    expect(Array.isArray(await alertesDuCompte())).toBe(true);
  });
});

describe("les chiffres", () => {
  it("d'argent ignorent la reprise des soldes et les virements internes", async () => {
    poser(pleine, tous());
    const f = await d.fluxMensuels();
    expect(f.entrees.reduce((a, b) => a + b, 0)).toBe(13_900_000);
    expect(f.sorties.reduce((a, b) => a + b, 0)).toBe(450_000);
  });
  it("séparent les bons avec et sans pièce", async () => {
    poser(pleine, tous());
    expect(await d.justificatifs()).toMatchObject({ total: 2, avec: 1, sans: 1, montantSans: 300_000, aApprouver: 1 });
  });
  it("comptent la semaine du commercial comme son écran d'activité", async () => {
    poser(pleine, new Set(["commercial.prospection.planifier"]));
    const s = await d.semaineCommerciale();
    const [c] = await commerciauxSuivis(pleine);
    const ecran = await chiffresSemaine(pleine, c, s.debut);
    const fait = Object.fromEntries(s.activite.map((a) => [a.cle, a.fait]));
    expect(fait).toMatchObject({ visitesChantier: 2, rendezVous: 2, appels: 3 });
    for (const a of s.activite) expect(a.fait).toBe(ecran[a.cle]);
    expect(s.transformation).toBe(ecran.tauxTransformation);
    // Un devis accepté sur quatre émis ; un devis de douze jours jamais relancé.
    expect(s).toMatchObject({ emis: 4, transformation: 25, aRelancer: 1, relances: 0, delaiHeures: 55 });
  });
  it("suivent les objectifs fixés par la Gérance, et la feuille de route à défaut", async () => {
    const lire = async () => {
      poser(pleine, new Set(["commercial.prospection.planifier"]));
      const s = await d.semaineCommerciale();
      return { s, objectifs: Object.fromEntries(s.activite.map((a) => [a.cle, a.objectif])) };
    };
    const avant = await lire();
    expect(avant.objectifs).toEqual(OBJECTIFS_DEPART);
    expect(avant.s.fixes).toBe(false);
    const [c] = await commerciauxSuivis(pleine);
    await fixerObjectifsPour(pleine, agent, c.id, avant.s.debut, { ...OBJECTIFS_DEPART, visitesChantier: 12, appels: 0 });
    const apres = await lire();
    expect(apres.objectifs).toEqual({ ...OBJECTIFS_DEPART, visitesChantier: 12, appels: 0 });
    expect(apres.s.fixes).toBe(true);
    expect(await CHIFFRES.visites_semaine()).toMatchObject({ valeur: "2", unite: "/ 12", detail: "Objectif fixé par la Gérance", taux: 16 });
    expect(await CHIFFRES.appels_semaine()).toMatchObject({ detail: "Aucun objectif cette semaine", taux: null });
    expect(await rendre("semaine_commerciale")).toContain("2 / 12");
  });
  it("suivent les finitions au planning, sinon à la dernière réunion de chantier lisible", async () => {
    poser(pleine, new Set(["projet.consulter", "pv.consulter"]));
    const par = async () => Object.fromEntries((await d.finitions()).map((l) => [l.lot, l]));
    const lots = await par();
    // (30 × 40 + 10 × 80) / 40 = 50 au premier chantier, 20 au second.
    expect(lots.peinture).toMatchObject({ taux: 35, projets: [{ nom: "Villa Bassam", taux: 20 }, { nom: "Immeuble Cocody", taux: 50 }] });
    expect(lots.revetements.taux).toBe(90);
    expect(lots.faux_plafonds.taux).toBe(100);
    expect(lots.menuiserie.taux).toBe(55);
    expect(Object.keys(lots)).toHaveLength(4);
    poser(pleine, new Set(["projet.consulter"]));
    expect((await par()).menuiserie).toBeUndefined();
  });
  it("comptent les plans envoyés pour avis par le compte", async () => {
    poser(pleine, new Set(["transmissions.emettre"]));
    expect(bilanPlans(await d.plans())).toEqual({ aTransmettre: 1, enAttente: 3, favorables: 2, observations: 1, refuses: 0, total: 7 });
    expect(await rendre("plans")).toContain("Plans des chambres");
    expect(await rendre("plans")).not.toContain("Planche d");
  });
  it("rangent créances et dettes par ancienneté", async () => {
    poser(pleine, tous());
    const a = await d.anciennete();
    // 14 160 000 facturés, 8 000 000 reçus, échus depuis quarante jours.
    expect(a.clients).toEqual([10_620_000, 0, 6_160_000, 0]);
    expect(a.fournisseurs).toEqual([1_180_000, 2_360_000, 0, 0]);
  });
});

describe("ce qu'un compte ne doit pas voir", () => {
  it("un pli confidentiel reste masqué", async () => {
    poser(pleine, new Set(["courrier.consulter"]));
    const html = await rendre("courrier");
    expect(html).toContain("Pli confidentiel");
    expect(html).not.toContain("Contentieux secret");
  });
  it("les projets des clients du commercial n'ont ni montant ni lien", async () => {
    poser(pleine, new Set(["commercial.prospection.planifier"]));
    const html = await rendre("projets_clients");
    expect(html).toContain("Immeuble Cocody");
    expect(html).toContain("64 %");
    expect(html).not.toMatch(/FCFA|href=/);
  });
  it("un autre commercial ne voit pas ces projets ni ces affaires", async () => {
    poser(pleine, new Set(["commercial.prospection.planifier"]));
    etat.session.userId = newId();
    expect(await d.projetsClients()).toEqual([]);
    expect((await d.affaires()).liste).toEqual([]);
  });
  it("un compte étranger au PV et aux bordereaux n'en lit rien", async () => {
    poser(pleine, new Set(["projet.consulter", "pv.consulter", "transmissions.emettre"]));
    etat.session.userId = newId();
    expect((await d.finitions()).map((l) => l.lot)).not.toContain("menuiserie");
    expect(await d.plans()).toEqual([]);
  });
  it("une alerte suit le droit de son écran", async () => {
    poser(pleine, new Set(["taches.consulter"]));
    expect((await alertesDuCompte()).every((a) => a.href.startsWith("/taches"))).toBe(true);
  });
});

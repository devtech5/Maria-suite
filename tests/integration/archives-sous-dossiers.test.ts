import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { archiverPour, creerDossierPour, deposerPreuveBonPour, renommerDossierPour, supprimerDossierPour } from "@/modules/archives/creation";
import { dossiersVisibles } from "@/modules/archives/requetes";
import { creerCompteDans, decaisserBonPour, deciderBonDans, demanderBonDans } from "@/modules/tresorerie/creation";
import { enregistrerMouvementDans } from "@/modules/tresorerie/creation-mouvements";
import { relancerPreuvesPour } from "@/modules/tresorerie/rappels-preuves";
import { bonsPourArchives } from "@/modules/tresorerie/requetes";
import { bonsCaisse } from "@/modules/tresorerie/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

process.env.STOCKAGE_LOCAL = mkdtempSync(join(tmpdir(), "maria-sous-dossiers-"));

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let admin: string;
let comptable: string;
let collaborateur: string;
let caisse: string;

async function membre(nom: string): Promise<string> {
  const id = newId();
  await db.insert(users).values({ id, fullName: nom, email: `${id}@exemple.test` });
  const roleId = newId();
  await db.insert(roles).values({ id: roleId, organizationId: org, key: `r-${roleId}`, name: "Membre" });
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId: id, roleId, status: "actif" });
  return id;
}

const recu = () => ({ nom: "recu.jpg", typeMime: "image/jpeg", contenu: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).buffer as ArrayBuffer });
const voit = async (qui: string, id: string) => (await dossiersVisibles(org, qui, false)).some((d) => d.id === id);

async function bonDecaisse(): Promise<string> {
  const { id } = await db.transaction((tx) =>
    demanderBonDans(tx, org, { caisseId: caisse, nature: "fournitures", montant: 12_500, beneficiaire: "Librairie de France", motif: "Ramettes de papier" }, collaborateur),
  );
  await db.transaction((tx) => deciderBonDans(tx, org, id, { approuve: true }, { userId: admin, estProprietaire: false }));
  await decaisserBonPour(org, id, null, admin);
  return id;
}

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: admin } = await semerEntreprise(db));
  comptable = await membre("Kouakou Akissi Florence");
  collaborateur = await membre("Kouablé Lou Tinan");
  ({ id: caisse } = await db.transaction((tx) => creerCompteDans(tx, org, { nom: "Caisse siège", nature: "caisse", compte: "571", seuilAlerte: 0 }, admin)));
  await db.transaction((tx) =>
    enregistrerMouvementDans(tx, org, { compteId: caisse, nature: "apport", montant: 500_000, date: new Date().toISOString().slice(0, 10) }, admin),
  );
});
afterAll(async () => fermer());

describe("sous-dossiers des dossiers partagés", () => {
  it("un sous-dossier « comme le parent » est vu par ceux qui voient le parent, et d'eux seuls", async () => {
    const { id: compta } = await creerDossierPour(org, admin, { nom: "COMPTABILITE", visibilite: "selection", depotOuvert: true, membres: [comptable] });
    const { id: releves } = await creerDossierPour(org, admin, {
      nom: "Relevés bancaires",
      parentId: compta,
      visibilite: "selection",
      visibiliteHeritee: true,
      depotOuvert: true,
      membres: [],
    });
    expect(await voit(comptable, releves)).toBe(true);
    expect(await voit(collaborateur, releves)).toBe(false);

    const vue = (await dossiersVisibles(org, comptable, false)).find((d) => d.id === releves)!;
    expect(vue).toMatchObject({ parentId: compta, chemin: "COMPTABILITE › Relevés bancaires", visibiliteHeritee: true, peutDeposer: true });
    expect((await dossiersVisibles(org, comptable, false)).find((d) => d.id === compta)?.sousDossiers).toBe(1);
    await archiverPour(org, comptable, { dossierId: releves, fichiers: [recu()] });
  });

  it("un sous-dossier ouvert à tous reste fermé à qui ne voit pas son parent", async () => {
    const { id: rh } = await creerDossierPour(org, admin, { nom: "RH", visibilite: "selection", depotOuvert: false, membres: [comptable] });
    const { id: notes } = await creerDossierPour(org, admin, { nom: "Notes", parentId: rh, visibilite: "tous", depotOuvert: true, membres: [] });
    expect(await voit(comptable, notes)).toBe(true);
    expect(await voit(collaborateur, notes)).toBe(false);
    await expect(archiverPour(org, collaborateur, { dossierId: notes, fichiers: [recu()] })).rejects.toThrow(/n'accepte pas/);
  });

  it("le même nom peut exister sous deux parents, pas deux fois sous le même", async () => {
    const { id: a } = await creerDossierPour(org, admin, { nom: "Chantier A", visibilite: "tous", depotOuvert: false, membres: [] });
    const { id: b } = await creerDossierPour(org, admin, { nom: "Chantier B", visibilite: "tous", depotOuvert: false, membres: [] });
    await creerDossierPour(org, admin, { nom: "Plans", parentId: a, visibilite: "tous", depotOuvert: false, membres: [] });
    await creerDossierPour(org, admin, { nom: "Plans", parentId: b, visibilite: "tous", depotOuvert: false, membres: [] });
    await expect(creerDossierPour(org, admin, { nom: "Plans", parentId: a, visibilite: "tous", depotOuvert: false, membres: [] })).rejects.toThrow(/existe déjà/);
  });

  it("renomme un sous-dossier sans toucher à ses accès, jamais sous le nom d'un frère", async () => {
    const { id: parent } = await creerDossierPour(org, admin, { nom: "Direction", visibilite: "selection", depotOuvert: false, membres: [comptable] });
    const { id: pv } = await creerDossierPour(org, admin, { nom: "PV", parentId: parent, visibiliteHeritee: true, visibilite: "tous", depotOuvert: false, membres: [] });
    await creerDossierPour(org, admin, { nom: "Courriers", parentId: parent, visibiliteHeritee: true, visibilite: "tous", depotOuvert: false, membres: [] });

    expect(await renommerDossierPour(org, admin, pv, { nom: "Procès-verbaux", description: "Réunions de direction" })).toEqual({ avant: "PV", apres: "Procès-verbaux" });
    const vue = (await dossiersVisibles(org, comptable, false)).find((d) => d.id === pv)!;
    expect(vue).toMatchObject({ nom: "Procès-verbaux", description: "Réunions de direction", chemin: "Direction › Procès-verbaux", visibiliteHeritee: true });
    expect(await voit(collaborateur, pv)).toBe(false);

    await expect(renommerDossierPour(org, admin, pv, { nom: "Courriers" })).rejects.toThrow(/existe déjà/);
  });

  it("un dossier qui a des sous-dossiers ne se supprime pas ; la profondeur est bornée", async () => {
    let parent = (await creerDossierPour(org, admin, { nom: "Niveau 1", visibilite: "tous", depotOuvert: false, membres: [] })).id;
    const racine = parent;
    for (const n of [2, 3, 4]) {
      parent = (await creerDossierPour(org, admin, { nom: `Niveau ${n}`, parentId: parent, visibiliteHeritee: true, visibilite: "tous", depotOuvert: false, membres: [] })).id;
    }
    await expect(creerDossierPour(org, admin, { nom: "Niveau 5", parentId: parent, visibilite: "tous", depotOuvert: false, membres: [] })).rejects.toThrow(/niveaux/);
    await expect(supprimerDossierPour(org, admin, racine)).rejects.toThrow(/sous-dossiers/);
    expect((await supprimerDossierPour(org, admin, parent)).nom).toBe("Niveau 4");
  });
});

describe("bons de caisse et leurs preuves dans les Archives", () => {
  let dossierBons: string;
  let dossierPreuves: string;

  beforeAll(async () => {
    const { id: compta } = await creerDossierPour(org, admin, { nom: "COMPTA BONS", visibilite: "selection", depotOuvert: true, membres: [comptable] });
    dossierBons = (await creerDossierPour(org, admin, { nom: "BON DE CAISSE", parentId: compta, contenu: "bons_caisse", visibiliteHeritee: true, visibilite: "tous", depotOuvert: false, membres: [] })).id;
    dossierPreuves = (
      await creerDossierPour(org, admin, { nom: "FACTURES ET RECUS", parentId: compta, contenu: "preuves_bons_caisse", visibiliteHeritee: true, visibilite: "tous", depotOuvert: false, membres: [] })
    ).id;
  });

  it("un seul dossier automatique de chaque sorte, et on n'y dépose rien à la main", async () => {
    await expect(creerDossierPour(org, admin, { nom: "Autres bons", contenu: "bons_caisse", visibilite: "tous", depotOuvert: false, membres: [] })).rejects.toThrow(/existe déjà/);
    await expect(archiverPour(org, admin, { dossierId: dossierBons, fichiers: [recu()] }, true)).rejects.toThrow(/tout seul/);
    await expect(archiverPour(org, admin, { dossierId: dossierPreuves, fichiers: [recu()] }, true)).rejects.toThrow(/choisissez le bon/);
    await expect(creerDossierPour(org, admin, { nom: "Sous", parentId: dossierBons, visibilite: "tous", depotOuvert: false, membres: [] })).rejects.toThrow(/tout seul/);
  });

  it("le dossier des bons les réunit d'eux-mêmes ; le décaissé sans preuve est signalé puis justifié par son demandeur", async () => {
    const bon = await bonDecaisse();
    const vues = await dossiersVisibles(org, comptable, false);
    expect(vues.find((d) => d.id === dossierBons)!.bons).toBeGreaterThanOrEqual(1);
    expect(vues.find((d) => d.id === dossierPreuves)!.bons).toBe(1);
    expect((await bonsPourArchives(org, { decaissesSeulement: true })).find((b) => b.id === bon)).toMatchObject({ preuveAttendue: true, preuves: 0 });

    // Un autre que le demandeur, sans droit de caisse, ne dépose pas.
    await expect(deposerPreuveBonPour(org, comptable, bon, [recu()], { caisse: false })).rejects.toThrow(/introuvable/);

    const r = await deposerPreuveBonPour(org, collaborateur, bon, [recu()], { caisse: false });
    expect(r).toMatchObject({ bon: expect.stringMatching(/./), dossier: "FACTURES ET RECUS" });
    expect((await bonsPourArchives(org, { decaissesSeulement: true })).find((b) => b.id === bon)).toMatchObject({ preuveAttendue: false, preuves: 1 });
    expect((await dossiersVisibles(org, comptable, false)).find((d) => d.id === dossierPreuves)).toMatchObject({ bons: 0, archives: 1 });
  });

  it("refuse la preuve d'un bon pas encore décaissé", async () => {
    const { id } = await db.transaction((tx) =>
      demanderBonDans(tx, org, { caisseId: caisse, nature: "transport", montant: 3_000, beneficiaire: "Koffi Jean", motif: "Course" }, collaborateur),
    );
    await expect(deposerPreuveBonPour(org, collaborateur, id, [recu()], { caisse: false })).rejects.toThrow(/pas décaissé/);
  });

  it("relance le demandeur d'un bon décaissé depuis deux jours sans preuve, une fois par période", async () => {
    const bon = await bonDecaisse();
    expect(await relancerPreuvesPour(org)).toBe(0);
    await db.update(bonsCaisse).set({ decaisseLe: sql`now() - interval '3 days'` }).where(eq(bonsCaisse.id, bon));
    expect(await relancerPreuvesPour(org)).toBe(1);
    expect(await relancerPreuvesPour(org)).toBe(0);
  });
});

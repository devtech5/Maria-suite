import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { piecesCommerciales, postesDqe, projets } from "@/db/schema";
import { newId } from "@/lib/ids";
import {
  ajouterPostePour,
  basculerOuvragePour,
  collerPostesPour,
  dqeDe,
  enregistrerOuvragePour,
  listerOuvrages,
  modifierPostePour,
  preparerDevisDepuisDqePour,
  supprimerPostePour,
} from "@/modules/projets/dqe";
import { enregistrerConditionsPour } from "@/modules/projets/situations";
import { CONDITIONS_DEFAUT } from "@/modules/projets/situations-regles";
import { creerTiersDans } from "@/modules/tiers/creation";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let autreOrg: string;
let user: string;
let projet: string;
let projetSansClient: string;
let projetAnnule: string;

const beton = {
  code: "go-010",
  lot: "gros_oeuvre",
  designation: "Béton armé dosé à 350 kg pour poteaux",
  unite: "m3",
  materiaux: 60_000,
  mainOeuvre: 15_000,
  materiel: 5_000,
  coefficientBp: 13_000,
  prixUnitaire: 104_000,
};

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ organizationId: autreOrg } = await semerEntreprise(db, "Autre entreprise"));
  const { id: client } = await db.transaction((tx) => creerTiersDans(tx, org, { nom: "SCI Horizon", estClient: true }, user));
  projet = newId();
  projetSansClient = newId();
  projetAnnule = newId();
  await db.insert(projets).values([
    { id: projet, organizationId: org, code: "CH-020", nom: "Villa R+1 Cocody", clientId: client, statut: "en_cours" },
    { id: projetSansClient, organizationId: org, code: "CH-021", nom: "Magasin", statut: "en_cours" },
    { id: projetAnnule, organizationId: org, code: "CH-022", nom: "Abandonné", statut: "annule" },
  ]);
});
afterAll(async () => fermer());

describe("bibliothèque d'ouvrages et DQE sur une vraie base", () => {
  let ouvrage: string;

  it("enregistre un ouvrage, code en capitales, unique dans l'entreprise", async () => {
    ({ id: ouvrage } = await enregistrerOuvragePour(org, user, null, beton));
    const [o] = await listerOuvrages(org);
    expect(o).toMatchObject({ code: "GO-010", prixUnitaire: 104_000, actif: true });
    await expect(enregistrerOuvragePour(org, user, null, { ...beton, designation: "Autre béton" })).rejects.toThrow(/déjà pris/);
    // Une autre entreprise a sa propre bibliothèque.
    await enregistrerOuvragePour(autreOrg, user, null, beton);
    expect(await listerOuvrages(org)).toHaveLength(1);
  });

  it("ajoute un poste depuis l'ouvrage en recopiant prix et déboursé", async () => {
    await ajouterPostePour(org, user, projet, { source: "ouvrage", ouvrageId: ouvrage, quantiteMilliemes: 12_500 });
    const dqe = await dqeDe(org, projet);
    expect(dqe.postes).toHaveLength(1);
    expect(dqe.postes[0]).toMatchObject({ code: "GO-010", prixUnitaire: 104_000, debourseUnitaire: 80_000, unite: "m3" });
    expect(dqe.totalHt).toBe(1_300_000);
    expect(dqe.tauxTvaBp).toBe(1_800);
    expect(dqe.totalTtc).toBe(1_534_000);
    expect(dqe.debourse).toBe(1_000_000);
  });

  it("garde sa copie quand la bibliothèque change", async () => {
    await enregistrerOuvragePour(org, user, ouvrage, { ...beton, prixUnitaire: 110_000 });
    const dqe = await dqeDe(org, projet);
    expect(dqe.postes[0].prixUnitaire).toBe(104_000);
  });

  it("ne propose plus un ouvrage désactivé", async () => {
    await basculerOuvragePour(org, user, ouvrage, false);
    await expect(ajouterPostePour(org, user, projet, { source: "ouvrage", ouvrageId: ouvrage, quantiteMilliemes: 1_000 })).rejects.toThrow(/désactivé/);
    expect(await listerOuvrages(org, { actifsSeulement: true })).toHaveLength(0);
    await basculerOuvragePour(org, user, ouvrage, true);
  });

  it("refuse l'ouvrage d'une autre entreprise", async () => {
    const [etranger] = await listerOuvrages(autreOrg);
    await expect(ajouterPostePour(org, user, projet, { source: "ouvrage", ouvrageId: etranger.id, quantiteMilliemes: 1_000 })).rejects.toThrow(/introuvable/);
  });

  it("colle un lot depuis Excel, tout ou rien", async () => {
    await expect(collerPostesPour(org, user, projet, "terrassement", "Fouilles\tm3\t45,5\t3500\nLigne fautive\tbrouette\t1\t1")).rejects.toThrow(/Rien n'a été ajouté/);
    const { ajoutes } = await collerPostesPour(org, user, projet, "terrassement", "Fouilles en rigole\tm3\t45,5\t3 500\nRemblai\tm3\t20\t2 000");
    expect(ajoutes).toBe(2);
    const dqe = await dqeDe(org, projet);
    expect(dqe.lots.map((l) => l.lot)).toEqual(["terrassement", "gros_oeuvre"]);
    expect(dqe.lots[0].montant).toBe(159_250 + 40_000);
  });

  it("corrige un poste, le change de lot en fin de lot, puis le retire", async () => {
    const libre = await ajouterPostePour(org, user, projet, { source: "libre", lot: "divers", designation: "Nettoyage", unite: "ff", quantiteMilliemes: 1_000, prixUnitaire: 150_000 });
    await modifierPostePour(org, user, libre.id, { lot: "terrassement", designation: "Nettoyage de fin de chantier", unite: "ff", quantiteMilliemes: 1_000, prixUnitaire: 200_000, debourseUnitaire: 120_000 });
    const [l] = await db.select().from(postesDqe).where(eq(postesDqe.id, libre.id));
    expect(l).toMatchObject({ lot: "terrassement", rang: 3, prixUnitaire: 200_000, debourseUnitaire: 120_000 });
    await supprimerPostePour(org, user, libre.id);
    const dqe = await dqeDe(org, projet);
    expect(dqe.postes.find((p) => p.id === libre.id)).toBeUndefined();
  });

  it("prend la TVA des conditions du marché quand elles sont fixées", async () => {
    await enregistrerConditionsPour(org, user, projet, { montantMarcheHt: 2_000_000, ...CONDITIONS_DEFAUT, tauxTvaBp: 0 });
    const dqe = await dqeDe(org, projet);
    expect(dqe.tauxTvaBp).toBe(0);
    expect(dqe.totalTtc).toBe(dqe.totalHt);
  });

  it("prépare le devis client, une ligne par poste", async () => {
    const dqe = await dqeDe(org, projet);
    const devis = await preparerDevisDepuisDqePour(org, user, projet);
    const [p] = await db.select().from(piecesCommerciales).where(and(eq(piecesCommerciales.id, devis.id), eq(piecesCommerciales.organizationId, org)));
    expect(p).toMatchObject({ nature: "devis", projetId: projet, totalHt: dqe.totalHt });
    await expect(preparerDevisDepuisDqePour(org, user, projetSansClient)).rejects.toThrow(/aucun poste|client/);
  });

  it("fige le DQE d'un projet annulé", async () => {
    await expect(
      ajouterPostePour(org, user, projetAnnule, { source: "libre", lot: "divers", designation: "Poste", unite: "u", quantiteMilliemes: 1_000, prixUnitaire: 1_000 }),
    ).rejects.toThrow(/annulé/);
  });
});

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { auditLogs, projets, situationsTravaux } from "@/db/schema";
import { newId } from "@/lib/ids";
import {
  annulerSituationPour,
  conditionsDe,
  enregistrerConditionsPour,
  etablirSituationPour,
  listerSituations,
  situationDe,
} from "@/modules/projets/situations";
import { conditionsDefaut } from "@/modules/projets/situations-regles";
import { creerTiersDans } from "@/modules/tiers/creation";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let autreOrg: string;
let user: string;
let projet: string;
let projetAnnule: string;

const conditions = { montantMarcheHt: 120_000_000, ...conditionsDefaut(), avanceDemarrage: 12_000_000 };

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ organizationId: autreOrg } = await semerEntreprise(db, "Autre entreprise"));
  const { id: client } = await db.transaction((tx) => creerTiersDans(tx, org, { nom: "Mairie de Cocody", estClient: true }, user));
  projet = newId();
  projetAnnule = newId();
  await db.insert(projets).values([
    { id: projet, organizationId: org, code: "CH-010", nom: "Groupe scolaire", clientId: client, statut: "en_cours", prixVente: 120_000_000 },
    { id: projetAnnule, organizationId: org, code: "CH-011", nom: "Abandonné", statut: "annule" },
  ]);
});
afterAll(async () => fermer());

describe("situations de travaux sur une vraie base", () => {
  let premiere: string;
  let deuxieme: string;

  it("propose le prix de vente du projet et les valeurs décidées tant que rien n'est fixé", async () => {
    const etat = await conditionsDe(org, projet);
    expect(etat.conditions).toBeNull();
    expect(etat.figees).toBe(false);
    expect(etat.proposees).toEqual({ montantMarcheHt: 120_000_000, ...conditionsDefaut() });
  });

  it("refuse une situation sans conditions du marché", async () => {
    await expect(etablirSituationPour(org, user, { projetId: projet, cumulTravauxHt: 1_000, arreteeAu: "2026-12-01" })).rejects.toThrow(/conditions du marché/);
  });

  it("enregistre les conditions, puis les remplace tant qu'aucune situation n'est établie", async () => {
    await enregistrerConditionsPour(org, user, projet, { ...conditions, tauxRetenueBp: 1_000 });
    await enregistrerConditionsPour(org, user, projet, conditions);
    expect((await conditionsDe(org, projet)).conditions).toEqual(conditions);
    await expect(enregistrerConditionsPour(org, user, projet, { ...conditions, remboursementDebutBp: 9_000, remboursementFinBp: 1_000 })).rejects.toThrow(/remboursement/);
  });

  it("numérote, décompte et enchaîne les situations depuis le cumul enregistré", async () => {
    const r1 = await etablirSituationPour(org, user, { projetId: projet, cumulTravauxHt: 30_000_000, arreteeAu: "2026-11-30", observations: " Gros œuvre RDC " });
    premiere = r1.id;
    expect(r1.numero).toMatch(/^SIT-\d{4}-00001$/);
    expect(r1.rang).toBe(1);
    const r2 = await etablirSituationPour(org, user, { projetId: projet, cumulTravauxHt: 54_000_000, arreteeAu: "2026-12-31" });
    deuxieme = r2.id;
    expect(r2).toMatchObject({ rang: 2 });
    expect(r2.numero).toMatch(/-00002$/);

    const d = await situationDe(org, deuxieme);
    expect(d?.projet).toEqual({ code: "CH-010", nom: "Groupe scolaire", clientNom: "Mairie de Cocody" });
    // 24 M de travaux : TVA 4,32 M, retenue 1,2 M, avance 12 M × 24/120 = 2,4 M.
    expect(d?.decompte.periode).toEqual({ travauxHt: 24_000_000, tva: 4_320_000, retenue: 1_200_000, remboursementAvance: 2_400_000, netAPayer: 24_720_000 });
    expect(d?.netAPayer).toBe(24_720_000);
    expect(d?.decompte.avanceRestante).toBe(12_000_000 - 5_400_000);
    expect((await situationDe(org, premiere))?.observations).toBe("Gros œuvre RDC");
    expect((await conditionsDe(org, projet)).figees).toBe(true);
  });

  it("fige les conditions dès la première situation", async () => {
    await expect(enregistrerConditionsPour(org, user, projet, { ...conditions, tauxRetenueBp: 700 })).rejects.toThrow(/figées/);
  });

  it("refuse un cumul qui ne progresse pas, ou une date antérieure à la précédente", async () => {
    await expect(etablirSituationPour(org, user, { projetId: projet, cumulTravauxHt: 54_000_000, arreteeAu: "2027-01-31" })).rejects.toThrow(/dépasser/);
    await expect(etablirSituationPour(org, user, { projetId: projet, cumulTravauxHt: 60_000_000, arreteeAu: "2026-12-15" })).rejects.toThrow(/précède/);
    await expect(etablirSituationPour(org, user, { projetId: projet, cumulTravauxHt: 130_000_000, arreteeAu: "2027-01-31" })).rejects.toThrow(/avenant/);
  });

  it("n'annule que la dernière ; le numéro reste et le rang se libère", async () => {
    await expect(annulerSituationPour(org, user, premiere, "Erreur de métré")).rejects.toThrow(/dernière/);
    await expect(annulerSituationPour(org, user, deuxieme, "")).rejects.toThrow(/motif/);
    expect(await annulerSituationPour(org, user, deuxieme, "Erreur de métré")).toMatchObject({ numero: expect.stringMatching(/-00002$/) });
    await expect(annulerSituationPour(org, user, deuxieme, "Encore")).rejects.toThrow(/déjà annulée/);

    const r = await etablirSituationPour(org, user, { projetId: projet, cumulTravauxHt: 50_000_000, arreteeAu: "2026-12-31" });
    expect(r.rang).toBe(2);
    expect(r.numero).toMatch(/-00003$/);
    const liste = await listerSituations(org, projet);
    expect(liste.map((s) => [s.rang, s.annulee])).toEqual([
      [1, false],
      [2, true],
      [2, false],
    ]);
    expect(liste[2].avancementBp).toBe(4_166);

    const journal = await db.select({ action: auditLogs.action }).from(auditLogs).where(eq(auditLogs.organizationId, org));
    expect(journal.map((j) => j.action)).toContain("projet.situations.annuler");
  });

  it("solde le marché : la somme des situations retombe sur le marché", async () => {
    await etablirSituationPour(org, user, { projetId: projet, cumulTravauxHt: 120_000_000, arreteeAu: "2027-03-31" });
    const lignes = await db.select().from(situationsTravaux).where(eq(situationsTravaux.projetId, projet));
    const net = lignes.filter((l) => l.annuleeLe === null).reduce((s, l) => s + l.netAPayer, 0);
    // 120 M + TVA 21,6 M − retenue 6 M − avance 12 M.
    expect(net).toBe(123_600_000);
  });

  it("refuse un projet annulé et isole les entreprises", async () => {
    await expect(etablirSituationPour(org, user, { projetId: projetAnnule, cumulTravauxHt: 1_000, arreteeAu: "2026-12-01" })).rejects.toThrow(/annulé/);
    await expect(etablirSituationPour(autreOrg, user, { projetId: projet, cumulTravauxHt: 1_000, arreteeAu: "2027-04-01" })).rejects.toThrow(/introuvable/);
    expect(await situationDe(autreOrg, premiere)).toBeNull();
    expect(await listerSituations(autreOrg, projet)).toEqual([]);
    await expect(annulerSituationPour(autreOrg, user, premiere, "Intrusion")).rejects.toThrow(/introuvable/);
  });
});

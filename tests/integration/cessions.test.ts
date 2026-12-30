import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { actifs, comptesTresorerie } from "@/db/schema";
import { calculerFluxTresorerie } from "@/lib/comptabilite/flux";
import { newId } from "@/lib/ids";
import { enregistrerPlanDans, immobilisationsDe, passerDotationsDans } from "@/modules/comptabilite/amortissements";
import type { PlanAmortissement } from "@/modules/comptabilite/amortissements-regles";
import { annulerSortieDans, cessionsDe, encaisserVenteDans, sortirBienDans } from "@/modules/comptabilite/cessions";
import type { SaisieSortie } from "@/modules/comptabilite/cessions-regles";
import { enregistrerEcritureDans } from "@/modules/comptabilite/enregistrement";
import { donneesFlux, soldesAuJour } from "@/modules/comptabilite/requetes";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let planId: string;
const camion = newId();
const banque = newId();
const JOUR = "2026-12-30";
const PLAN: PlanAmortissement = { valeur: 9_000_000, valeurResiduelle: 0, miseEnService: "2025-07-01", dureeMois: 36, repriseExercice: null, cumulAnterieur: 0, sortieLe: null };
const VENTE: SaisieSortie = { motif: "vente", sortieLe: "2026-06-30", etat: "bon", acquereur: "Kouassi", precision: null, prixHt: 6_500_000, taxe: 0 };

const vendre = (s: Partial<SaisieSortie> = {}, compte: string | null = null, organisation = org) =>
  db.transaction((tx) => sortirBienDans(tx, organisation, planId, { ...VENTE, ...s }, compte ? { compteTresorerieId: compte } : null, JOUR, user));
const solde = async (compte: string, au = "2026-12-31") => (await soldesAuJour(org, au)).filter((s) => s.compte.startsWith(compte)).reduce((t, s) => t + s.debit - s.credit, 0);
const statut = async () => (await db.select({ s: actifs.statut }).from(actifs).where(eq(actifs.id, camion)))[0].s;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  await db.insert(actifs).values({ id: camion, organizationId: org, code: "VEH-001", designation: "Camion benne", type: "vehicule", statut: "entretien", valeurAcquisition: 9_000_000 });
  await db.insert(comptesTresorerie).values({ id: banque, organizationId: org, nom: "Banque", nature: "banque", compte: "5211" });
  await db.transaction((tx) => enregistrerPlanDans(tx, org, camion, "transport", PLAN, user));
  planId = (await immobilisationsDe(org, "2026"))[0].planId;
  await db.transaction((tx) =>
    enregistrerEcritureDans(
      tx,
      { journal: "OD", date: "2025-07-01", piece: "ACH-1", libelle: "Achat", lignes: [{ compte: "245", libelleCompte: "Transport", debit: 9_000_000, credit: 0 }, { compte: "5211", libelleCompte: "Banque", debit: 0, credit: 9_000_000 }] },
      { organizationId: org, userId: user, origine: "saisie", pieceId: null, exercice: "2025", dateIso: "2025-07-01" },
    ),
  );
});
afterAll(async () => fermer());

describe("vente d'un équipement", () => {
  it("attend les dotations des années passées, et reste dans son entreprise", async () => {
    await expect(vendre()).rejects.toThrow(/dotations de 2025/);
    await db.transaction((tx) => passerDotationsDans(tx, org, "2025", JOUR, user));
    const autre = await semerEntreprise(db, "Autre");
    await expect(vendre({}, null, autre.organizationId)).rejects.toThrow(/introuvable/);
  });

  it("sort le bien, constate le gain, puis encaisse", async () => {
    const r = await vendre();
    expect(r).toMatchObject({ numero: "CES-2026-00001", code: "VEH-001", resultat: 500_000 });
    expect(await statut()).toBe("cede");
    expect([await solde("245"), await solde("812"), await solde("822"), await solde("485")]).toEqual([0, 6_000_000, -6_500_000, 6_500_000]);
    await expect(vendre()).rejects.toThrow(/déjà sorti/);
    await expect(db.transaction((tx) => enregistrerPlanDans(tx, org, camion, "transport", PLAN, user))).rejects.toThrow(/CES-2026-00001/);
    await db.transaction((tx) => encaisserVenteDans(tx, org, r.id, { compteTresorerieId: banque, date: "2026-07-05" }, JOUR, user));
    expect([await solde("485"), await solde("5211")]).toEqual([0, -2_500_000]);
    await expect(db.transaction((tx) => encaisserVenteDans(tx, org, r.id, { compteTresorerieId: banque, date: "2026-07-05" }, JOUR, user))).rejects.toThrow(/déjà encaissée/);
  });

  it("s'annule sans rien laisser : comptes, parc et flux de trésorerie", async () => {
    const [c] = await cessionsDe(org);
    await db.transaction((tx) => annulerSortieDans(tx, org, c.id, "Vente tombée", user));
    expect([await solde("245"), await solde("2845"), await solde("812"), await solde("822"), await solde("485"), await solde("5211")]).toEqual([9_000_000, -1_500_000, 0, 0, 0, -9_000_000]);
    expect(await statut()).toBe("entretien");
    const f = calculerFluxTresorerie(await donneesFlux(org, "2026"));
    expect(f.ecart).toBe(0);
    expect(f.lignes.every((l) => l.montant === 0 || l.libelle.includes("résorerie"))).toBe(true);
  });

  it("la dotation de l'année de sortie solde l'usure, et les flux restent justes", async () => {
    const r = await vendre({ sortieLe: "2026-12-30", prixHt: 4_000_000 }, banque);
    // 30 jours par mois : le 30 décembre vaut l'année entière.
    expect(r).toMatchObject({ numero: "CES-2026-00002", resultat: -500_000 });
    await db.transaction((tx) => passerDotationsDans(tx, org, "2026", "2027-01-05", user));
    expect(await solde("2845")).toBe(0);
    expect(calculerFluxTresorerie(await donneesFlux(org, "2026")).ecart).toBe(0);
    await expect(db.transaction((tx) => annulerSortieDans(tx, org, r.id, "Erreur", user))).rejects.toThrow(/dotations de 2026/);
  });
});

describe("mise au rebut d'un bien tout amorti", () => {
  it("ne touche que le bilan, sans fausser les acquisitions des flux", async () => {
    const vieux = newId();
    await db.insert(actifs).values({ id: vieux, organizationId: org, code: "INF-001", designation: "Ordinateur", type: "informatique", valeurAcquisition: 600_000 });
    await db.transaction((tx) => enregistrerPlanDans(tx, org, vieux, "informatique", { ...PLAN, valeur: 600_000, miseEnService: "2020-01-01", repriseExercice: "2026", cumulAnterieur: 600_000 }, user));
    await db.transaction((tx) =>
      enregistrerEcritureDans(
        tx,
        { journal: "OD", date: "2025-12-31", piece: "REP-1", libelle: "Reprise", lignes: [{ compte: "2442", libelleCompte: "Informatique", debit: 600_000, credit: 0 }, { compte: "28442", libelleCompte: "Amortissements", debit: 0, credit: 600_000 }] },
        { organizationId: org, userId: user, origine: "saisie", pieceId: null, exercice: "2025", dateIso: "2025-12-31" },
      ),
    );
    const id = (await immobilisationsDe(org, "2026")).find((b) => b.code === "INF-001")!.planId;
    const avant = calculerFluxTresorerie(await donneesFlux(org, "2026"));
    const r = await db.transaction((tx) => sortirBienDans(tx, org, id, { ...VENTE, motif: "rebut", acquereur: null, precision: "Écran cassé", prixHt: 0 }, null, JOUR, user));
    expect(r.resultat).toBe(0);
    expect([await solde("2442"), await solde("28442")]).toEqual([0, 0]);
    expect(calculerFluxTresorerie(await donneesFlux(org, "2026"))).toEqual(avant);
  });
});

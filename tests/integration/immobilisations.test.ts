import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { actifs, ecritures, impotsBenefices, tiers } from "@/db/schema";
import { newId } from "@/lib/ids";
import { actifsSansPlan, annulerDotationsDans, dotationsPassees, ecartsImmobilisations, enregistrerPlanDans, immobilisationsDe, passerDotationsDans } from "@/modules/comptabilite/amortissements";
import type { PlanAmortissement } from "@/modules/comptabilite/amortissements-regles";
import { soldesAuJour } from "@/modules/comptabilite/requetes";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
const camion = newId();
const duClient = newId();
const PLAN: PlanAmortissement = { valeur: 9_000_000, valeurResiduelle: 0, miseEnService: "2025-07-01", dureeMois: 36, repriseExercice: null, cumulAnterieur: 0, sortieLe: null };

const planifier = (plan: PlanAmortissement, actif = camion, organisation = org) => db.transaction((tx) => enregistrerPlanDans(tx, organisation, actif, "transport", plan, user));
const doter = (exercice: string) => db.transaction((tx) => passerDotationsDans(tx, org, exercice, "2027-02-01", user));
const annuler = (exercice: string) => db.transaction((tx) => annulerDotationsDans(tx, org, exercice, user));
const solde = async (compte: string) => (await soldesAuJour(org, "2026-12-31")).filter((s) => s.compte === compte).reduce((t, s) => t + s.debit - s.credit, 0);

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  const client = newId();
  await db.insert(tiers).values({ id: client, organizationId: org, code: "C-1", nom: "Client" });
  await db.insert(actifs).values([
    { id: camion, organizationId: org, code: "VEH-001", designation: "Camion benne", type: "vehicule", dateAcquisition: "2025-07-01", valeurAcquisition: 9_000_000 },
    { id: duClient, organizationId: org, code: "VEH-002", designation: "Voiture confiée", type: "vehicule", proprietaireId: client },
  ]);
});
afterAll(async () => fermer());

describe("immobilisations", () => {
  it("propose les biens de l'entreprise, jamais ceux d'un client", async () => {
    expect((await actifsSansPlan(org)).map((a) => [a.code, a.categorie])).toEqual([["VEH-001", "transport"]]);
    await expect(planifier(PLAN, duClient)).rejects.toThrow(/client/);
    const autre = await semerEntreprise(db, "Autre");
    await expect(planifier(PLAN, camion, autre.organizationId)).rejects.toThrow(/introuvable/);
  });

  it("signale un bien absent des comptes d'immobilisation", async () => {
    await planifier(PLAN);
    const biens = await immobilisationsDe(org, "2026");
    expect(biens[0]).toMatchObject({ dotation: 3_000_000, cumul: 4_500_000, valeurNette: 4_500_000 });
    expect(await ecartsImmobilisations(org, "2026", biens)).toEqual([{ compte: "245", libelle: "Matériel de transport", plans: 9_000_000, comptabilite: 0 }]);
  });

  it("passe une écriture par exercice, une seule fois, et pas avant sa fin", async () => {
    await doter("2025");
    const r = await doter("2026");
    expect(r.montant).toBe(3_000_000);
    expect(await solde("2845")).toBe(-4_500_000);
    await expect(doter("2026")).rejects.toThrow(/déjà passées/);
    await expect(doter("2027")).rejects.toThrow(/terminé/);
    const [e] = await db.select().from(ecritures).where(and(eq(ecritures.organizationId, org), eq(ecritures.numero, r.ecriture)));
    expect(e).toMatchObject({ dateEcriture: "2026-12-31", origine: "amortissement", pieceNumero: "AMO-2026" });
  });

  it("fige le plan une fois doté, sauf une sortie postérieure", async () => {
    await expect(planifier({ ...PLAN, dureeMois: 60 })).rejects.toThrow(/annulez/);
    await expect(planifier({ ...PLAN, sortieLe: "2026-06-30" })).rejects.toThrow(/annulez/);
    await planifier({ ...PLAN, sortieLe: "2027-03-31" });
    expect((await immobilisationsDe(org, "2027"))[0].dotation).toBe(750_000);
    await planifier(PLAN);
  });

  it("s'annule et se repasse sous une nouvelle pièce, sans fausser les soldes", async () => {
    await annuler("2026");
    expect(await solde("2845")).toBe(-1_500_000);
    await doter("2026");
    expect(await solde("2845")).toBe(-4_500_000);
    expect(await dotationsPassees(org)).toMatchObject([{ exercice: "2026", montant: 3_000_000 }, { exercice: "2025", montant: 1_500_000 }]);
    // Annuler puis repasser encore : la contrepassation ne heurte pas la première.
    await annuler("2026");
    await doter("2026");
  });

  it("refuse après l'impôt constaté sur l'exercice", async () => {
    await db.insert(impotsBenefices).values({
      organizationId: org, exercice: "2026", resultatComptable: 0, reintegrations: 0, deductions: 0, resultatFiscal: 0, chiffreAffaires: 0, impotTheorique: 0, imf: 0, impotDu: 0, regleAppliquee: {}, constateParUserId: user,
    } as never);
    await expect(annuler("2026")).rejects.toThrow(/impôt/);
  });
});

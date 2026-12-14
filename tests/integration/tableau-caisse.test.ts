import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { creerSalariePour } from "@/modules/personnes/creation";
import { supprimerAvanceDans } from "@/modules/tresorerie/correction-avances";
import { creerCompteDans, regulariserAvanceDans, remettreAvanceDans, soldeDuCompte } from "@/modules/tresorerie/creation";
import { enregistrerMouvementDans } from "@/modules/tresorerie/creation-mouvements";
import { tableauDeCaisse } from "@/modules/tresorerie/mouvements";
import { avanceTresorerie } from "@/modules/tresorerie/requetes";
import { releveCompte } from "@/modules/tresorerie/requetes-mouvements";
import { avancesTresorerie } from "@/modules/tresorerie/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let caisse: string;
let awa: string;

const aujourdhui = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ id: caisse } = await db.transaction((tx) => creerCompteDans(tx, org, { nom: "Caisse siège", nature: "caisse", compte: "571", seuilAlerte: 0 }, user)));
  await db.transaction((tx) => enregistrerMouvementDans(tx, org, { compteId: caisse, nature: "apport", montant: 300_000, date: aujourdhui }, user));
  ({ id: awa } = await creerSalariePour(org, { nom: "Awa Koné", poste: "Comptable", debut: "2025-01-06", salaireBase: 300_000 }, user));
});
afterAll(async () => fermer());

const idDe = async (numero: string) => (await db.select().from(avancesTresorerie).where(eq(avancesTresorerie.numero, numero)))[0].id;

describe("aperçu d'une avance et tableau de caisse", () => {
  it("lit une avance seule, avec ses régularisations et son reste ; pas une avance à la corbeille", async () => {
    const id = await idDe((await db.transaction((tx) => remettreAvanceDans(tx, org, { caisseId: caisse, fiche: { employeId: awa }, montant: 80_000, motif: "Mission Bouaké" }, user))).numero);
    await db.transaction((tx) => regulariserAvanceDans(tx, org, id, { type: "justification", montant: 30_000, nature: "carburant" }, user));
    await db.transaction((tx) => regulariserAvanceDans(tx, org, id, { type: "remboursement", montant: 5_000, caisseId: caisse }, user));

    const a = await avanceTresorerie(org, id);
    expect(a).toMatchObject({ id, beneficiaire: "Awa Koné", montant: 80_000, reste: 45_000, statut: "ouverte", caisse: "Caisse siège" });
    expect(a!.regularisations.map((r) => [r.type, r.montant])).toEqual([
      ["justification", 30_000],
      ["remboursement", 5_000],
    ]);
    expect(await avanceTresorerie(org, "00000000-0000-7000-8000-000000000000")).toBeNull();

    await db.transaction((tx) => supprimerAvanceDans(tx, org, id, user));
    expect(await avanceTresorerie(org, id)).toBeNull();
  });

  it("le tableau du jour retombe sur le solde de la caisse", async () => {
    const releve = await releveCompte(org, caisse, aujourdhui, aujourdhui);
    expect(releve).not.toBeNull();
    const jours = tableauDeCaisse(releve!.ouverture, releve!.lignes);
    expect(jours).toHaveLength(1);
    expect(jours[0].soldeVeille).toBe(0);
    expect(jours[0].entrees).toBe(releve!.entrees);
    expect(jours[0].sorties).toBe(releve!.sorties);
    expect(jours[0].solde).toBe(await soldeDuCompte(db, org, "571"));
    // Apport, remise, remboursement, puis leurs contre-passations à la suppression.
    expect(jours[0].solde).toBe(300_000);
  });
});

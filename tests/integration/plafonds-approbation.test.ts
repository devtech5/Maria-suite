import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { bonsCommandeInterne, memberships, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { modifierDepenseDans } from "@/modules/projets/correction-depenses";
import { approuverDepenseDans, demanderDepenseDans } from "@/modules/projets/creation";
import { depenses } from "@/modules/projets/schema";
import { modifierBonDans } from "@/modules/tresorerie/correction-bons";
import { creerCompteDans, deciderBonDans, demanderBonDans } from "@/modules/tresorerie/creation";
import { deciderCommandeInterneDans } from "@/modules/tresorerie/creation-commandes-internes";
import { fixerPlafondsPour, plafondsParRole } from "@/modules/tresorerie/plafonds";
import { bonsCaisse } from "@/modules/tresorerie/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let proprietaire: string;
let caisse: string;
const gerant = newId();
const role = newId();
const PLAFOND = 100_000;

const BON = { nature: "carburant" as const, beneficiaire: "Kadio Pierre", motif: "Gasoil du camion" };
const parGerant = { userId: gerant, estProprietaire: false };
const demanderDepense = async (montant: number) =>
  (await db.transaction((tx) => demanderDepenseDans(tx, org, { objet: "Ciment", categorie: "materiaux", montant }, proprietaire))).id;
const demanderBon = async (montant: number) => (await db.transaction((tx) => demanderBonDans(tx, org, { ...BON, caisseId: caisse, montant }, proprietaire))).id;
const statutDepense = async (id: string) => (await db.select().from(depenses).where(eq(depenses.id, id)))[0].statut;
const statutBon = async (id: string) => (await db.select().from(bonsCaisse).where(eq(bonsCaisse.id, id)))[0].statut;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: proprietaire } = await semerEntreprise(db));
  await db.insert(users).values({ id: gerant, email: "gerant@exemple.test", fullName: "Gérant" });
  await db.insert(roles).values({ id: role, organizationId: org, key: "gerant", name: "Gérant" });
  await db.insert(memberships).values({ organizationId: org, userId: gerant, roleId: role, status: "actif" });
  ({ id: caisse } = await db.transaction((tx) => creerCompteDans(tx, org, { nom: "Caisse", nature: "caisse", compte: "571", seuilAlerte: 0 }, proprietaire)));
});
afterAll(async () => fermer());

describe("pouvoirs de dépense", () => {
  it("n'encadrent rien tant qu'aucun plafond n'est fixé", async () => {
    const id = await demanderDepense(900_000);
    await db.transaction((tx) => approuverDepenseDans(tx, org, id, parGerant));
    expect(await statutDepense(id)).toBe("approuvee");
  });

  it("arrêtent l'approbation au-delà du plafond, pas au plafond, et jamais le refus", async () => {
    await fixerPlafondsPour(org, proprietaire, new Map([[role, PLAFOND]]));
    const [auPlafond, auDela] = [await demanderDepense(PLAFOND), await demanderDepense(PLAFOND + 1)];
    await db.transaction((tx) => approuverDepenseDans(tx, org, auPlafond, parGerant));
    await expect(db.transaction((tx) => approuverDepenseDans(tx, org, auDela, parGerant))).rejects.toThrow(/pouvoir de dépense/);
    expect(await statutDepense(auDela)).toBe("demandee");
    await db.transaction((tx) => approuverDepenseDans(tx, org, auDela, { userId: proprietaire, estProprietaire: true }));

    const bon = await demanderBon(PLAFOND + 1);
    await expect(db.transaction((tx) => deciderBonDans(tx, org, bon, { approuve: true }, parGerant))).rejects.toThrow(/pouvoir de dépense/);
    await db.transaction((tx) => deciderBonDans(tx, org, bon, { approuve: false, motif: "Trop cher" }, parGerant));
    expect(await statutBon(bon)).toBe("rejete");
  });

  it("valent pour les bons de commande internes", async () => {
    const id = newId();
    await db.insert(bonsCommandeInterne).values({
      id, organizationId: org, numero: "BCI-1", objet: "Fournitures", beneficiaire: "Kadio Pierre", lignes: [], total: PLAFOND * 2, demandeParUserId: proprietaire,
    });
    await expect(db.transaction((tx) => deciderCommandeInterneDans(tx, org, id, { approuve: true }, parGerant))).rejects.toThrow(/pouvoir de dépense/);
  });

  it("ne se contournent pas en augmentant un montant déjà approuvé", async () => {
    const bon = await demanderBon(50_000);
    await db.transaction((tx) => deciderBonDans(tx, org, bon, { approuve: true }, parGerant));
    await db.transaction((tx) => modifierBonDans(tx, org, bon, { ...BON, caisseId: caisse, montant: 400_000 }, { ...parGerant, approuve: true }));
    expect(await statutBon(bon)).toBe("demande");

    const id = await demanderDepense(50_000);
    await db.transaction((tx) => approuverDepenseDans(tx, org, id, parGerant));
    const r = await db.transaction((tx) =>
      modifierDepenseDans(tx, org, id, { projetId: null, objet: "Ciment", categorie: "materiaux", fournisseurId: null, fournisseurLibelle: null, montant: 400_000, tauxTva: 0 }, { ...parGerant, approuve: true, administre: true }),
    );
    expect(r.approbationRetiree).toBe(true);
  });

  it("se lèvent, et refusent le rôle d'une autre entreprise", async () => {
    await fixerPlafondsPour(org, proprietaire, new Map([[role, null]]));
    expect((await plafondsParRole(org)).size).toBe(0);
    const autre = await semerEntreprise(db, "Autre");
    await expect(fixerPlafondsPour(autre.organizationId, autre.userId, new Map([[role, 1]]))).rejects.toThrow(/introuvable/);
  });
});

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { creerTiersDans } from "@/modules/tiers/creation";
import { tiers } from "@/modules/tiers/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
});
afterAll(async () => fermer());

describe("type de partenaire", () => {
  it("une fiche sans informations (ancienne) reste valide, une banque garde son code SWIFT", async () => {
    const { id: ancien } = await db.transaction((tx) => creerTiersDans(tx, org, { nom: "Client d'avant" }));
    const { id: banque } = await db.transaction((tx) =>
      creerTiersDans(tx, org, { nom: "SGCI", nature: "banque", estClient: false, estFournisseur: true, informations: { codeBanque: "CI042", swift: "SGCICIAB" } }),
    );
    const { id: etat } = await db.transaction((tx) => creerTiersDans(tx, org, { nom: "SODECI", nature: "entreprise_publique" }));

    const [a] = await db.select().from(tiers).where(eq(tiers.id, ancien));
    expect(a.nature).toBe("entreprise");
    expect(a.informations).toEqual({});

    const [b] = await db.select().from(tiers).where(eq(tiers.id, banque));
    expect(b.nature).toBe("banque");
    expect(b.informations).toEqual({ codeBanque: "CI042", swift: "SGCICIAB" });

    const [e] = await db.select().from(tiers).where(eq(tiers.id, etat));
    expect(e.nature).toBe("entreprise_publique");
  });
});

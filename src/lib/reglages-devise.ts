import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";

/**
 * Montants déjà enregistrés, toutes origines : au premier, la devise se fige.
 * Les lignes effacées comptent aussi, leur trace reste lisible.
 */
export async function compterMontants(organizationId: string): Promise<number> {
  const [l] = (await db.execute<{ n: number }>(sql`
    select (
      (select count(*) from ecritures where organization_id = ${organizationId})
      + (select count(*) from pieces_commerciales where organization_id = ${organizationId})
      + (select count(*) from mouvements_tresorerie where organization_id = ${organizationId})
      + (select count(*) from bons_caisse where organization_id = ${organizationId})
      + (select count(*) from commandes_achat where organization_id = ${organizationId})
      + (select count(*) from factures_fournisseur where organization_id = ${organizationId})
      + (select count(*) from depenses where organization_id = ${organizationId})
      + (select count(*) from bulletins_paie where organization_id = ${organizationId})
      + (select count(*) from projets where organization_id = ${organizationId})
      + (select count(*) from articles where organization_id = ${organizationId})
    )::int as n`)) as unknown as { n: number }[];
  return Number(l?.n ?? 0);
}

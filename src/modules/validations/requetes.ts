import "server-only";

import { sql, type SQL } from "drizzle-orm";

import { db } from "@/db";

import type { CategorieValidation, CompteCategorie } from "./regles";

export interface DemandeEnAttente {
  id: string;
  numero: string;
  libelle: string;
  montant: number | null;
  creeLe: string;
}

export interface EtatCategorie extends CompteCategorie {
  dernieres: DemandeEnAttente[];
}

/** `statut in (...)`, ou faux pour une liste vide : une catégorie sans rejet n'en compte aucun. */
function statutParmi(statuts: readonly string[]): SQL {
  if (statuts.length === 0) return sql`false`;
  return sql`statut::text in (${sql.join(
    statuts.map((s) => sql`${s}`),
    sql`, `,
  )})`;
}

/**
 * Comptes et dernières demandes d'une catégorie.
 *
 * La table et les expressions viennent du catalogue (`regles.ts`), jamais
 * de la saisie. « Du mois » se lit sur `updated_at` : la dernière écriture
 * d'une demande décidée est sa décision.
 */
async function etatCategorie(organizationId: string, c: CategorieValidation, limite: number, fiches?: ReadonlySet<string>): Promise<EtatCategorie> {
  const table = sql.identifier(c.table);
  // Un supérieur sans le droit général ne compte que son équipe.
  const perimetre = fiches ? sql`and employee_id in (${sql.join([...fiches].map((f) => sql`${f}::uuid`), sql`, `)})` : sql``;
  const [comptes, dernieres] = await Promise.all([
    db.execute<{ en_attente: string; validees: string; rejetees: string }>(sql`
      select
        count(*) filter (where ${statutParmi(c.attente)}) as en_attente,
        count(*) filter (where ${statutParmi(c.validees)} and updated_at >= date_trunc('month', now())) as validees,
        count(*) filter (where ${statutParmi(c.rejetees)} and updated_at >= date_trunc('month', now())) as rejetees
      from ${table}
      where organization_id = ${organizationId}
        and deleted_at is null
        ${perimetre}
    `),
    db.execute<{ id: string; numero: string; libelle: string | null; montant: string | null; cree_le: string | Date }>(sql`
      select
        id,
        ${sql.raw(c.numero)} as numero,
        ${sql.raw(c.libelle)} as libelle,
        ${c.montant ? sql.raw(c.montant) : sql`null`} as montant,
        created_at as cree_le
      from ${table}
      where organization_id = ${organizationId}
        and deleted_at is null
        ${perimetre}
        and ${statutParmi(c.attente)}
      order by created_at
      limit ${limite}
    `),
  ]);
  const ligne = comptes[0];
  return {
    cle: c.cle,
    enAttente: Number(ligne?.en_attente ?? 0),
    valideesDuMois: Number(ligne?.validees ?? 0),
    rejeteesDuMois: Number(ligne?.rejetees ?? 0),
    dernieres: dernieres.map((d) => ({
      id: d.id,
      numero: String(d.numero ?? ""),
      libelle: d.libelle ?? "",
      montant: d.montant === null ? null : Number(d.montant),
      creeLe: (d.cree_le instanceof Date ? d.cree_le.toISOString() : String(d.cree_le)).slice(0, 10),
    })),
  };
}

/** L'état de chaque catégorie visible, avec ses plus anciennes demandes en attente. */
export async function etatValidations(
  organizationId: string,
  categories: readonly CategorieValidation[],
  limite = 4,
  /** Catégories à borner à une équipe (congés, permissions) : clé → fiches. */
  perimetres: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
): Promise<EtatCategorie[]> {
  return Promise.all(categories.map((c) => etatCategorie(organizationId, c, limite, perimetres.get(c.cle))));
}

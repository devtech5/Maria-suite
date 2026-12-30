import "server-only";

import { cache } from "react";
import { sql } from "drizzle-orm";

import { db } from "@/db";

/**
 * L'équipe d'un compte dans l'organigramme : tous ceux qui dépendent de lui,
 * à TOUS les niveaux (`employees.superieur_id`), jamais lui-même. Demande du
 * propriétaire (30 décembre 2026) : chaque supérieur décide pour les siens,
 * et pour personne d'autre. L'assistant(e) de la PDG décide donc aussi pour
 * l'équipe du responsable projet, pas pour la comptable, qui dépend de la PDG.
 */
export interface Equipe {
  /** Fiches du Personnel. */
  fiches: ReadonlySet<string>;
  /** Comptes de ceux qui en ont un. */
  comptes: ReadonlySet<string>;
}

export const equipeDe = cache(async (organizationId: string, userId: string): Promise<Equipe> => {
  // UNION, et non UNION ALL : une boucle ancienne dans les fiches s'arrête.
  const lignes = await db.execute<{ id: string; user_id: string | null }>(sql`
    with recursive equipe as (
      select e.id, e.user_id
      from employees e
      join employees s on s.id = e.superieur_id
      where e.organization_id = ${organizationId} and e.deleted_at is null
        and s.organization_id = ${organizationId} and s.user_id = ${userId} and s.deleted_at is null
      union
      select e.id, e.user_id
      from employees e
      join equipe q on q.id = e.superieur_id
      where e.organization_id = ${organizationId} and e.deleted_at is null
    )
    select id, user_id from equipe where user_id is distinct from ${userId}
  `);
  return { fiches: new Set(lignes.map((l) => l.id)), comptes: new Set(lignes.flatMap((l) => (l.user_id ? [l.user_id] : []))) };
});

/** Le compte du supérieur le plus proche qui en a un : un supérieur sans compte laisse la main au sien. */
export async function compteDuSuperieur(organizationId: string, employeeId: string): Promise<string | null> {
  const lignes = await db.execute<{ user_id: string | null }>(sql`
    with recursive chaine as (
      select s.id, s.superieur_id, s.user_id, 1 as rang
      from employees e
      join employees s on s.id = e.superieur_id
      where e.id = ${employeeId} and e.organization_id = ${organizationId} and s.deleted_at is null and s.actif
      union
      select s.id, s.superieur_id, s.user_id, c.rang + 1
      from chaine c
      join employees s on s.id = c.superieur_id
      where s.organization_id = ${organizationId} and s.deleted_at is null and s.actif and c.rang < 20
    )
    select user_id from chaine where user_id is not null order by rang limit 1
  `);
  return lignes[0]?.user_id ?? null;
}

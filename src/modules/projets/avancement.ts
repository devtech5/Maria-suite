import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";

import { avancementProjet, type AvancementProjet } from "./avancement-regles";

const jour = (v: string | Date) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

/** L'avancement de chaque projet de l'entreprise, ou d'un seul. */
export async function avancementsProjets(organizationId: string, projetId?: string): Promise<Map<string, AvancementProjet>> {
  const lignes = await db.execute<{
    id: string;
    statut: string;
    termine_le: string | Date | null;
    planning_bp: number | null;
    planning_le: string | Date | null;
    situation_bp: number | null;
    situation_le: string | Date | null;
    journal_taux: number | null;
    journal_le: string | Date | null;
  }>(sql`
    select p.id, p.statut::text as statut, p.termine_le,
           r.avancement_bp as planning_bp, r.jour as planning_le,
           (s.decompte->>'avancementBp')::int as situation_bp, s.arretee_au as situation_le,
           j.avancement as journal_taux, j.jour as journal_le
    from projets p
      -- Un planning vidé de ses tâches ne dit plus rien, même si d'anciens relevés restent.
      left join lateral (
        select x.avancement_bp, x.jour from releves_planning x
        where x.organization_id = p.organization_id and x.projet_id = p.id
          and exists (select 1 from lignes_planning l where l.projet_id = p.id and l.deleted_at is null)
        order by x.jour desc limit 1
      ) r on true
      left join lateral (
        select x.decompte, x.arretee_au from situations_travaux x
        where x.organization_id = p.organization_id and x.projet_id = p.id and x.deleted_at is null and x.annulee_le is null
        order by x.rang desc limit 1
      ) s on true
      left join lateral (
        select x.avancement, x.jour from journaux_chantier x
        where x.organization_id = p.organization_id and x.projet_id = p.id and x.deleted_at is null and x.avancement is not null
        order by x.jour desc, x.updated_at desc limit 1
      ) j on true
    where p.organization_id = ${organizationId} and p.deleted_at is null
      ${projetId ? sql`and p.id = ${projetId}` : sql``}
  `);
  return new Map(
    lignes.map((l) => [
      l.id,
      avancementProjet({
        statut: l.statut,
        termineLe: l.termine_le ? jour(l.termine_le) : null,
        planning: l.planning_bp !== null && l.planning_le ? { bp: Number(l.planning_bp), le: jour(l.planning_le) } : null,
        situation: l.situation_bp !== null && l.situation_le ? { bp: Number(l.situation_bp), le: jour(l.situation_le) } : null,
        journal: l.journal_taux !== null && l.journal_le ? { taux: Number(l.journal_taux), le: jour(l.journal_le) } : null,
      }),
    ]),
  );
}

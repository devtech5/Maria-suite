import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";

import { moisGlissants, remplir } from "./series-mensuelles";

export interface SeriesTableauDeBord {
  mois: string[];
  /** Factures émises, hors taxes, par mois de pièce. */
  factureHt: number[];
  /** Règlements clients reçus, par date de règlement. */
  encaisse: number[];
  /** Bons de caisse décaissés, par date de décaissement. */
  decaisse: number[];
  /** Décaissements de la période par nature de bon, du plus gros au plus petit. */
  depensesParNature: { nature: string; total: number }[];
}

type Ligne = { mois: string; total: string };

const lire = (lignes: readonly Ligne[]) => lignes.map((l) => ({ mois: l.mois, total: Number(l.total) }));

/**
 * Les séries des six derniers mois. Chaque série n'est lue que si la session
 * a le droit de la voir : `null` à la place sinon, et le graphique n'est pas rendu.
 */
export async function seriesTableauDeBord(
  organizationId: string,
  aujourdhui: string,
  voir: { ventes: boolean; caisse: boolean },
  n = 6,
): Promise<SeriesTableauDeBord> {
  const mois = moisGlissants(aujourdhui, n);
  const debut = `${mois[0]}-01`;

  const [factures, reglements, bons, natures] = await Promise.all([
    voir.ventes
      ? db.execute<Ligne>(sql`
          select to_char(date_piece, 'YYYY-MM') as mois, coalesce(sum(total_ht), 0) as total
          from pieces_commerciales
          where organization_id = ${organizationId} and deleted_at is null
            and nature = 'facture' and statut in ('emise', 'acceptee', 'convertie')
            and date_piece >= ${debut}
          group by 1`)
      : Promise.resolve([] as Ligne[]),
    voir.ventes
      ? db.execute<Ligne>(sql`
          select to_char(date_reglement, 'YYYY-MM') as mois, coalesce(sum(montant), 0) as total
          from reglements_piece
          where organization_id = ${organizationId} and deleted_at is null and annule_le is null
            and date_reglement >= ${debut}
          group by 1`)
      : Promise.resolve([] as Ligne[]),
    voir.caisse
      ? db.execute<Ligne>(sql`
          select to_char(decaisse_le, 'YYYY-MM') as mois, coalesce(sum(montant), 0) as total
          from bons_caisse
          where organization_id = ${organizationId} and deleted_at is null
            and statut = 'decaisse' and decaisse_le >= ${debut}::date
          group by 1`)
      : Promise.resolve([] as Ligne[]),
    voir.caisse
      ? db.execute<{ nature: string; total: string }>(sql`
          select nature::text as nature, coalesce(sum(montant), 0) as total
          from bons_caisse
          where organization_id = ${organizationId} and deleted_at is null
            and statut = 'decaisse' and decaisse_le >= ${debut}::date
          group by 1
          order by 2 desc`)
      : Promise.resolve([] as { nature: string; total: string }[]),
  ]);

  return {
    mois,
    factureHt: remplir(mois, lire(factures)),
    encaisse: remplir(mois, lire(reglements)),
    decaisse: remplir(mois, lire(bons)),
    depensesParNature: natures.map((l) => ({ nature: l.nature, total: Number(l.total) })),
  };
}

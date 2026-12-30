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
          select to_char(date_piece, 'YYYY-MM') as mois, coalesce(sum(total_ht - avoirs_partiels_ht), 0) as total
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

export interface Operation {
  id: string;
  sens: "entree" | "sortie";
  libelle: string;
  detail: string;
  date: string;
  montant: number;
}

/**
 * Les dernières opérations : règlements clients reçus (entrées) et bons de
 * caisse décaissés (sorties), du plus récent au plus ancien. Chaque sens ne
 * se lit qu'avec le droit de son écran.
 */
export async function dernieresOperations(
  organizationId: string,
  voir: { ventes: boolean; caisse: boolean },
  limite = 5,
): Promise<Operation[]> {
  type L = { id: string; libelle: string | null; detail: string | null; date: string | Date; montant: string };
  const [entrees, sorties] = await Promise.all([
    voir.ventes
      ? db.execute<L>(sql`
          select r.id, coalesce(p.client_nom, 'Client') as libelle, p.numero as detail, r.date_reglement as date, r.montant
          from reglements_piece r
          join pieces_commerciales p on p.id = r.piece_id and p.organization_id = r.organization_id
          where r.organization_id = ${organizationId} and r.deleted_at is null and r.annule_le is null
          order by r.date_reglement desc, r.created_at desc
          limit ${limite}`)
      : Promise.resolve([] as L[]),
    voir.caisse
      ? db.execute<L>(sql`
          select id, beneficiaire as libelle, motif as detail, decaisse_le as date, montant
          from bons_caisse
          where organization_id = ${organizationId} and deleted_at is null and statut = 'decaisse'
          order by decaisse_le desc
          limit ${limite}`)
      : Promise.resolve([] as L[]),
  ]);
  const jour = (d: string | Date) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
  return [
    ...entrees.map((l) => ({ id: l.id, sens: "entree" as const, libelle: l.libelle ?? "", detail: l.detail ?? "", date: jour(l.date), montant: Number(l.montant) })),
    ...sorties.map((l) => ({ id: l.id, sens: "sortie" as const, libelle: l.libelle ?? "", detail: l.detail ?? "", date: jour(l.date), montant: Number(l.montant) })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limite);
}

export interface EcheanceClient {
  id: string;
  client: string;
  numero: string;
  echeance: string;
  reste: number;
}

/** Les factures clients émises qui restent à encaisser, la plus proche échéance d'abord. */
export async function echeancesClients(organizationId: string, limite = 4): Promise<EcheanceClient[]> {
  const lignes = await db.execute<{ id: string; client: string | null; numero: string; echeance: string | Date; reste: string }>(sql`
    select p.id, p.client_nom as client, p.numero, p.echeance,
      p.net_a_payer - coalesce((
        select sum(r.montant) from reglements_piece r
        where r.piece_id = p.id and r.deleted_at is null and r.annule_le is null
      ), 0) as reste
    from pieces_commerciales p
    where p.organization_id = ${organizationId} and p.deleted_at is null
      and p.nature = 'facture' and p.statut = 'emise' and p.echeance is not null
    order by p.echeance
    limit ${limite * 3}`);
  return lignes
    .map((l) => ({
      id: l.id,
      client: l.client ?? "Client",
      numero: l.numero,
      echeance: (l.echeance instanceof Date ? l.echeance.toISOString() : String(l.echeance)).slice(0, 10),
      reste: Number(l.reste),
    }))
    .filter((l) => l.reste > 0)
    .slice(0, limite);
}

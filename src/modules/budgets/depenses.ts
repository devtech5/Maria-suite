import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { tracerPour } from "@/lib/audit";
import { newId } from "@/lib/ids";
import { services } from "@/modules/personnes/schema";
import { CATEGORIES_DEPENSE, categorieConnue } from "@/modules/projets/calcul";
import { NATURES_BON, type NatureBon } from "@/modules/tresorerie/calcul";

import { posteBudgetConnu, posteBudgetDuCompte, sourceDepenseConnue, type PosteBudget, type SourceDepense } from "./regles";
import { imputationsBudget } from "./schema";
import { FUSEAU_SQL } from "@/lib/fuseau-sql";

export interface DepenseDepartement {
  source: SourceDepense;
  id: string;
  jour: string;
  piece: string;
  libelle: string;
  montant: number;
  serviceId: string | null;
  poste: PosteBudget;
  /** Rattachement fixé par la comptabilité, et non déduit du demandeur. */
  corrigee: boolean;
}

/**
 * Les dépenses réelles d'une année hors chantier, TTC, chacune une fois : bons
 * de caisse décaissés, dépenses payées, avances justifiées, factures
 * fournisseurs. Ce qui porte un projet ou une imputation de chantier relève du
 * budget du chantier. Une facture ne dit pas qui l'a demandée : elle attend
 * son département. La paie n'y est pas.
 */
function requeteDepenses(organizationId: string, exercice: number) {
  return sql`
    with pieces as (
      select 'bon_caisse' as source, b.id, (b.decaisse_le at time zone ${FUSEAU_SQL})::date as jour, b.numero as piece,
             b.beneficiaire || ' — ' || b.motif as libelle, b.montant, b.nature::text as indice, b.demande_par_user_id as compte, null::uuid as employe
      from bons_caisse b
      where b.organization_id = ${organizationId} and b.deleted_at is null and b.statut = 'decaisse'
      union all
      select 'depense', d.id, (d.payee_le at time zone ${FUSEAU_SQL})::date, d.numero, d.objet, d.montant, d.categorie, d.demandee_par_user_id, null
      from depenses d
      where d.organization_id = ${organizationId} and d.deleted_at is null and d.statut = 'payee' and d.projet_id is null
      union all
      select 'avance_justifiee', g.id, (g.created_at at time zone ${FUSEAU_SQL})::date, a.numero,
             a.beneficiaire || ' — ' || coalesce(g.libelle, a.motif), g.montant, g.nature::text, a.beneficiaire_user_id, a.beneficiaire_employe_id
      from regularisations_avance g join avances_tresorerie a on a.id = g.avance_id
      where g.organization_id = ${organizationId} and g.type = 'justification' and g.deleted_at is null and a.annule_le is null and a.deleted_at is null
      union all
      select 'facture_fournisseur', f.id, f.date_facture, f.numero, f.fournisseur_nom || ' — ' || f.reference_fournisseur, f.total_ttc - f.avoirs,
             (select l.compte_achat from lignes_facture_fournisseur l where l.facture_id = f.id order by l.quantite * l.prix_unitaire_ht desc, l.ordre limit 1), null, null
      from factures_fournisseur f
      where f.organization_id = ${organizationId} and f.deleted_at is null and f.statut = 'comptabilisee'
    )
    select p.source, p.id, p.jour, p.piece, p.libelle, p.montant, p.indice, i.id is not null as corrigee, i.poste,
           case when i.id is not null then i.service_id else s.id end as service_id
    from pieces p
      left join imputations_budget i on i.organization_id = ${organizationId} and i.source = p.source and i.source_id = p.id and i.deleted_at is null
      left join lateral (
        select v.id from employees e join services v on v.organization_id = e.organization_id and v.libelle = e.service
        where e.organization_id = ${organizationId} and e.deleted_at is null and (e.id = p.employe or (p.employe is null and e.user_id = p.compte))
        order by e.debut desc limit 1
      ) s on true
    where p.jour >= make_date(${exercice}::int, 1, 1) and p.jour < make_date(${exercice}::int + 1, 1, 1)
      and not exists (
        select 1 from imputations_chantier c
        where c.organization_id = ${organizationId} and c.source = p.source and c.source_id = p.id and c.deleted_at is null
      )
  `;
}

type LigneDepense = {
  source: SourceDepense;
  id: string;
  jour: string | Date;
  piece: string;
  libelle: string;
  montant: string;
  indice: string | null;
  corrigee: boolean;
  poste: string | null;
  service_id: string | null;
};

function compteDe(source: SourceDepense, indice: string | null): string | null {
  if (source === "facture_fournisseur") return indice;
  if (source === "depense") return indice && categorieConnue(indice) ? CATEGORIES_DEPENSE[indice].compte : null;
  return NATURES_BON[indice as NatureBon]?.compte ?? null;
}

const versDepense = (l: LigneDepense): DepenseDepartement => ({
  source: l.source,
  id: l.id,
  jour: (l.jour instanceof Date ? l.jour.toISOString() : String(l.jour)).slice(0, 10),
  piece: l.piece,
  libelle: l.libelle,
  montant: Number(l.montant),
  serviceId: l.service_id,
  poste: l.poste && posteBudgetConnu(l.poste) ? l.poste : posteBudgetDuCompte(compteDe(l.source, l.indice)),
  corrigee: l.corrigee,
});

/** Les dépenses de l'exercice, les plus récentes d'abord ; `serviceId` nul : sans département. */
export async function depensesDepartements(organizationId: string, exercice: number, filtre: { serviceId?: string | null; limite?: number } = {}): Promise<DepenseDepartement[]> {
  const { serviceId, limite } = filtre;
  const lignes = await db.execute<LigneDepense>(sql`
    select * from (${requeteDepenses(organizationId, exercice)}) t
    ${serviceId === undefined ? sql`` : serviceId === null ? sql`where t.service_id is null and not t.corrigee` : sql`where t.service_id = ${serviceId}`}
    order by t.jour desc, t.piece desc, t.id
    ${limite ? sql`limit ${limite}` : sql``}
  `);
  return lignes.map(versDepense);
}

/** Rattache une dépense à un département et à un poste ; service nul : hors de tout budget. */
export async function rattacherDepensePour(
  organizationId: string,
  userId: string,
  saisie: { source: string; sourceId: string; exercice: number; serviceId: string | null; poste: string },
): Promise<{ piece: string; departement: string | null }> {
  if (!sourceDepenseConnue(saisie.source)) throw new Error("Pièce inconnue.");
  if (!posteBudgetConnu(saisie.poste)) throw new Error("Poste inconnu.");
  const { source, sourceId, serviceId, poste } = saisie;
  const [piece] = await db.execute<LigneDepense>(sql`select * from (${requeteDepenses(organizationId, saisie.exercice)}) t where t.source = ${source} and t.id = ${sourceId}`);
  if (!piece) throw new Error("Pièce introuvable, annulée ou imputée à un chantier depuis.");
  let departement: string | null = null;
  if (serviceId !== null) {
    const [s] = await db.select({ libelle: services.libelle }).from(services).where(and(eq(services.id, serviceId), eq(services.organizationId, organizationId), isNull(services.deletedAt)));
    if (!s) throw new Error("Département introuvable.");
    departement = s.libelle;
  }
  await db
    .insert(imputationsBudget)
    .values({ id: newId(), organizationId, source, sourceId, serviceId, poste, imputeParUserId: userId })
    .onConflictDoUpdate({
      target: [imputationsBudget.organizationId, imputationsBudget.source, imputationsBudget.sourceId],
      set: { serviceId, poste, imputeParUserId: userId, deletedAt: null, updatedAt: new Date(), version: sql`${imputationsBudget.version} + 1` },
    });
  await tracerPour(organizationId, userId, { action: "budget.imputer", entite: "budget", apres: { piece: piece.piece, departement, poste } });
  return { piece: piece.piece, departement };
}

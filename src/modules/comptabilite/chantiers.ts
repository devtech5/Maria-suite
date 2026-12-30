import "server-only";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { newId } from "@/lib/ids";
import { tracerPour } from "@/lib/audit";
import { CATEGORIES_DEPENSE, categorieConnue } from "@/modules/projets/calcul";
import { projets, type StatutProjet } from "@/modules/projets/schema";
import { NATURES_BON, type NatureBon } from "@/modules/tresorerie/calcul";

import {
  ORDRE_POSTES,
  POSTES_COUT,
  manqueBudget,
  posteConnu,
  posteDuCompte,
  rentabilite,
  sourceConnue,
  type CoutChantier,
  type DonneesChantier,
  type PosteCout,
  type RentabiliteChantier,
  type SourceImputable,
} from "./chantiers-regles";
import { budgetsChantier, imputationsChantier } from "./chantiers-schema";
import { FUSEAU_SQL } from "@/lib/fuseau-sql";
import { tauxTvaDefaut } from "@/lib/reglages";

const nombre = (v: string | number | null | undefined) => Number(v ?? 0);
const nombreOuNul = (v: string | number | null) => (v === null ? null : Number(v));
const jour = (v: string | Date) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);

// ------------------------------------------------------------- pièces à imputer

export interface PieceImputable {
  source: SourceImputable;
  id: string;
  jour: string;
  piece: string;
  libelle: string;
  /** Coût HT, ou montant encaissé pour un versement. */
  montant: number;
  projetId: string | null;
  poste: PosteCout | null;
  /** Nature proposée d'après le compte de charge. */
  suggestion: PosteCout | null;
  /** Facture d'une commande entrée en stock : ce sont ses sorties qui coûtent au chantier. */
  parStock: boolean;
}

/**
 * Les pièces qu'on impute à un chantier, imputées ou non.
 *
 * Bons et avances n'ont pas de TVA : leur montant est leur coût. Un mouvement
 * de stock annulé, ou né d'une vente ou d'une réception, n'en est pas une.
 */
function requetePieces(organizationId: string) {
  return sql`
    with pieces as (
      select 'facture_fournisseur' as source, f.id, f.date_facture as jour, f.numero as piece,
             f.fournisseur_nom || ' — ' || f.reference_fournisseur as libelle, f.total_ht - f.avoirs_ht as montant,
             (select l.compte_achat from lignes_facture_fournisseur l where l.facture_id = f.id order by l.quantite * l.prix_unitaire_ht desc, l.ordre limit 1) as indice,
             exists (
               select 1 from receptions_achat r join lignes_reception_achat lr on lr.reception_id = r.id
               where r.commande_id = f.commande_id and r.annule_le is null and r.deleted_at is null and lr.mouvement_id is not null
             ) as par_stock
      from factures_fournisseur f
      where f.organization_id = ${organizationId} and f.deleted_at is null and f.statut = 'comptabilisee'
      union all
      select 'bon_caisse', b.id, (b.decaisse_le at time zone ${FUSEAU_SQL})::date, b.numero, b.beneficiaire || ' — ' || b.motif, b.montant, b.nature::text, false
      from bons_caisse b
      where b.organization_id = ${organizationId} and b.deleted_at is null and b.statut = 'decaisse'
      union all
      select 'avance_justifiee', g.id, (g.created_at at time zone ${FUSEAU_SQL})::date, a.numero, a.beneficiaire || ' — ' || coalesce(g.libelle, a.motif), g.montant, g.nature::text, false
      from regularisations_avance g join avances_tresorerie a on a.id = g.avance_id
      where g.organization_id = ${organizationId} and g.type = 'justification' and g.deleted_at is null
        and a.annule_le is null and a.deleted_at is null
      union all
      select 'sortie_stock', m.id, (m.effectue_le at time zone ${FUSEAU_SQL})::date, m.piece,
             x.designation || coalesce(' — ' || m.motif, ''), round(-m.quantite::numeric * m.cout_unitaire / 1000), null, false
      from mouvements_stock m join articles x on x.id = m.article_id
      where m.organization_id = ${organizationId} and m.deleted_at is null and m.annule_le is null
        and m.type = 'ajustement' and m.quantite < 0 and m.origine_type is null
      union all
      select 'encaissement', v.id, v.date_operation, v.numero, coalesce(v.tiers_nom || ' — ', '') || v.libelle, v.montant, null, false
      from mouvements_tresorerie v
      where v.organization_id = ${organizationId} and v.deleted_at is null and v.statut = 'valide' and v.nature = 'client'
    )
    select p.source, p.id, p.jour, p.piece, p.libelle, p.montant, p.indice, p.par_stock, i.projet_id, i.poste
    from pieces p
      left join imputations_chantier i on i.organization_id = ${organizationId} and i.source = p.source and i.source_id = p.id and i.deleted_at is null
  `;
}

type LignePiece = {
  source: SourceImputable;
  id: string;
  jour: string | Date;
  piece: string;
  libelle: string;
  montant: string;
  indice: string | null;
  par_stock: boolean;
  projet_id: string | null;
  poste: string | null;
};

function suggerer(source: SourceImputable, indice: string | null): PosteCout | null {
  if (source === "encaissement") return null;
  if (source === "sortie_stock") return "materiaux";
  if (source === "facture_fournisseur") return posteDuCompte(indice);
  return posteDuCompte(NATURES_BON[indice as NatureBon]?.compte ?? null);
}

function versPiece(l: LignePiece): PieceImputable {
  return {
    source: l.source,
    id: l.id,
    jour: jour(l.jour),
    piece: l.piece,
    libelle: l.libelle,
    montant: nombre(l.montant),
    projetId: l.projet_id,
    poste: l.poste && posteConnu(l.poste) ? l.poste : null,
    suggestion: suggerer(l.source, l.indice),
    parStock: l.par_stock,
  };
}

/** Pièces à imputer (`a_imputer`) ou déjà imputées, les plus récentes d'abord. */
export async function piecesImputables(
  organizationId: string,
  filtre: { etat: "a_imputer" | "imputees"; source?: SourceImputable | null; limite?: number },
): Promise<PieceImputable[]> {
  const lignes = await db.execute<LignePiece>(sql`
    select * from (${requetePieces(organizationId)}) t
    where ${filtre.etat === "a_imputer" ? sql`t.projet_id is null` : sql`t.projet_id is not null`}
      ${filtre.source ? sql`and t.source = ${filtre.source}` : sql``}
    order by t.jour desc, t.piece desc
    limit ${filtre.limite ?? 200}
  `);
  return lignes.map(versPiece);
}

/** Combien de coûts attendent leur chantier, et pour quel montant HT. */
export async function resteAImputer(organizationId: string): Promise<{ nombre: number; montant: number }> {
  const [l] = await db.execute<{ nombre: string; montant: string }>(sql`
    select count(*) as nombre, coalesce(sum(t.montant), 0) as montant from (${requetePieces(organizationId)}) t
    where t.projet_id is null and not t.par_stock and t.source <> 'encaissement'
  `);
  return { nombre: nombre(l?.nombre), montant: nombre(l?.montant) };
}

/**
 * Impute une pièce à un chantier, ou l'en retire (projet nul). La nature de
 * coût vaut celle du compte de charge si on n'en choisit pas une.
 */
export async function imputerPour(
  organizationId: string,
  userId: string,
  saisie: { source: string; sourceId: string; projetId: string | null; poste: string | null },
): Promise<{ piece: string; projet: string | null }> {
  if (!sourceConnue(saisie.source)) throw new Error("Pièce inconnue.");
  const source = saisie.source;
  const [ligne] = await db.execute<LignePiece>(sql`
    select * from (${requetePieces(organizationId)}) t where t.source = ${source} and t.id = ${saisie.sourceId}
  `);
  if (!ligne) throw new Error("Pièce introuvable, ou annulée depuis.");
  const piece = versPiece(ligne);

  if (saisie.projetId === null) {
    await db
      .delete(imputationsChantier)
      .where(and(eq(imputationsChantier.organizationId, organizationId), eq(imputationsChantier.source, source), eq(imputationsChantier.sourceId, saisie.sourceId)));
    await tracerPour(organizationId, userId, { action: "chantier.imputation.retirer", entite: "projet", entiteId: piece.projetId ?? undefined, apres: { source, piece: piece.piece } });
    return { piece: piece.piece, projet: null };
  }

  if (piece.parStock) throw new Error(`${piece.piece} est entrée en stock : imputez plutôt les sorties de stock, sinon le chantier la paierait deux fois.`);
  const poste = source === "encaissement" ? null : (saisie.poste ?? piece.poste ?? piece.suggestion);
  if (poste !== null && !posteConnu(poste)) throw new Error("Nature de coût inconnue.");
  const [projet] = await db
    .select({ code: projets.code, statut: projets.statut })
    .from(projets)
    .where(and(eq(projets.id, saisie.projetId), eq(projets.organizationId, organizationId), isNull(projets.deletedAt)));
  if (!projet) throw new Error("Chantier introuvable.");
  if (projet.statut === "annule") throw new Error("Ce chantier est annulé : rien ne s'y impute plus.");

  await db
    .insert(imputationsChantier)
    .values({ id: newId(), organizationId, projetId: saisie.projetId, source, sourceId: saisie.sourceId, poste, imputeParUserId: userId })
    .onConflictDoUpdate({
      target: [imputationsChantier.organizationId, imputationsChantier.source, imputationsChantier.sourceId],
      set: { projetId: saisie.projetId, poste, imputeParUserId: userId, deletedAt: null, updatedAt: new Date(), version: sql`${imputationsChantier.version} + 1` },
    });
  await tracerPour(organizationId, userId, {
    action: "chantier.imputer",
    entite: "projet",
    entiteId: saisie.projetId,
    apres: { source, piece: piece.piece, poste, montant: piece.montant },
  });
  return { piece: piece.piece, projet: projet.code };
}

// --------------------------------------------------------------------- budget

/** Remplace le budget par nature du chantier. Tout à zéro l'efface. */
export async function enregistrerBudgetPour(organizationId: string, userId: string, projetId: string, montants: Partial<Record<PosteCout, number>>): Promise<number> {
  for (const poste of ORDRE_POSTES) {
    const m = montants[poste] ?? 0;
    if (!Number.isSafeInteger(m) || m < 0) throw new Error(`${POSTES_COUT[poste]} : un montant en francs entiers.`);
  }
  const total = ORDRE_POSTES.reduce((s, p) => s + (montants[p] ?? 0), 0);
  await db.transaction(async (tx) => {
    const [projet] = await tx
      .select({ statut: projets.statut })
      .from(projets)
      .where(and(eq(projets.id, projetId), eq(projets.organizationId, organizationId), isNull(projets.deletedAt)))
      .for("update");
    if (!projet) throw new Error("Chantier introuvable.");
    if (projet.statut === "annule") throw new Error("Ce chantier est annulé : son budget ne bouge plus.");
    const nuls = ORDRE_POSTES.filter((p) => !montants[p]);
    if (nuls.length > 0) await tx.delete(budgetsChantier).where(and(eq(budgetsChantier.projetId, projetId), inArray(budgetsChantier.poste, nuls)));
    for (const poste of ORDRE_POSTES) {
      const montantHt = montants[poste];
      if (!montantHt) continue;
      await tx
        .insert(budgetsChantier)
        .values({ id: newId(), organizationId, projetId, poste, montantHt, modifieParUserId: userId })
        .onConflictDoUpdate({
          target: [budgetsChantier.projetId, budgetsChantier.poste],
          set: { montantHt, modifieParUserId: userId, updatedAt: new Date(), version: sql`${budgetsChantier.version} + 1` },
        });
    }
  });
  await tracerPour(organizationId, userId, { action: "chantier.budget", entite: "projet", entiteId: projetId, apres: { total, ...montants } });
  return total;
}

// ---------------------------------------------------------------- rentabilité

export interface CoutDetail extends CoutChantier {
  origine: string;
  nombre: number;
}

export interface ChantierVue {
  id: string;
  code: string;
  nom: string;
  client: string | null;
  statut: StatutProjet;
  rentabilite: RentabiliteChantier;
  budgets: Partial<Record<PosteCout, number>>;
  /** Coûts regroupés par origine et nature : d'où vient chaque franc. */
  detail: CoutDetail[];
  sansBudget: boolean;
}

/**
 * La rentabilité des chantiers, tous coûts réunis : dépenses de projet
 * engagées, pointages des intervenants, prestations réalisées, et pièces
 * imputées. Les projets annulés n'y figurent pas.
 *
 * `au` arrête la lecture à une date (dossier mensuel) ; sans elle, à ce jour.
 */
export async function chantiersRentabilite(organizationId: string, options: { projetId?: string; au?: string } = {}): Promise<ChantierVue[]> {
  const { projetId, au } = options;
  const jusquA = (colonne: ReturnType<typeof sql>) => (au ? sql`and ${colonne} <= ${au}::date` : sql``);
  const duProjet = (colonne: ReturnType<typeof sql>) => (projetId ? sql`and ${colonne} = ${projetId}` : sql``);
  const local = (colonne: ReturnType<typeof sql>) => sql`(${colonne} at time zone ${FUSEAU_SQL})::date`;

  const [lignes, budgets, couts] = await Promise.all([
    db.execute<{
      id: string;
      code: string;
      nom: string;
      client: string | null;
      statut: StatutProjet;
      budget: string | null;
      marche: string | null;
      tva: string | null;
      avance: string | null;
      debourse: string;
      situe: string | null;
      facture_ht: string;
      facture_ttc: string;
      facture_net: string;
      retenue: string;
      imputee: string;
      regle: string;
      versements: string;
      paye: string;
    }>(sql`
      select p.id, p.code, p.nom, t.nom as client, p.statut, p.budget,
             coalesce(c.montant_marche_ht, p.prix_vente, nullif(q.vente, 0)) as marche, c.taux_tva_bp as tva, c.avance_demarrage as avance,
             coalesce(q.debourse, 0) as debourse,
             (select s.cumul_travaux_ht from situations_travaux s
               where s.projet_id = p.id and s.annulee_le is null and s.deleted_at is null ${jusquA(sql`s.arretee_au`)}
               order by s.rang desc limit 1) as situe,
             coalesce(f.ht, 0) as facture_ht, coalesce(f.ttc, 0) as facture_ttc, coalesce(f.net, 0) as facture_net,
             coalesce(f.retenue, 0) as retenue, coalesce(f.imputee, 0) as imputee,
             (select coalesce(sum(r.montant), 0) from reglements_piece r join pieces_commerciales x on x.id = r.piece_id
               where x.projet_id = p.id and x.nature = 'facture' and x.statut = 'emise' and x.deleted_at is null
                 and r.deleted_at is null and r.annule_le is null ${jusquA(sql`r.date_reglement`)}) as regle,
             (select coalesce(sum(v.montant), 0) from imputations_chantier i join mouvements_tresorerie v on v.id = i.source_id
               where i.projet_id = p.id and i.source = 'encaissement' and v.statut = 'valide' and v.deleted_at is null ${jusquA(sql`v.date_operation`)}) as versements,
             (select coalesce(sum(d.montant), 0) from depenses d
               where d.projet_id = p.id and d.statut = 'payee' and d.deleted_at is null ${jusquA(local(sql`d.payee_le`))})
             + (select coalesce(sum(b.montant), 0) from bons_paiement b
               where b.projet_id = p.id and b.annule_le is null and b.deleted_at is null ${jusquA(local(sql`b.paye_le`))})
             + (select coalesce(sum(e.montant_paye - coalesce(e.retenue, 0)), 0) from prestations e
               where e.projet_id = p.id and e.statut = 'payee' and e.deleted_at is null ${jusquA(local(sql`e.payee_le`))})
             + (select coalesce(sum(b.montant), 0) from imputations_chantier i join bons_caisse b on b.id = i.source_id
               where i.projet_id = p.id and i.source = 'bon_caisse' and b.statut = 'decaisse' and b.deleted_at is null ${jusquA(local(sql`b.decaisse_le`))})
             + (select coalesce(sum(g.montant), 0) from imputations_chantier i join regularisations_avance g on g.id = i.source_id
                 join avances_tresorerie a on a.id = g.avance_id
               where i.projet_id = p.id and i.source = 'avance_justifiee' and a.annule_le is null and a.deleted_at is null ${jusquA(local(sql`g.created_at`))})
             + (select coalesce(sum(r.montant), 0) from imputations_chantier i join reglements_fournisseur r on r.facture_id = i.source_id
               where i.projet_id = p.id and i.source = 'facture_fournisseur' and r.annule_le is null and r.deleted_at is null ${jusquA(sql`r.date_reglement`)}) as paye
      from projets p
        left join tiers t on t.id = p.client_id
        left join conditions_situations c on c.projet_id = p.id and c.deleted_at is null
        left join lateral (
          select sum(round(z.quantite_milliemes::numeric * z.prix_unitaire / 1000)) as vente,
                 sum(round(z.quantite_milliemes::numeric * z.debourse_unitaire / 1000)) as debourse
          from postes_dqe z where z.projet_id = p.id and z.deleted_at is null
        ) q on true
        left join lateral (
          select sum(x.total_ht - x.avoirs_partiels_ht) as ht, sum(x.total_ttc - x.avoirs_partiels) as ttc, sum(x.net_a_payer) as net,
                 sum(x.retenue_garantie) as retenue, sum(x.avance_imputee) as imputee
          from pieces_commerciales x
          where x.projet_id = p.id and x.nature = 'facture' and x.statut = 'emise' and x.deleted_at is null ${jusquA(sql`x.date_piece`)}
        ) f on true
      where p.organization_id = ${organizationId} and p.deleted_at is null and p.statut <> 'annule' ${duProjet(sql`p.id`)}
      order by case p.statut when 'en_cours' then 0 when 'preparation' then 1 when 'suspendu' then 2 else 3 end, p.code desc
    `),
    db
      .select({ projetId: budgetsChantier.projetId, poste: budgetsChantier.poste, montant: budgetsChantier.montantHt })
      .from(budgetsChantier)
      .where(and(eq(budgetsChantier.organizationId, organizationId), isNull(budgetsChantier.deletedAt), projetId ? eq(budgetsChantier.projetId, projetId) : undefined)),
    db.execute<{ projet_id: string; origine: string; cle: string | null; nombre: string; ht: string }>(sql`
      select d.projet_id, 'depense' as origine, d.categorie as cle, count(*) as nombre,
             sum(round(d.montant * 10000.0 / (10000 + d.taux_tva))) as ht
      from depenses d
      where d.organization_id = ${organizationId} and d.deleted_at is null and d.projet_id is not null and d.statut in ('approuvee', 'payee')
        ${duProjet(sql`d.projet_id`)} ${jusquA(local(sql`coalesce(d.approuvee_le, d.demandee_le)`))}
      group by d.projet_id, d.categorie
      union all
      select g.projet_id, 'pointage', 'main_oeuvre', count(*), sum(g.montant)
      from pointages g
      where g.organization_id = ${organizationId} and g.deleted_at is null and g.projet_id is not null
        ${duProjet(sql`g.projet_id`)} ${jusquA(local(sql`g.effectue_le`))}
      group by g.projet_id
      union all
      select e.projet_id, 'prestation', 'sous_traitance', count(*), sum(coalesce(e.montant_paye, e.montant_convenu, 0))
      from prestations e
      where e.organization_id = ${organizationId} and e.deleted_at is null and e.projet_id is not null and e.statut in ('realisee', 'payee')
        ${duProjet(sql`e.projet_id`)} ${jusquA(local(sql`coalesce(e.realisee_le, e.payee_le)`))}
      group by e.projet_id
      union all
      select t.projet_id, t.source, t.poste, count(*), sum(t.montant)
      from (${requetePieces(organizationId)}) t
      where t.projet_id is not null and t.source <> 'encaissement' and not t.par_stock
        ${duProjet(sql`t.projet_id`)} ${jusquA(sql`t.jour`)}
      group by t.projet_id, t.source, t.poste
    `),
  ]);

  const budgetsDe = new Map<string, Partial<Record<PosteCout, number>>>();
  for (const b of budgets) {
    if (!posteConnu(b.poste)) continue;
    budgetsDe.set(b.projetId, { ...budgetsDe.get(b.projetId), [b.poste]: b.montant });
  }
  const detailDe = new Map<string, CoutDetail[]>();
  for (const c of couts) {
    const poste: PosteCout =
      c.origine === "depense"
        ? posteDuCompte(c.cle && categorieConnue(c.cle) ? CATEGORIES_DEPENSE[c.cle].compte : null)
        : c.cle && posteConnu(c.cle)
          ? c.cle
          : "autres";
    const liste = detailDe.get(c.projet_id) ?? [];
    const meme = liste.find((x) => x.origine === c.origine && x.poste === poste);
    if (meme) {
      meme.ht += nombre(c.ht);
      meme.nombre += nombre(c.nombre);
    } else liste.push({ origine: c.origine, poste, nombre: nombre(c.nombre), ht: nombre(c.ht) });
    detailDe.set(c.projet_id, liste);
  }

  return lignes.map((l) => {
    const detail = detailDe.get(l.id) ?? [];
    const sesBudgets = budgetsDe.get(l.id) ?? {};
    const donnees: DonneesChantier = {
      marcheHt: nombreOuNul(l.marche),
      tauxTvaBp: l.tva === null ? tauxTvaDefaut() : Number(l.tva),
      avanceDemarrage: nombre(l.avance),
      situeHt: nombreOuNul(l.situe),
      factureHt: nombre(l.facture_ht),
      factureTtc: nombre(l.facture_ttc),
      factureNet: nombre(l.facture_net),
      retenueGarantie: nombre(l.retenue),
      avanceImputee: nombre(l.imputee),
      regle: nombre(l.regle),
      versements: nombre(l.versements),
      payeTtc: nombre(l.paye),
      budgets: sesBudgets,
      debourseDqe: nombre(l.debourse),
      budgetProjet: nombreOuNul(l.budget),
      couts: detail,
    };
    const r = rentabilite(donnees);
    return {
      id: l.id,
      code: l.code,
      nom: l.nom,
      client: l.client,
      statut: l.statut,
      rentabilite: r,
      budgets: sesBudgets,
      detail,
      sansBudget: manqueBudget(l.statut, r.origineBudget),
    };
  });
}

/** Chantiers où l'on peut encore imputer une pièce. */
export async function chantiersImputables(organizationId: string): Promise<{ id: string; libelle: string }[]> {
  const lignes = await db.execute<{ id: string; code: string; nom: string }>(sql`
    select id, code, nom from projets
    where organization_id = ${organizationId} and deleted_at is null and statut <> 'annule'
    order by case statut when 'en_cours' then 0 when 'preparation' then 1 else 2 end, code desc
  `);
  return lignes.map((l) => ({ id: l.id, libelle: `${l.code} · ${l.nom}` }));
}

/** Pièces imputées à UN chantier, pour sa fiche. */
export async function piecesDuChantier(organizationId: string, projetId: string): Promise<PieceImputable[]> {
  const lignes = await db.execute<LignePiece>(sql`
    select * from (${requetePieces(organizationId)}) t where t.projet_id = ${projetId} order by t.jour desc, t.piece desc
  `);
  return lignes.map(versPiece);
}

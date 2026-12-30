import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { jourIso } from "@/lib/rapports/types";
import { NATURES_MOUVEMENT, type NatureMouvement } from "@/modules/tresorerie/mouvements";
import { sansPreuve } from "@/modules/archives/requetes";

import { compenserCorrections, familleDepense, modePaiement, type LigneCaisse, type LigneDepense } from "./fiches-regles";

/**
 * Ce qui est une dépense, écriture par écriture : l'argent quitte une caisse,
 * une banque ou un portefeuille contre une charge, un bien, une dette soldée.
 *
 * N'en sont pas : les virements internes (seuls leurs frais comptent), les
 * remises d'avance (la dépense naît à la justification), les remboursements à
 * un client, les emprunts, les comptes d'associés, les écarts de caisse et les
 * écritures de reprise ou de clôture. Le montant est signé : une annulation
 * vient en moins.
 */
const classement = (organizationId: string, du: string, au: string) => sql`
  select * from (
    select e.id, e.origine::text as origine, e.piece_id, e.piece_numero, e.numero, e.date_ecriture, e.libelle, e.created_at,
           coalesce(sum(l.debit - l.credit) filter (where l.compte ~ '^(2|3|6|40|42|43|44|47)' and l.compte !~ '^425'), 0) as montant,
           bool_or(l.compte ~ '^5[2357]') as argent,
           bool_or(l.compte ~ '^(1|41|46|7)') as hors,
           (array_agg(l.compte order by l.debit + l.credit desc) filter (where l.compte ~ '^5[2357]'))[1] as compte_argent,
           (array_agg(l.compte order by l.debit + l.credit desc) filter (where l.compte ~ '^(2|3|6|40|42|43|44|47)' and l.compte !~ '^425'))[1] as contrepartie
    from ecritures e join lignes_ecriture l on l.ecriture_id = e.id
    where e.organization_id = ${organizationId} and e.date_ecriture between ${du}::date and ${au}::date
      and e.origine not in ('reprise', 'cloture', 'affectation', 'arrete_caisse', 'vente_pos', 'facture', 'avoir')
    group by e.id
  ) t where montant <> 0 and not hors and (argent or origine = 'avance')`;

/** Les pièces dont les fiches tirent la désignation et le bénéficiaire. `e` : l'écriture. */
const pieces = (organizationId: string) => sql`
  left join bons_caisse b on b.organization_id = ${organizationId} and e.origine::text = 'bon_caisse' and b.id = e.piece_id
  left join depenses d on d.organization_id = ${organizationId} and e.origine::text = 'bon_caisse' and d.id = e.piece_id
  left join tiers dt on dt.id = d.fournisseur_id
  left join users du on du.id = d.demandee_par_user_id
  left join avances_tresorerie a on a.organization_id = ${organizationId} and e.origine::text = 'avance' and a.id = e.piece_id
  left join regularisations_avance g on g.avance_id = a.id and g.ecriture = e.numero
  left join factures_fournisseur f on f.organization_id = ${organizationId} and e.origine::text in ('reglement', 'achat') and f.id = e.piece_id
  left join mouvements_tresorerie mv on mv.organization_id = ${organizationId} and e.origine::text = 'mouvement' and mv.id = e.piece_id
  left join bulletins_paie bu on bu.organization_id = ${organizationId} and e.origine::text = 'paie' and bu.id = e.piece_id
  left join bons_paiement bp on bp.organization_id = ${organizationId} and e.origine::text = 'bon_paiement' and bp.id = e.piece_id
  left join workers w on w.id = bp.worker_id
  left join prestations pr on pr.organization_id = ${organizationId} and e.origine::text = 'prestation' and pr.id = e.piece_id
  left join prestataires pt on pt.id = pr.prestataire_id
  left join tiers prt on prt.id = pt.tiers_id`;

const champs = sql`
  b.id as bon_id, b.motif as bon_motif, d.id as depense_id, d.objet as depense_objet, a.id as avance_id, a.motif as avance_motif, g.libelle as justification,
  mv.libelle as mvt_libelle, mv.nature::text as mvt_nature, mv.reference as mvt_reference, pr.objet as prestation_objet, f.reference_fournisseur as facture_reference, f.fournisseur_nom as facture_fournisseur,
  coalesce(b.beneficiaire, du.full_name, a.beneficiaire, f.fournisseur_nom, mv.tiers_nom, bu.nom, w.nom, prt.nom) as beneficiaire`;

type Pieces = {
  origine: string;
  piece_numero: string;
  libelle: string;
  bon_id: string | null;
  bon_motif: string | null;
  depense_id: string | null;
  depense_objet: string | null;
  avance_id: string | null;
  avance_motif: string | null;
  justification: string | null;
  mvt_libelle: string | null;
  mvt_nature: NatureMouvement | null;
  mvt_reference: string | null;
  prestation_objet: string | null;
  facture_reference: string | null;
  facture_fournisseur: string | null;
  beneficiaire: string | null;
};

const lienDe = (l: Pieces): string | null =>
  l.bon_id ? `/tresorerie/caisse/bons/${l.bon_id}` : l.avance_id ? `/tresorerie/caisse/avances/${l.avance_id}` : l.depense_id ? "/projets/depenses" : null;

function objetDe(l: Pieces): string {
  const mouvement = l.mvt_nature ? l.mvt_libelle || NATURES_MOUVEMENT[l.mvt_nature].libelle : null;
  const facture = l.facture_reference ? `Facture ${l.facture_reference} — ${l.facture_fournisseur}` : null;
  return l.bon_motif ?? l.depense_objet ?? l.justification ?? l.avance_motif ?? mouvement ?? l.prestation_objet ?? facture ?? l.libelle;
}

/** Origines dont l'écriture porte la pièce elle-même : ses corrections se compensent. */
const COMPENSEES = new Set(["bon_caisse", "bon_paiement", "paie", "mouvement", "prestation"]);

/** Les dépenses payées sur la période, dans l'ordre des dates. */
export async function depensesDeLaPeriode(organizationId: string, du: string, au: string): Promise<LigneDepense[]> {
  const lignes = await db.execute<
    Pieces & {
      id: string;
      piece_id: string | null;
      date_ecriture: string | Date;
      montant: string;
      compte_argent: string | null;
      contrepartie: string;
      compte_nom: string | null;
      compte_nature: string | null;
      etablissement: string | null;
      depense_fournisseur: string | null;
      preuve: boolean | null;
    }
  >(sql`
    select e.*, ${champs}, c.nom as compte_nom, c.nature::text as compte_nature, c.etablissement,
           coalesce(dt.nom, d.fournisseur_libelle) as depense_fournisseur,
           case when b.id is not null then not (${sansPreuve(sql`b`)})
                when d.id is not null then exists (select 1 from pieces_projet p where p.organization_id = ${organizationId} and p.depense_id = d.id and p.deleted_at is null and p.nature in ('preuve_paiement', 'facture'))
           end as preuve
    from (${classement(organizationId, du, au)}) e
    ${pieces(organizationId)}
    left join comptes_tresorerie ca on ca.id = a.caisse_id
    left join comptes_tresorerie c on c.organization_id = ${organizationId} and c.deleted_at is null and c.compte = coalesce(e.compte_argent, ca.compte)
    order by e.date_ecriture, e.created_at, e.numero
  `);
  return compenserCorrections(
    lignes.map((l) => {
      const mode = modePaiement(l.compte_argent, l.compte_nature ? { nature: l.compte_nature, nom: l.compte_nom ?? "", etablissement: l.etablissement } : null);
      const montant = Number(l.montant);
      return {
        cle: l.id,
        date: jourIso(l.date_ecriture),
        regroupement: l.piece_id && COMPENSEES.has(l.origine) ? `${l.origine}:${l.piece_id}` : null,
        numero: l.piece_numero,
        nature: objetDe(l),
        famille: familleDepense(l.contrepartie),
        montant,
        // Une avance justifiée a été payée plus tôt, avec l'argent de la caisse qui l'a remise.
        mode: l.avance_id ? "Avance" : mode,
        especes: !l.avance_id && mode === "Espèces",
        piece: l.depense_fournisseur ?? (l.facture_reference ? `${l.facture_fournisseur}, ${l.facture_reference}` : (l.mvt_reference ?? "")),
        preuve: l.preuve,
        beneficiaire: l.beneficiaire ?? "",
        lien: lienDe(l),
      };
    }),
  );
}

export interface CaisseVue {
  id: string;
  nom: string;
  compte: string;
}

/** Les caisses en espèces, fermées comprises : leur passé reste à la fiche. */
export async function caissesEspeces(organizationId: string): Promise<CaisseVue[]> {
  const lignes = await db.execute<{ id: string; nom: string; compte: string }>(sql`
    select id, nom, compte from comptes_tresorerie
    where organization_id = ${organizationId} and nature = 'caisse' and deleted_at is null order by compte`);
  return [...lignes];
}

export interface FicheCaisse {
  ouverture: number;
  lignes: LigneCaisse[];
}

/** Tout ce qui entre et sort des caisses données sur la période, et leur solde la veille. */
export async function operationsDeCaisse(organizationId: string, caisses: readonly CaisseVue[], du: string, au: string): Promise<FicheCaisse> {
  if (caisses.length === 0) return { ouverture: 0, lignes: [] };
  const comptes = sql.join(
    caisses.map((c) => sql`${c.compte}`),
    sql`, `,
  );
  const [[ouverture], lignes] = await Promise.all([
    db.execute<{ solde: string }>(sql`
      select coalesce(sum(l.debit - l.credit), 0) as solde
      from lignes_ecriture l join ecritures e on e.id = l.ecriture_id
      where l.organization_id = ${organizationId} and l.compte in (${comptes}) and e.date_ecriture < ${du}::date`),
    db.execute<Pieces & { ligne_id: string; date_ecriture: string | Date; compte: string; debit: string; credit: string; depense: boolean; client: string | null; signe: boolean }>(sql`
      select l.id as ligne_id, l.compte, l.debit, l.credit, e.origine::text as origine, e.piece_numero, e.libelle, e.date_ecriture, ${champs},
             k.id is not null as depense, pc.client_nom as client,
             exists (
               select 1 from signatures_fiches s
               where s.organization_id = ${organizationId} and s.retiree_le is null and s.deleted_at is null and s.place = 'beneficiaire'
                 and ((s.type = 'bon_caisse' and s.fiche = b.id::text) or (s.type = 'avance' and s.fiche = a.id::text))
             ) as signe
      from lignes_ecriture l
      join ecritures e on e.id = l.ecriture_id
      left join (${classement(organizationId, du, au)}) k on k.id = e.id and k.argent
      ${pieces(organizationId)}
      left join pieces_commerciales pc on pc.organization_id = ${organizationId} and e.origine = 'reglement' and pc.id = e.piece_id
      where l.organization_id = ${organizationId} and l.compte in (${comptes}) and e.date_ecriture between ${du}::date and ${au}::date
      order by e.date_ecriture, e.created_at, e.numero, l.ordre`),
  ]);
  const nomDe = new Map(caisses.map((c) => [c.compte, c.nom]));
  return {
    ouverture: Number(ouverture.solde),
    lignes: lignes.map((l) => {
      const entree = Number(l.debit);
      // Une pièce de sortie qui revient en caisse est une correction : son libellé d'écriture le dit.
      const retour = entree > 0 && Boolean(l.bon_id || l.depense_id || l.avance_id || (l.mvt_nature && NATURES_MOUVEMENT[l.mvt_nature].sens === "sortie"));
      const annulation = l.mvt_nature !== null && NATURES_MOUVEMENT[l.mvt_nature].sens === "entree" && entree === 0;
      return {
        cle: l.ligne_id,
        date: jourIso(l.date_ecriture),
        caisse: nomDe.get(l.compte) ?? l.compte,
        numero: l.piece_numero,
        designation: retour || annulation ? l.libelle : objetDe(l),
        entree,
        sortie: Number(l.credit),
        depense: l.depense,
        beneficiaire: l.beneficiaire ?? l.client ?? "",
        signe: l.signe && !retour,
        lien: lienDe(l),
      };
    }),
  };
}

/** Années qui portent au moins une écriture, l'année en cours toujours comprise. */
export async function anneesDesFiches(organizationId: string, courante: number): Promise<number[]> {
  const lignes = await db.execute<{ annee: string }>(sql`
    select distinct extract(year from date_ecriture)::int as annee from ecritures where organization_id = ${organizationId}`);
  return [...new Set([courante, ...lignes.map((l) => Number(l.annee))])].sort((a, b) => b - a);
}

import "server-only";

import { cache } from "react";
import { and, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { tracerPour } from "@/lib/audit";
import { newId } from "@/lib/ids";
import { remplir } from "@/lib/series-mensuelles";
import { depensesDepartements } from "@/modules/budgets/depenses";
import { totalLignes } from "@/modules/budgets/regles";
import type { Pole } from "@/modules/personnes/services";
import { avancementProjet } from "@/modules/projets/avancement-regles";

import { debutDonnees, enPosteAu, FACTURE_COMPTEE, mesurer, personnel } from "./mesures";
import { bulletin, CLES_BILAN, comparer, couverture, definition, EXERCICE_MIN, MINIMUM_TENDANCE, moisDe, periode, pointPrecedent, pourCent, type Bulletin, type Choix, type Comparaison, type Couverture, type Periode, type Saisies } from "./regles";
import { bilansReference } from "./schema";
import { FUSEAU_SQL } from "@/lib/fuseau-sql";

const iso = (d: string | Date | null) => (d === null ? null : (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10));

export interface LignePole {
  id: string;
  service: string;
  pole: Pole;
  effectif: number;
  taches: number;
  tachesAvant: number | null;
  depense: number;
  depenseAvant: number | null;
  /** Budget validé de l'exercice entier ; nul sans budget. */
  budget: number | null;
  /** Dépensé depuis le 1er janvier, en pour cent du budget annuel. */
  consomme: number | null;
}

export interface ProjetBilan {
  id: string;
  nom: string;
  client: string | null;
  fin: string | null;
  enRetard: boolean;
  avancement: number | null;
}

export interface BilanGeneral {
  periode: Periode;
  precedent: Periode;
  couverture: Couverture;
  /** La période regardée elle-même commence avant les données. */
  incomplete: boolean;
  debutDonnees: string;
  saisies: { valeurs: Saisies; source: string | null } | null;
  chiffres: Comparaison[];
  tendance: Bulletin;
  pannes: string[];
  mois: string[];
  chiffreAffaires: number[];
  chiffreAffairesAvant: number[] | null;
  poles: LignePole[];
  livres: { id: string; nom: string; client: string | null; le: string }[];
  enCours: ProjetBilan[];
  meilleursClients: { id: string; nom: string; montant: number; avant: number | null }[];
}

async function caParMois(org: string, p: Periode): Promise<number[]> {
  const mois = moisDe(p);
  const lignes = await db.execute<{ mois: string; total: string }>(sql`
    select to_char(p.date_piece, 'YYYY-MM') as mois, sum(p.total_ht - p.avoirs_partiels_ht) as total from pieces_commerciales p
    where p.organization_id = ${org} and ${FACTURE_COMPTEE} and p.date_piece between ${p.du}::date and ${p.au}::date group by 1`);
  return remplir(mois, lignes.map((l) => ({ mois: l.mois, total: Number(l.total) })));
}

/** Tâches terminées par service : celui de la personne à qui la tâche était confiée. */
async function tachesParService(org: string, p: Periode): Promise<Map<string, number>> {
  const lignes = await db.execute<{ service: string; nombre: string }>(sql`
    select s.service, count(*) as nombre from taches t
    join lateral (
      select e.service from employees e
      where e.organization_id = ${org} and e.deleted_at is null and (e.id = t.assignee_employe_id or (t.assignee_employe_id is null and e.user_id = t.assignee_user_id))
      order by e.debut desc limit 1
    ) s on true
    where t.organization_id = ${org} and t.deleted_at is null and t.statut = 'terminee' and s.service is not null
      and (t.terminee_le at time zone ${FUSEAU_SQL})::date between ${p.du}::date and ${p.au}::date
    group by 1`);
  return new Map(lignes.map((l) => [l.service, Number(l.nombre)]));
}

async function parPole(org: string, p: Periode, q: Periode, avecPrecedent: boolean): Promise<LignePole[]> {
  const [services, effectifs, taches, tachesAvant, depenses, depensesAvant, budgets] = await Promise.all([
    db.execute<{ id: string; libelle: string; pole: Pole }>(sql`select id, libelle, pole from services where organization_id = ${org} and deleted_at is null and actif order by ordre, libelle`),
    db.execute<{ service: string; nombre: string }>(sql`select x.service, count(*) as nombre from ${personnel(org)} x where x.service is not null and ${enPosteAu(p.au)} group by 1`),
    tachesParService(org, p),
    avecPrecedent ? tachesParService(org, q) : null,
    depensesDepartements(org, p.exercice),
    avecPrecedent ? depensesDepartements(org, q.exercice) : null,
    db.execute<{ service_id: string; total: string }>(sql`select service_id, total from budgets_departement where organization_id = ${org} and deleted_at is null and statut = 'valide' and exercice = ${p.exercice}`),
  ]);
  const effectifDe = new Map(effectifs.map((l) => [l.service, Number(l.nombre)]));
  const budgetDe = new Map(budgets.map((l) => [l.service_id, Number(l.total)]));
  const somme = (liste: Awaited<ReturnType<typeof depensesDepartements>>, id: string, du: string, au: string) => totalLignes(liste.filter((d) => d.serviceId === id && d.jour >= du && d.jour <= au));
  return services
    .map((s): LignePole => {
      const budget = budgetDe.get(s.id) ?? null;
      return {
        id: s.id,
        service: s.libelle,
        pole: s.pole,
        effectif: effectifDe.get(s.libelle) ?? 0,
        taches: taches.get(s.libelle) ?? 0,
        tachesAvant: tachesAvant ? (tachesAvant.get(s.libelle) ?? 0) : null,
        depense: somme(depenses, s.id, p.du, p.au),
        depenseAvant: depensesAvant ? somme(depensesAvant, s.id, q.du, q.au) : null,
        budget,
        consomme: budget === null ? null : pourCent(somme(depenses, s.id, `${p.exercice}-01-01`, p.au), budget),
      };
    })
    .filter((l) => l.effectif > 0 || l.taches > 0 || l.depense > 0 || l.budget !== null);
}

/** Le taux d'un projet ouvert ce jour-là, même s'il a été livré depuis. */
function tauxAu(l: { planning: number | null; situation: number | null; journal: number | null }, le: string): number | null {
  const bp = (v: number | null) => (v === null ? null : { bp: Number(v), le });
  return avancementProjet({ statut: "en_cours", termineLe: null, planning: bp(l.planning), situation: bp(l.situation), journal: l.journal === null ? null : { taux: Number(l.journal), le } }).taux;
}

async function projetsDuBilan(org: string, p: Periode): Promise<Pick<BilanGeneral, "livres" | "enCours">> {
  const [livres, enCours] = await Promise.all([
    db.execute<{ id: string; nom: string; client: string | null; le: string | Date }>(sql`
      select p.id, p.nom, t.nom as client, p.termine_le as le from projets p left join tiers t on t.id = p.client_id
      where p.organization_id = ${org} and p.deleted_at is null and p.statut = 'termine' and p.termine_le between ${p.du}::date and ${p.au}::date order by p.termine_le desc`),
    // L'avancement au soir de la période, jugé par la règle de la fiche projet.
    db.execute<{ id: string; nom: string; client: string | null; fin: string | Date | null; planning: number | null; situation: number | null; journal: number | null }>(sql`
      select p.id, p.nom, t.nom as client, p.fin,
        r.avancement_bp as planning, s.bp as situation, j.avancement as journal
      from projets p left join tiers t on t.id = p.client_id
        left join lateral (select x.avancement_bp from releves_planning x where x.projet_id = p.id and x.jour <= ${p.au}::date
          and exists (select 1 from lignes_planning l where l.projet_id = p.id and l.deleted_at is null) order by x.jour desc limit 1) r on true
        left join lateral (select (x.decompte->>'avancementBp')::int as bp from situations_travaux x where x.projet_id = p.id and x.deleted_at is null and x.annulee_le is null
          and x.arretee_au <= ${p.au}::date order by x.rang desc limit 1) s on true
        left join lateral (select x.avancement from journaux_chantier x where x.projet_id = p.id and x.deleted_at is null and x.avancement is not null
          and x.jour <= ${p.au}::date order by x.jour desc limit 1) j on true
      where p.organization_id = ${org} and p.deleted_at is null and p.statut in ('en_cours', 'suspendu', 'termine')
        and coalesce(p.debut, (p.created_at at time zone ${FUSEAU_SQL})::date) <= ${p.au}::date and (p.statut <> 'termine' or coalesce(p.termine_le, p.fin) > ${p.au}::date)
      order by p.fin nulls last, p.nom`),
  ]);
  return {
    livres: livres.map((l) => ({ id: l.id, nom: l.nom, client: l.client, le: iso(l.le)! })),
    enCours: enCours.map((l) => {
      const fin = iso(l.fin);
      return { id: l.id, nom: l.nom, client: l.client, fin, enRetard: fin !== null && fin < p.au, avancement: tauxAu(l, p.au) };
    }),
  };
}

async function meilleurs(org: string, p: Periode, q: Periode, avecPrecedent: boolean): Promise<BilanGeneral["meilleursClients"]> {
  const lignes = await db.execute<{ id: string; nom: string; montant: string; avant: string }>(sql`
    select p.client_id as id, max(t.nom) as nom, coalesce(sum(p.total_ht - p.avoirs_partiels_ht) filter (where p.date_piece between ${p.du}::date and ${p.au}::date), 0) as montant,
      coalesce(sum(p.total_ht - p.avoirs_partiels_ht) filter (where p.date_piece between ${q.du}::date and ${q.au}::date), 0) as avant
    from pieces_commerciales p join tiers t on t.id = p.client_id
    where p.organization_id = ${org} and ${FACTURE_COMPTEE} group by p.client_id
    having sum(p.total_ht - p.avoirs_partiels_ht) filter (where p.date_piece between ${p.du}::date and ${p.au}::date) > 0 order by 3 desc limit 5`);
  return lignes.map((l) => ({ id: l.id, nom: l.nom, montant: Number(l.montant), avant: avecPrecedent ? Number(l.avant) : null }));
}

export async function referenceDe(org: string, exercice: number): Promise<{ valeurs: Saisies; source: string | null } | null> {
  const [l] = await db
    .select({ valeurs: bilansReference.valeurs, source: bilansReference.source })
    .from(bilansReference)
    .where(and(eq(bilansReference.organizationId, org), eq(bilansReference.exercice, exercice), isNull(bilansReference.deletedAt)));
  return l ?? null;
}

/** Enregistre les chiffres d'un exercice passé. La saisie remplace la précédente, que le journal garde. */
export async function enregistrerReferencePour(org: string, userId: string, exercice: number, valeurs: Saisies, source: string | null, aujourdhui: string): Promise<void> {
  if (!Number.isInteger(exercice) || exercice < EXERCICE_MIN || exercice >= Number(aujourdhui.slice(0, 4))) throw new Error("Seul un exercice terminé se saisit.");
  const avant = await referenceDe(org, exercice);
  const champs = { valeurs, source: source?.trim().slice(0, 200) || null, saisiParUserId: userId };
  const [l] = await db
    .insert(bilansReference)
    .values({ id: newId(), organizationId: org, exercice, ...champs })
    .onConflictDoUpdate({ target: [bilansReference.organizationId, bilansReference.exercice], set: { ...champs, updatedAt: new Date(), deletedAt: null, version: sql`${bilansReference.version} + 1` } })
    .returning({ id: bilansReference.id });
  await tracerPour(org, userId, { action: "bilan.reference", entite: "bilan_reference", entiteId: l.id, avant: avant?.valeurs, apres: { exercice, ...valeurs } });
}

/** Le bilan général d'une période, comparé au point précédent. */
export const bilanGeneral = cache(async (org: string, exercice: number, decoupage: Choix["decoupage"], repere: Choix["repere"], aujourdhui: string): Promise<BilanGeneral> => {
  const p = periode(exercice, decoupage, aujourdhui);
  const q = pointPrecedent(p, repere);
  const debut = await debutDonnees(org);
  const flux = couverture(q, debut);
  const photo = couverture({ du: q.au, au: q.au }, debut);
  const complet = flux === "complete";
  const [actuel, avant, saisies, chiffreAffaires, chiffreAffairesAvant, poles, projets, meilleursClients] = await Promise.all([
    mesurer(org, p.du, p.au),
    mesurer(org, q.du, q.au),
    decoupage === "annee" ? referenceDe(org, q.exercice) : null,
    caParMois(org, p),
    complet ? caParMois(org, q) : null,
    parPole(org, p, q, complet),
    projetsDuBilan(org, p),
    meilleurs(org, p, q, complet),
  ]);
  const chiffres = CLES_BILAN.map((cle) =>
    comparer(cle, {
      valeur: actuel.mesures[cle] ?? null,
      avant: avant.mesures[cle] ?? null,
      couverture: definition(cle).nature === "photo" ? photo : flux,
      saisie: saisies?.valeurs[cle] ?? null,
      enCours: p.enCours,
    }),
  );
  return {
    periode: p,
    precedent: q,
    couverture: flux,
    incomplete: p.du < debut,
    debutDonnees: debut,
    saisies,
    chiffres,
    tendance: bulletin(chiffres, MINIMUM_TENDANCE),
    pannes: actuel.pannes,
    mois: moisDe(p),
    chiffreAffaires,
    chiffreAffairesAvant,
    poles,
    ...projets,
    meilleursClients,
  };
});

/** Les exercices à proposer : ceux qui portent des écritures ou des factures, et l'année en cours. */
export async function exercicesDuBilan(org: string, aujourdhui: string): Promise<number[]> {
  const [l] = await db.execute<{ premiere: string | null }>(sql`
    select extract(year from least((select min(date_ecriture) from ecritures where organization_id = ${org}),
      (select min(date_piece) from pieces_commerciales where organization_id = ${org} and deleted_at is null)))::text as premiere`);
  const courant = Number(aujourdhui.slice(0, 4));
  const premier = Math.max(EXERCICE_MIN, courant - 5, Math.min(courant - 1, Number(l?.premiere ?? courant)));
  return Array.from({ length: courant - premier + 1 }, (_, i) => courant - i);
}

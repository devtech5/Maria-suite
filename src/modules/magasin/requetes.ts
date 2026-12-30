import "server-only";

import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, notInArray, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { newId } from "@/lib/ids";
import { formaterQuantite, quantiteValide, type CodeUnite } from "@/lib/quantite";
import { prochainNumero, type Transaction } from "@/lib/sequences";
import { creerArticleDans } from "@/modules/catalogue/creation";
import { articles } from "@/modules/catalogue/schema";
import { notifier } from "@/modules/communication/notifications";
import { employees } from "@/modules/personnes/schema";
import { projets } from "@/modules/projets/schema";
import { membresProjet } from "@/modules/projets/terrain-schema";
import { creerDepotDans, enregistrerMouvementDans } from "@/modules/stock/creation";
import { mouvementsStock } from "@/modules/stock/schema";
import { estJour } from "@/modules/taches/rapports-regles";

import {
  LIBELLE_SENS,
  NATURES,
  TEXTE_MAX,
  conduit,
  estNature,
  etatStock,
  normaliserLignes,
  peutAnnuler,
  peutDecider,
  refusArticle,
  refusQuantites,
  resteDehors,
  tient,
  voitSite,
  type ActeurMagasin,
  type Etat,
  type EtatStock,
  type LigneSaisie,
  type Nature,
  type Sens,
  type StatutBon,
} from "./regles";
import { bonsMagasin, lignesBonMagasin, magasiniersSite, sitesProjet } from "./schema";

/**
 * Magasins de chantier, côté base. L'entreprise en premier argument, toujours.
 * Les gestes vérifient ici, sur l'acteur, ce qu'il peut faire du site.
 */

export const ORIGINE_BON = "bon_magasin";
const ORIGINE_ANNULATION = "mouvement_annule";

const lien = (id: string) => `/magasin/bons/${id}`;
const propre = (v: string | null | undefined, max = TEXTE_MAX): string | null => {
  const t = (v ?? "").trim();
  return t ? t.slice(0, max) : null;
};

// -------------------------------------------------------------------- sites

export interface SiteVu {
  id: string;
  nom: string;
  localite: string | null;
  depotId: string;
  actif: boolean;
  projetId: string;
  projetCode: string;
  projetNom: string;
  projetOuvert: boolean;
  magasiniers: { userId: string; nom: string }[];
  /** Chef de projet et conducteur de travaux : ceux qui acceptent les bons. */
  responsables: string[];
}

export const nomComplet = (s: { nom: string; projetNom: string }): string => (s.nom === s.projetNom ? s.nom : `${s.projetNom} · ${s.nom}`);
const ouvert = (statut: string) => statut !== "termine" && statut !== "annule";

/** Chef de projet et superviseur en poste, par projet. */
async function responsablesParProjet(organizationId: string, projetIds: readonly string[]): Promise<Map<string, string[]>> {
  const parProjet = new Map<string, string[]>();
  if (projetIds.length === 0) return parProjet;
  const [chefs, superviseurs] = await Promise.all([
    db.select({ projetId: projets.id, userId: projets.responsableUserId }).from(projets).where(and(eq(projets.organizationId, organizationId), inArray(projets.id, [...projetIds]))),
    db
      .select({ projetId: membresProjet.projetId, userId: sql<string | null>`coalesce(${membresProjet.userId}, ${employees.userId})` })
      .from(membresProjet)
      .leftJoin(employees, eq(employees.id, membresProjet.employeeId))
      .where(
        and(
          eq(membresProjet.organizationId, organizationId),
          inArray(membresProjet.projetId, [...projetIds]),
          eq(membresProjet.role, "superviseur"),
          eq(membresProjet.actif, true),
          isNull(membresProjet.deletedAt),
        ),
      ),
  ]);
  for (const { projetId, userId } of [...chefs, ...superviseurs]) {
    if (!userId) continue;
    const liste = parProjet.get(projetId) ?? [];
    if (!liste.includes(userId)) parProjet.set(projetId, [...liste, userId]);
  }
  return parProjet;
}

/** Tous les sites de l'entreprise, avec qui les tient et qui les conduit. */
export async function sitesDe(organizationId: string): Promise<SiteVu[]> {
  const lignes = await db
    .select({ s: sitesProjet, code: projets.code, projet: projets.nom, statut: projets.statut })
    .from(sitesProjet)
    .innerJoin(projets, eq(projets.id, sitesProjet.projetId))
    .where(and(eq(sitesProjet.organizationId, organizationId), isNull(sitesProjet.deletedAt), isNull(projets.deletedAt)))
    .orderBy(asc(projets.nom), asc(sitesProjet.nom));
  if (lignes.length === 0) return [];
  const [responsables, tenus] = await Promise.all([
    responsablesParProjet(organizationId, [...new Set(lignes.map((l) => l.s.projetId))]),
    db
      .select({ siteId: magasiniersSite.siteId, userId: users.id, nom: users.fullName })
      .from(magasiniersSite)
      .innerJoin(users, eq(users.id, magasiniersSite.userId))
      .where(and(eq(magasiniersSite.organizationId, organizationId), isNull(magasiniersSite.deletedAt)))
      .orderBy(asc(users.fullName)),
  ]);
  return lignes.map(({ s, code, projet, statut }) => ({
    id: s.id,
    nom: s.nom,
    localite: s.localite,
    depotId: s.depotId,
    actif: s.actif,
    projetId: s.projetId,
    projetCode: code,
    projetNom: projet,
    projetOuvert: ouvert(statut),
    magasiniers: tenus.filter((m) => m.siteId === s.id).map(({ userId, nom }) => ({ userId, nom })),
    responsables: responsables.get(s.projetId) ?? [],
  }));
}

async function siteOuvert(organizationId: string, siteId: string): Promise<SiteVu> {
  const site = (await sitesDe(organizationId)).find((s) => s.id === siteId);
  if (!site) throw new Error("Site introuvable.");
  if (!site.actif) throw new Error(`Le magasin « ${nomComplet(site)} » est fermé.`);
  return site;
}

export interface ProjetConduit {
  id: string;
  code: string;
  nom: string;
}

/** Les projets ouverts dont l'acteur peut organiser les magasins. */
export async function projetsConduits(organizationId: string, acteur: ActeurMagasin): Promise<ProjetConduit[]> {
  const liste = await db
    .select({ id: projets.id, code: projets.code, nom: projets.nom })
    .from(projets)
    .where(and(eq(projets.organizationId, organizationId), isNull(projets.deletedAt), notInArray(projets.statut, ["termine", "annule"])))
    .orderBy(asc(projets.nom));
  if (acteur.superviser) return liste;
  const responsables = await responsablesParProjet(organizationId, liste.map((p) => p.id));
  return liste.filter((p) => responsables.get(p.id)?.includes(acteur.userId));
}

async function exigerProjet(organizationId: string, acteur: ActeurMagasin, projetId: string): Promise<ProjetConduit> {
  const p = (await projetsConduits(organizationId, acteur)).find((x) => x.id === projetId);
  if (!p) throw new Error("Ce projet est clos, ou vous ne le conduisez pas.");
  return p;
}

/** Ouvre un site du projet : son magasin naît avec lui. */
export async function ouvrirSitePour(organizationId: string, acteur: ActeurMagasin, saisie: { projetId: string; nom: string; localite: string; magasiniers: readonly string[] }): Promise<{ id: string; nom: string }> {
  const nom = propre(saisie.nom, 120);
  if (!nom || nom.length < 2) throw new Error("Nommez le site : quartier, bâtiment, village…");
  const projet = await exigerProjet(organizationId, acteur, saisie.projetId);
  const id = newId();
  await db.transaction(async (tx) => {
    // Le verrou du projet : deux ouvertures simultanées ne créent pas deux fois le même site.
    await tx.select({ id: projets.id }).from(projets).where(eq(projets.id, projet.id)).for("update");
    const [double] = await tx
      .select({ id: sitesProjet.id })
      .from(sitesProjet)
      .where(and(eq(sitesProjet.projetId, projet.id), sql`lower(${sitesProjet.nom}) = lower(${nom})`, isNull(sitesProjet.deletedAt)));
    if (double) throw new Error(`« ${nom} » existe déjà pour ce projet.`);
    const depot = await creerDepotDans(tx, organizationId, { nom: `${projet.nom} · ${nom}`.slice(0, 200), type: "magasin", ville: propre(saisie.localite, 120), parDefaut: false }, acteur.userId);
    await tx.insert(sitesProjet).values({ id, organizationId, projetId: projet.id, nom, localite: propre(saisie.localite, 120), depotId: depot.id });
  });
  await tracerPour(organizationId, acteur.userId, { action: "magasin.site.ouvrir", entite: "site_projet", entiteId: id, apres: { projet: projet.code, nom } });
  for (const userId of new Set(saisie.magasiniers)) await affecterPour(organizationId, acteur, id, userId);
  return { id, nom };
}

/** Ferme ou rouvre un magasin. Un magasin ne se ferme que vide, sans bon en attente ni matériel dehors. */
export async function basculerSitePour(organizationId: string, acteur: ActeurMagasin, siteId: string): Promise<{ nom: string; actif: boolean }> {
  const site = (await sitesDe(organizationId)).find((s) => s.id === siteId);
  if (!site || !conduit(acteur, site)) throw new Error("Site introuvable.");
  if (site.actif) {
    const [attente, stock, dehors] = await Promise.all([bonsDe(organizationId, [siteId], { statut: "a_accepter" }), stockDe(organizationId, [site]), materielDehors(organizationId, [siteId])]);
    if (attente.length) throw new Error("Un bon attend encore d'être accepté : décidez-le d'abord.");
    if (stock.some((l) => l.reste !== 0)) throw new Error("Le magasin n'est pas vide : envoyez ce qui reste vers un autre site, ou sortez-le.");
    if (dehors.length) throw new Error("Du matériel prêté n'est pas rendu.");
  }
  await db.update(sitesProjet).set({ actif: !site.actif, updatedAt: new Date(), version: sql`${sitesProjet.version} + 1` }).where(and(eq(sitesProjet.organizationId, organizationId), eq(sitesProjet.id, siteId)));
  await tracerPour(organizationId, acteur.userId, { action: site.actif ? "magasin.site.fermer" : "magasin.site.rouvrir", entite: "site_projet", entiteId: siteId, apres: { nom: site.nom } });
  return { nom: nomComplet(site), actif: !site.actif };
}

export interface MagasinierChoix {
  userId: string;
  nom: string;
}

/** Les comptes dont le rôle permet de tenir un magasin. */
export async function magasiniersPossibles(organizationId: string): Promise<MagasinierChoix[]> {
  const ids = await utilisateursAyantDroit(organizationId, "magasin.tenir");
  if (ids.length === 0) return [];
  return db
    .select({ userId: users.id, nom: users.fullName })
    .from(users)
    .innerJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.organizationId, organizationId), eq(memberships.isOwner, false)))
    .where(and(inArray(users.id, ids), eq(users.status, "actif")))
    .orderBy(asc(users.fullName));
}

export async function affecterPour(organizationId: string, acteur: ActeurMagasin, siteId: string, userId: string): Promise<{ nom: string; site: string }> {
  const site = await siteOuvert(organizationId, siteId);
  if (!conduit(acteur, site)) throw new Error("L'affectation revient au chef de projet.");
  const choix = (await magasiniersPossibles(organizationId)).find((m) => m.userId === userId);
  if (!choix) throw new Error("Ce compte n'a pas le rôle Magasinier.");
  if (tient({ userId, superviser: false }, site)) throw new Error(`${choix.nom} tient déjà ce magasin.`);
  await db.insert(magasiniersSite).values({ id: newId(), organizationId, siteId, userId, affecteParUserId: acteur.userId }).onConflictDoNothing();
  await tracerPour(organizationId, acteur.userId, { action: "magasin.affecter", entite: "site_projet", entiteId: siteId, apres: { magasinier: choix.nom, site: nomComplet(site) } });
  if (userId !== acteur.userId) await notifier(organizationId, [userId], { categorie: "magasin", titre: `📦 Magasin confié : ${nomComplet(site)}`, corps: `Vous tenez désormais ce magasin${site.localite ? `, à ${site.localite}` : ""}.`, lien: "/magasin" });
  return { nom: choix.nom, site: nomComplet(site) };
}

export async function retirerPour(organizationId: string, acteur: ActeurMagasin, siteId: string, userId: string): Promise<{ nom: string }> {
  const site = (await sitesDe(organizationId)).find((s) => s.id === siteId);
  const m = site?.magasiniers.find((x) => x.userId === userId);
  if (!site || !m || !conduit(acteur, site)) throw new Error("Affectation introuvable.");
  await db
    .update(magasiniersSite)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(magasiniersSite.organizationId, organizationId), eq(magasiniersSite.siteId, siteId), eq(magasiniersSite.userId, userId), isNull(magasiniersSite.deletedAt)));
  await tracerPour(organizationId, acteur.userId, { action: "magasin.retirer", entite: "site_projet", entiteId: siteId, avant: { magasinier: m.nom, site: nomComplet(site) } });
  return { nom: m.nom };
}

// ----------------------------------------------------------------- articles

export interface ArticleMagasin {
  id: string;
  reference: string;
  designation: string;
  unite: CodeUnite;
  conditionnement: string | null;
  materiel: boolean;
  seuil: number;
}

const CHAMPS_ARTICLE = { id: articles.id, reference: articles.reference, designation: articles.designation, unite: articles.unite, conditionnement: articles.conditionnement, materiel: articles.materiel, seuil: articles.seuilAlerte };

/** Le catalogue, sans aucun prix. */
export async function articlesMagasin(organizationId: string): Promise<ArticleMagasin[]> {
  return db
    .select(CHAMPS_ARTICLE)
    .from(articles)
    .where(and(eq(articles.organizationId, organizationId), eq(articles.actif, true), eq(articles.suiviStock, true), isNull(articles.deletedAt)))
    .orderBy(asc(articles.designation));
}

/** Nature (matériel ou matériau) et seuil d'alerte : ce que le magasin règle d'un article. */
export async function reglerArticlePour(organizationId: string, userId: string, articleId: string, r: { seuil: number; materiel: boolean }): Promise<string> {
  const [a] = await db.select(CHAMPS_ARTICLE).from(articles).where(and(eq(articles.organizationId, organizationId), eq(articles.id, articleId), isNull(articles.deletedAt)));
  if (!a) throw new Error("Article introuvable.");
  if (r.seuil !== 0 && !quantiteValide(r.seuil, a.unite)) throw new Error(`« ${a.designation} » se compte en entiers.`);
  if (a.materiel && !r.materiel) {
    const sites = await sitesDe(organizationId);
    if ((await materielDehors(organizationId, sites.map((s) => s.id))).some((p) => p.articleId === articleId)) throw new Error(`« ${a.designation} » est prêté : attendez son retour.`);
  }
  await db.update(articles).set({ seuilAlerte: r.seuil, materiel: r.materiel, updatedAt: new Date(), version: sql`${articles.version} + 1` }).where(eq(articles.id, articleId));
  await tracerPour(organizationId, userId, { action: "article.modifier", entite: "article", entiteId: articleId, avant: { seuil: a.seuil, materiel: a.materiel }, apres: r });
  return a.designation;
}

export interface LigneStock extends ArticleMagasin {
  siteId: string;
  entre: number;
  sorti: number;
  reste: number;
  etat: EtatStock;
}

/** Entré, sorti, reste, par site et par article. Un bon annulé et son contre-mouvement ne gonflent ni l'entrée ni la sortie. */
export async function stockDe(organizationId: string, sites: readonly Pick<SiteVu, "id" | "depotId">[]): Promise<LigneStock[]> {
  if (sites.length === 0) return [];
  const vivant = sql`${mouvementsStock.annuleLe} is null and ${mouvementsStock.origineType} is distinct from ${ORIGINE_ANNULATION}`;
  const lignes = await db
    .select({
      ...CHAMPS_ARTICLE,
      depotId: mouvementsStock.depotId,
      entre: sql<string>`coalesce(sum(${mouvementsStock.quantite}) filter (where ${mouvementsStock.quantite} > 0 and ${vivant}), 0)`,
      sorti: sql<string>`coalesce(-sum(${mouvementsStock.quantite}) filter (where ${mouvementsStock.quantite} < 0 and ${vivant}), 0)`,
      reste: sql<string>`sum(${mouvementsStock.quantite})`,
    })
    .from(mouvementsStock)
    .innerJoin(articles, eq(articles.id, mouvementsStock.articleId))
    .where(and(eq(mouvementsStock.organizationId, organizationId), inArray(mouvementsStock.depotId, sites.map((s) => s.depotId)), isNull(mouvementsStock.deletedAt)))
    .groupBy(articles.id, mouvementsStock.depotId)
    .orderBy(asc(articles.designation));
  const siteDuDepot = new Map(sites.map((s) => [s.depotId, s.id]));
  return lignes.map(({ depotId, entre, sorti, reste, ...a }) => ({ ...a, siteId: siteDuDepot.get(depotId)!, entre: Number(entre), sorti: Number(sorti), reste: Number(reste), etat: etatStock(Number(reste), a.seuil) }));
}

// --------------------------------------------------------------------- bons

const auteurs = alias(users, "auteurs");
const decideurs = alias(users, "decideurs");
const origines = alias(bonsMagasin, "origines");

export interface LigneBonVue {
  id: string;
  articleId: string;
  reference: string;
  designation: string;
  unite: CodeUnite;
  conditionnement: string | null;
  materiel: boolean;
  quantite: number;
  quantiteAcceptee: number | null;
  etat: Etat | null;
  observation: string | null;
}

export interface BonVu {
  id: string;
  numero: string;
  sens: Sens;
  nature: Nature;
  siteId: string;
  jour: string;
  tiersNom: string | null;
  reference: string | null;
  motif: string | null;
  retourPrevu: string | null;
  autreSiteId: string | null;
  bonOrigineId: string | null;
  origineNumero: string | null;
  statut: StatutBon;
  etabliParUserId: string | null;
  etabliPar: string | null;
  etabliLe: Date;
  decidePar: string | null;
  decideParUserId: string | null;
  decideLe: Date | null;
  decisionNote: string | null;
  lignes: LigneBonVue[];
}

export interface FiltreBons {
  sens?: Sens;
  statut?: StatutBon;
  siteId?: string;
  du?: string;
  au?: string;
  limite?: number;
}

async function lireBons(organizationId: string, condition: SQL | undefined, limite: number): Promise<BonVu[]> {
  const tetes = await db
    .select({ b: bonsMagasin, etabliPar: auteurs.fullName, decidePar: decideurs.fullName, origineNumero: origines.numero })
    .from(bonsMagasin)
    .leftJoin(auteurs, eq(auteurs.id, bonsMagasin.etabliParUserId))
    .leftJoin(decideurs, eq(decideurs.id, bonsMagasin.decideParUserId))
    .leftJoin(origines, eq(origines.id, bonsMagasin.bonOrigineId))
    .where(and(eq(bonsMagasin.organizationId, organizationId), isNull(bonsMagasin.deletedAt), condition))
    .orderBy(desc(bonsMagasin.jour), desc(bonsMagasin.createdAt))
    .limit(limite);
  if (tetes.length === 0) return [];
  const lignes = await db
    .select({ l: lignesBonMagasin, a: CHAMPS_ARTICLE })
    .from(lignesBonMagasin)
    .innerJoin(articles, eq(articles.id, lignesBonMagasin.articleId))
    .where(and(eq(lignesBonMagasin.organizationId, organizationId), inArray(lignesBonMagasin.bonId, tetes.map((t) => t.b.id))))
    .orderBy(asc(lignesBonMagasin.rang));
  const parBon = new Map<string, LigneBonVue[]>();
  for (const { l, a } of lignes) {
    const vue = { id: l.id, articleId: a.id, reference: a.reference, designation: a.designation, unite: a.unite, conditionnement: a.conditionnement, materiel: a.materiel, quantite: l.quantite, quantiteAcceptee: l.quantiteAcceptee, etat: l.etat, observation: l.observation };
    parBon.set(l.bonId, [...(parBon.get(l.bonId) ?? []), vue]);
  }
  return tetes.map(({ b, etabliPar, decidePar, origineNumero }) => ({
    id: b.id,
    numero: b.numero,
    sens: b.sens,
    nature: b.nature,
    siteId: b.siteId,
    jour: b.jour,
    tiersNom: b.tiersNom,
    reference: b.reference,
    motif: b.motif,
    retourPrevu: b.retourPrevu,
    autreSiteId: b.autreSiteId,
    bonOrigineId: b.bonOrigineId,
    origineNumero,
    statut: b.statut,
    etabliParUserId: b.etabliParUserId,
    etabliPar,
    etabliLe: b.createdAt,
    decidePar,
    decideParUserId: b.decideParUserId,
    decideLe: b.decideLe,
    decisionNote: b.decisionNote,
    lignes: parBon.get(b.id) ?? [],
  }));
}

export async function bonsDe(organizationId: string, siteIds: readonly string[], f: FiltreBons = {}): Promise<BonVu[]> {
  const visibles = f.siteId ? siteIds.filter((id) => id === f.siteId) : [...siteIds];
  if (visibles.length === 0) return [];
  return lireBons(
    organizationId,
    and(
      inArray(bonsMagasin.siteId, visibles),
      f.sens ? eq(bonsMagasin.sens, f.sens) : undefined,
      f.statut ? eq(bonsMagasin.statut, f.statut) : undefined,
      f.du ? gte(bonsMagasin.jour, f.du) : undefined,
      f.au ? lte(bonsMagasin.jour, f.au) : undefined,
    ),
    f.limite ?? 300,
  );
}

/** Un bon, s'il est d'un site que l'acteur voit. */
export async function bonPour(organizationId: string, siteIds: readonly string[], id: string): Promise<BonVu | null> {
  if (siteIds.length === 0) return null;
  const [b] = await lireBons(organizationId, and(eq(bonsMagasin.id, id), inArray(bonsMagasin.siteId, [...siteIds])), 1);
  return b ?? null;
}

/** Les bons nés d'un autre : retours d'un prêt, arrivée d'un envoi. Le numéro et l'état seulement, l'autre site peut ne pas être le sien. */
export async function suitesDe(organizationId: string, bonId: string): Promise<{ id: string; numero: string; siteId: string; statut: StatutBon; jour: string }[]> {
  return db
    .select({ id: bonsMagasin.id, numero: bonsMagasin.numero, siteId: bonsMagasin.siteId, statut: bonsMagasin.statut, jour: bonsMagasin.jour })
    .from(bonsMagasin)
    .where(and(eq(bonsMagasin.organizationId, organizationId), eq(bonsMagasin.bonOrigineId, bonId), isNull(bonsMagasin.deletedAt)))
    .orderBy(asc(bonsMagasin.createdAt));
}

/** Par mois du calendrier : combien de bons acceptés, par site et par sens. */
export async function compterBons(organizationId: string, siteIds: readonly string[], du: string, au: string): Promise<{ siteId: string; sens: Sens; nombre: number }[]> {
  if (siteIds.length === 0) return [];
  const lignes = await db
    .select({ siteId: bonsMagasin.siteId, sens: bonsMagasin.sens, nombre: sql<string>`count(*)` })
    .from(bonsMagasin)
    .where(and(eq(bonsMagasin.organizationId, organizationId), inArray(bonsMagasin.siteId, [...siteIds]), eq(bonsMagasin.statut, "accepte"), gte(bonsMagasin.jour, du), lte(bonsMagasin.jour, au), isNull(bonsMagasin.deletedAt)))
    .groupBy(bonsMagasin.siteId, bonsMagasin.sens);
  return lignes.map((l) => ({ ...l, nombre: Number(l.nombre) }));
}

// --------------------------------------------------------- matériel dehors

export interface PretVu {
  bonId: string;
  numero: string;
  siteId: string;
  jour: string;
  detenteur: string | null;
  retourPrevu: string | null;
  articleId: string;
  designation: string;
  unite: CodeUnite;
  prete: number;
  /** Rendu et accepté. */
  rendu: number;
  /** Rendu, en attente d'acceptation. */
  enAttente: number;
  /** Encore à rendre, retours en attente déduits. */
  reste: number;
}

type Lecteur = typeof db | Transaction;

/** Chaque matériel prêté et pas encore entièrement rendu. `tous` garde aussi ce qui est rendu mais attend d'être accepté. */
export async function materielDehors(organizationId: string, siteIds: readonly string[], options: { bonId?: string; lecteur?: Lecteur } = {}): Promise<PretVu[]> {
  if (siteIds.length === 0) return [];
  const lecteur = options.lecteur ?? db;
  const lignes = await lecteur
    .select({
      bonId: bonsMagasin.id,
      numero: bonsMagasin.numero,
      siteId: bonsMagasin.siteId,
      jour: bonsMagasin.jour,
      detenteur: bonsMagasin.tiersNom,
      retourPrevu: bonsMagasin.retourPrevu,
      articleId: articles.id,
      designation: articles.designation,
      unite: articles.unite,
      prete: lignesBonMagasin.quantiteAcceptee,
    })
    .from(bonsMagasin)
    .innerJoin(lignesBonMagasin, eq(lignesBonMagasin.bonId, bonsMagasin.id))
    .innerJoin(articles, eq(articles.id, lignesBonMagasin.articleId))
    .where(
      and(
        eq(bonsMagasin.organizationId, organizationId),
        inArray(bonsMagasin.siteId, [...siteIds]),
        eq(bonsMagasin.nature, "pret"),
        eq(bonsMagasin.statut, "accepte"),
        isNull(bonsMagasin.deletedAt),
        options.bonId ? eq(bonsMagasin.id, options.bonId) : undefined,
      ),
    )
    .orderBy(asc(bonsMagasin.retourPrevu), asc(bonsMagasin.jour), asc(lignesBonMagasin.rang));
  if (lignes.length === 0) return [];
  const retours = await lecteur
    .select({ pret: bonsMagasin.bonOrigineId, articleId: lignesBonMagasin.articleId, statut: bonsMagasin.statut, quantite: lignesBonMagasin.quantite, acceptee: lignesBonMagasin.quantiteAcceptee })
    .from(bonsMagasin)
    .innerJoin(lignesBonMagasin, eq(lignesBonMagasin.bonId, bonsMagasin.id))
    .where(and(eq(bonsMagasin.organizationId, organizationId), eq(bonsMagasin.nature, "retour"), inArray(bonsMagasin.statut, ["accepte", "a_accepter"]), isNull(bonsMagasin.deletedAt), inArray(bonsMagasin.bonOrigineId, [...new Set(lignes.map((l) => l.bonId))])));
  return lignes
    .map((l) => {
      const siens = retours.filter((r) => r.pret === l.bonId && r.articleId === l.articleId);
      const rendu = siens.filter((r) => r.statut === "accepte").reduce((s, r) => s + (r.acceptee ?? 0), 0);
      const enAttente = siens.filter((r) => r.statut === "a_accepter").reduce((s, r) => s + r.quantite, 0);
      const prete = l.prete ?? 0;
      return { ...l, prete, rendu, enAttente, reste: resteDehors(prete, rendu + enAttente) };
    })
    .filter((l) => l.prete > l.rendu);
}

// ------------------------------------------------------------ établir un bon

export interface SaisieBon {
  siteId: string;
  nature: string;
  jour: string;
  tiersNom?: string;
  reference?: string;
  motif?: string;
  retourPrevu?: string;
  autreSiteId?: string;
  bonOrigineId?: string;
  lignes: unknown;
}

const PREFIXE: Record<Sens, string> = { entree: "BE", sortie: "BS" };
const numeroter = (tx: Transaction, organizationId: string, sens: Sens, jour: string) =>
  prochainNumero(tx, organizationId, { cle: `bon_magasin:${sens}`, prefix: `${PREFIXE[sens]}-${jour.slice(0, 4)}-`, padding: 5, periode: jour.slice(0, 4) });

/** Qui prévenir d'un bon à accepter : qui conduit le chantier ; sinon la supervision. Jamais l'auteur. */
async function aPrevenir(organizationId: string, site: SiteVu, nature: Nature, auteur: string | null): Promise<string[]> {
  const proches = [...site.responsables, ...(nature === "transfert_recu" ? site.magasiniers.map((m) => m.userId) : [])].filter((u) => u !== auteur);
  if (proches.length) return [...new Set(proches)];
  return (await utilisateursAyantDroit(organizationId, "magasin.superviser")).filter((u) => u !== auteur);
}

const resume = (lignes: readonly { designation: string; unite: CodeUnite; quantite: number }[]) =>
  lignes
    .map((l) => `${l.designation} : ${formaterQuantite(l.quantite, l.unite)}`)
    .join(", ")
    .slice(0, 280);

export async function etablirBonPour(organizationId: string, acteur: ActeurMagasin, saisie: SaisieBon, aujourdhui: string): Promise<{ id: string; numero: string }> {
  const { nature } = saisie;
  if (!estNature(nature) || nature === "transfert_recu") throw new Error("Choisissez la nature du bon.");
  const { sens } = NATURES[nature];
  if (!estJour(saisie.jour) || saisie.jour > aujourdhui) throw new Error("La date du bon ne peut pas être à venir.");
  const site = await siteOuvert(organizationId, saisie.siteId);
  if (!voitSite(acteur, site)) throw new Error("Vous ne tenez pas ce magasin.");
  const lignes = normaliserLignes(saisie.lignes, nature);
  let tiersNom = propre(saisie.tiersNom, 160);
  const motif = propre(saisie.motif);
  if ((nature === "livraison" || nature === "chantier" || nature === "pret") && !tiersNom) throw new Error(nature === "livraison" ? "Indiquez le fournisseur." : "Indiquez à qui la remise est faite.");
  if ((nature === "perte" || nature === "inventaire") && !motif) throw new Error("Indiquez le motif.");
  const retourPrevu = nature === "pret" ? propre(saisie.retourPrevu, 10) : null;
  if (retourPrevu && (!estJour(retourPrevu) || retourPrevu < saisie.jour)) throw new Error("Le retour prévu précède la sortie.");

  let autreSiteId: string | null = null;
  if (nature === "transfert") {
    if (!saisie.autreSiteId || saisie.autreSiteId === site.id) throw new Error("Choisissez le site qui reçoit.");
    autreSiteId = (await siteOuvert(organizationId, saisie.autreSiteId)).id;
  }
  const bonOrigineId = nature === "retour" ? (saisie.bonOrigineId ?? "") : null;

  const id = newId();
  const { numero, detail } = await db.transaction(async (tx) => {
    if (bonOrigineId !== null) {
      tiersNom = await verifierRetour(tx, organizationId, site.id, bonOrigineId, lignes, tiersNom);
    }
    const resolues = await resoudreArticles(tx, organizationId, acteur.userId, nature, lignes);
    const num = await numeroter(tx, organizationId, sens, saisie.jour);
    await tx.insert(bonsMagasin).values({
      id,
      organizationId,
      numero: num,
      sens,
      nature,
      siteId: site.id,
      jour: saisie.jour,
      tiersNom,
      reference: propre(saisie.reference, 120),
      motif,
      retourPrevu,
      autreSiteId,
      bonOrigineId,
      etabliParUserId: acteur.userId,
    });
    await tx.insert(lignesBonMagasin).values(resolues.map((l, i) => ({ id: newId(), organizationId, bonId: id, rang: i + 1, articleId: l.articleId, quantite: l.quantite, etat: l.etat, observation: l.observation })));
    return { numero: num, detail: resume(resolues) };
  });
  await tracerPour(organizationId, acteur.userId, { action: "magasin.bon.etablir", entite: ORIGINE_BON, entiteId: id, apres: { numero, nature, site: nomComplet(site), lignes: lignes.length } });
  await notifier(organizationId, await aPrevenir(organizationId, site, nature, acteur.userId), { categorie: "magasin", titre: `📦 ${LIBELLE_SENS[sens]} à accepter : ${nomComplet(site)}`, corps: `${numero} · ${detail}`, lien: lien(id) });
  return { id, numero };
}

/** Un retour se lit sur son prêt, verrouillé : deux retours simultanés ne rendent pas deux fois la même bétonnière. */
async function verifierRetour(tx: Transaction, organizationId: string, siteId: string, pretId: string, lignes: readonly LigneSaisie[], tiersNom: string | null): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(pretId)) throw new Error("Choisissez le prêt dont le matériel revient.");
  const [pret] = await tx
    .select({ tiersNom: bonsMagasin.tiersNom })
    .from(bonsMagasin)
    .where(and(eq(bonsMagasin.organizationId, organizationId), eq(bonsMagasin.id, pretId), eq(bonsMagasin.siteId, siteId), eq(bonsMagasin.nature, "pret"), eq(bonsMagasin.statut, "accepte")))
    .for("update");
  if (!pret) throw new Error("Choisissez le prêt dont le matériel revient.");
  const dehors = await materielDehors(organizationId, [siteId], { bonId: pretId, lecteur: tx });
  for (const l of lignes) {
    const p = dehors.find((d) => d.articleId === l.articleId);
    if (!p || p.reste === 0) throw new Error("Un article de ce bon n'est pas à rendre.");
    if (l.quantite > p.reste) throw new Error(`« ${p.designation} » : il reste ${formaterQuantite(p.reste, p.unite)} à rendre.`);
    if (!l.etat) throw new Error(`« ${p.designation} » : dites dans quel état il revient.`);
  }
  return tiersNom ?? pret.tiersNom;
}

type LigneResolue = LigneSaisie & { articleId: string; designation: string; unite: CodeUnite };

async function resoudreArticles(tx: Transaction, organizationId: string, userId: string, nature: Nature, lignes: readonly LigneSaisie[]): Promise<LigneResolue[]> {
  const ids = lignes.flatMap((l) => l.articleId ?? []);
  const connus = ids.length
    ? await tx
        .select(CHAMPS_ARTICLE)
        .from(articles)
        .where(and(eq(articles.organizationId, organizationId), inArray(articles.id, ids), eq(articles.actif, true), eq(articles.suiviStock, true), isNull(articles.deletedAt)))
    : [];
  const resolues: LigneResolue[] = [];
  for (const l of lignes) {
    if (l.nouveau) {
      const [meme] = await tx
        .select({ designation: articles.designation })
        .from(articles)
        .where(and(eq(articles.organizationId, organizationId), sql`lower(${articles.designation}) = lower(${l.nouveau.designation})`, isNull(articles.deletedAt)))
        .limit(1);
      if (meme) throw new Error(`« ${meme.designation} » existe déjà : choisissez-le dans la liste.`);
      const { id } = await creerArticleDans(tx, organizationId, { designation: l.nouveau.designation, unite: l.nouveau.unite, conditionnement: l.nouveau.conditionnement, materiel: l.nouveau.materiel, prixVente: 0 }, userId);
      resolues.push({ ...l, articleId: id, designation: l.nouveau.designation, unite: l.nouveau.unite });
      continue;
    }
    const a = connus.find((c) => c.id === l.articleId);
    if (!a) throw new Error("Un article n'existe plus : rechargez la page.");
    const refus = refusArticle(nature, a, l.quantite);
    if (refus) throw new Error(refus);
    resolues.push({ ...l, articleId: a.id, designation: a.designation, unite: a.unite });
  }
  return resolues;
}

// ------------------------------------------------------ accepter ou refuser

async function verrouiller(tx: Transaction, organizationId: string, id: string) {
  const [bon] = await tx
    .select()
    .from(bonsMagasin)
    .where(and(eq(bonsMagasin.organizationId, organizationId), eq(bonsMagasin.id, id), isNull(bonsMagasin.deletedAt)))
    .for("update");
  if (!bon) throw new Error("Bon introuvable.");
  const lignes = await tx
    .select({ l: lignesBonMagasin, a: CHAMPS_ARTICLE })
    .from(lignesBonMagasin)
    .innerJoin(articles, eq(articles.id, lignesBonMagasin.articleId))
    .where(eq(lignesBonMagasin.bonId, id))
    .orderBy(asc(lignesBonMagasin.rang));
  return { bon, lignes };
}

/** Coût unitaire de chaque article au départ : ce qui revient ou arrive garde sa valeur. */
async function coutsDuBon(tx: Transaction, organizationId: string, bonId: string): Promise<Map<string, number>> {
  const lignes = await tx
    .select({ articleId: mouvementsStock.articleId, cout: mouvementsStock.coutUnitaire })
    .from(mouvementsStock)
    .where(and(eq(mouvementsStock.organizationId, organizationId), eq(mouvementsStock.origineType, ORIGINE_BON), eq(mouvementsStock.origineId, bonId)));
  return new Map(lignes.map((l) => [l.articleId, l.cout]));
}

const TYPE_MOUVEMENT = { livraison: "reception", retour: "retour", transfert_recu: "transfert", inventaire: "ajustement", chantier: "ajustement", pret: "ajustement", transfert: "transfert", perte: "ajustement" } as const satisfies Record<Nature, string>;

export async function deciderBonPour(
  organizationId: string,
  acteur: ActeurMagasin,
  id: string,
  decision: { accepter: boolean; note?: string; quantites?: Readonly<Record<string, number>> },
): Promise<{ numero: string; arrivee: string | null }> {
  const sites = await sitesDe(organizationId);
  const note = propre(decision.note);
  const r = await db.transaction(async (tx) => {
    const { bon, lignes } = await verrouiller(tx, organizationId, id);
    const site = sites.find((s) => s.id === bon.siteId);
    if (!site || !voitSite(acteur, site)) throw new Error("Bon introuvable.");
    if (bon.statut !== "a_accepter") throw new Error(`${bon.numero} est déjà décidé.`);
    if (bon.etabliParUserId === acteur.userId) throw new Error("Vous avez établi ce bon : une autre personne doit l'accepter.");
    if (!peutDecider(acteur, site, bon)) throw new Error("L'acceptation revient au chef de projet ou au conducteur de travaux.");
    const autre = bon.autreSiteId ? sites.find((s) => s.id === bon.autreSiteId) : undefined;
    const effectueLe = new Date(`${bon.jour}T12:00:00Z`);
    const maintenant = new Date();
    const decide = { decideParUserId: acteur.userId, decideLe: maintenant, decisionNote: note, updatedAt: maintenant, version: sql`${bonsMagasin.version} + 1` };

    if (!decision.accepter) {
      if (!note || note.length < 3) throw new Error("Dites pourquoi vous refusez.");
      // L'arrivée refusée : la marchandise, déjà sortie de l'autre site, y revient.
      if (bon.nature === "transfert_recu" && autre) {
        const couts = await coutsDuBon(tx, organizationId, bon.bonOrigineId!);
        for (const { l } of lignes)
          await enregistrerMouvementDans(
            tx,
            organizationId,
            { depotId: autre.depotId, articleId: l.articleId, type: "transfert", quantite: l.quantite, coutUnitaire: couts.get(l.articleId) ?? 0, piece: bon.numero, origineType: ORIGINE_BON, origineId: bon.id, depotContrepartieId: site.depotId, groupeId: bon.bonOrigineId, motif: `Refusé à l'arrivée : ${note}`.slice(0, 200) },
            acteur.userId,
          );
      }
      await tx.update(bonsMagasin).set({ statut: "refuse", ...decide }).where(eq(bonsMagasin.id, id));
      return { bon, site, autre, arrivee: null, detail: "" };
    }

    const comptees = lignes.map(({ l, a }) => ({ id: l.id, articleId: a.id, designation: a.designation, unite: a.unite, etat: l.etat, observation: l.observation, quantite: l.quantite, acceptee: decision.quantites?.[l.id] ?? l.quantite }));
    const refus = refusQuantites(comptees, note);
    if (refus) throw new Error(refus);
    const couts = bon.bonOrigineId ? await coutsDuBon(tx, organizationId, bon.bonOrigineId) : null;
    const signe = bon.sens === "entree" ? 1 : -1;
    const motif = [NATURES[bon.nature].libelle, bon.tiersNom, bon.motif].filter(Boolean).join(" · ").slice(0, 200);
    for (const l of comptees) {
      await tx.update(lignesBonMagasin).set({ quantiteAcceptee: l.acceptee, updatedAt: maintenant }).where(eq(lignesBonMagasin.id, l.id));
      // Rendu hors service : le prêt est soldé, mais rien ne revient en rayon.
      if (l.acceptee === 0 || (bon.nature === "retour" && l.etat === "hors_service")) continue;
      await enregistrerMouvementDans(
        tx,
        organizationId,
        {
          depotId: site.depotId,
          articleId: l.articleId,
          type: TYPE_MOUVEMENT[bon.nature],
          quantite: signe * l.acceptee,
          coutUnitaire: couts?.get(l.articleId) ?? null,
          piece: bon.numero,
          origineType: ORIGINE_BON,
          origineId: bon.id,
          depotContrepartieId: autre?.depotId ?? null,
          groupeId: bon.bonOrigineId ?? bon.id,
          motif,
          effectueLe,
        },
        acteur.userId,
      );
    }
    await tx.update(bonsMagasin).set({ statut: "accepte", ...decide }).where(eq(bonsMagasin.id, id));

    let arrivee: { id: string; numero: string } | null = null;
    if (bon.nature === "transfert" && autre) {
      const partis = comptees.filter((l) => l.acceptee > 0);
      arrivee = { id: newId(), numero: await numeroter(tx, organizationId, "entree", bon.jour) };
      await tx.insert(bonsMagasin).values({ id: arrivee.id, organizationId, numero: arrivee.numero, sens: "entree", nature: "transfert_recu", siteId: autre.id, jour: bon.jour, tiersNom: nomComplet(site).slice(0, 160), reference: bon.reference, motif: bon.motif, autreSiteId: site.id, bonOrigineId: bon.id, etabliParUserId: bon.etabliParUserId });
      await tx.insert(lignesBonMagasin).values(partis.map((l, i) => ({ id: newId(), organizationId, bonId: arrivee!.id, rang: i + 1, articleId: l.articleId, quantite: l.acceptee, observation: l.observation })));
    }
    return { bon, site, autre, arrivee, detail: resume(comptees.map((l) => ({ ...l, quantite: l.acceptee }))) };
  });

  const verbe = decision.accepter ? "accepté" : "refusé";
  await tracerPour(organizationId, acteur.userId, { action: decision.accepter ? "magasin.bon.accepter" : "magasin.bon.refuser", entite: ORIGINE_BON, entiteId: id, apres: { numero: r.bon.numero, site: nomComplet(r.site), note } });
  if (r.bon.etabliParUserId) await notifier(organizationId, [r.bon.etabliParUserId], { categorie: "magasin", titre: `${decision.accepter ? "✅" : "⛔"} ${r.bon.numero} ${verbe} : ${nomComplet(r.site)}`, corps: note ?? r.detail, lien: lien(id) });
  if (r.arrivee && r.autre) await notifier(organizationId, await aPrevenir(organizationId, r.autre, "transfert_recu", r.bon.etabliParUserId), { categorie: "magasin", titre: `🚚 Arrivée à recevoir : ${nomComplet(r.autre)}`, corps: `${r.arrivee.numero}, de ${nomComplet(r.site)} · ${r.detail}`, lien: lien(r.arrivee.id) });
  return { numero: r.bon.numero, arrivee: r.arrivee?.numero ?? null };
}

/** Retire un bon qui attend, ou annule un bon accepté : chaque mouvement est compensé par son contraire, daté du jour. */
export async function annulerBonPour(organizationId: string, acteur: ActeurMagasin, id: string, motifSaisi: string): Promise<{ numero: string }> {
  const motif = propre(motifSaisi);
  if (!motif || motif.length < 3) throw new Error("Indiquez le motif de l'annulation.");
  const sites = await sitesDe(organizationId);
  const r = await db.transaction(async (tx) => {
    const { bon } = await verrouiller(tx, organizationId, id);
    const site = sites.find((s) => s.id === bon.siteId);
    if (!site || !voitSite(acteur, site)) throw new Error("Bon introuvable.");
    if (!peutAnnuler(acteur, site, bon)) throw new Error(bon.nature === "transfert_recu" ? "Une arrivée se refuse, elle ne s'annule pas." : "Vous ne pouvez pas annuler ce bon.");
    const maintenant = new Date();
    if (bon.statut === "accepte") {
      const suites = await tx
        .select({ id: bonsMagasin.id, numero: bonsMagasin.numero, statut: bonsMagasin.statut })
        .from(bonsMagasin)
        .where(and(eq(bonsMagasin.bonOrigineId, id), isNull(bonsMagasin.deletedAt), ne(bonsMagasin.statut, "annule")))
        .for("update");
      if (bon.nature === "pret" && suites.some((s) => s.statut !== "refuse")) throw new Error("Du matériel de ce prêt est déjà rendu : annulez d'abord son retour.");
      if (bon.nature === "transfert") {
        const recu = suites.find((s) => s.statut !== "a_accepter");
        if (recu) throw new Error(`${recu.numero} est déjà décidé à l'arrivée : faites un envoi en sens inverse.`);
        await tx.update(bonsMagasin).set({ statut: "annule", decisionNote: `Envoi annulé : ${motif}`.slice(0, TEXTE_MAX), updatedAt: maintenant }).where(inArray(bonsMagasin.id, suites.map((s) => s.id)));
      }
      const mouvements = await tx
        .select()
        .from(mouvementsStock)
        .where(and(eq(mouvementsStock.organizationId, organizationId), eq(mouvementsStock.origineType, ORIGINE_BON), eq(mouvementsStock.origineId, id), isNull(mouvementsStock.annuleLe), isNull(mouvementsStock.deletedAt)));
      for (const m of mouvements)
        await enregistrerMouvementDans(
          tx,
          organizationId,
          { depotId: m.depotId, articleId: m.articleId, type: m.type, quantite: -m.quantite, coutUnitaire: m.coutUnitaire, piece: `${m.piece}-A`, origineType: ORIGINE_ANNULATION, origineId: m.id, depotContrepartieId: m.depotContrepartieId, groupeId: m.groupeId, motif: `Annulation ${m.piece} : ${motif}`.slice(0, 200) },
          acteur.userId,
        );
      if (mouvements.length) await tx.update(mouvementsStock).set({ annuleLe: maintenant, motifAnnulation: motif, updatedAt: maintenant }).where(inArray(mouvementsStock.id, mouvements.map((m) => m.id)));
    }
    await tx.update(bonsMagasin).set({ statut: "annule", decisionNote: motif, decideParUserId: acteur.userId, decideLe: maintenant, updatedAt: maintenant, version: sql`${bonsMagasin.version} + 1` }).where(eq(bonsMagasin.id, id));
    return { bon, site };
  });
  await tracerPour(organizationId, acteur.userId, { action: "magasin.bon.annuler", entite: ORIGINE_BON, entiteId: id, apres: { numero: r.bon.numero, site: nomComplet(r.site), motif } });
  if (r.bon.etabliParUserId && r.bon.etabliParUserId !== acteur.userId) await notifier(organizationId, [r.bon.etabliParUserId], { categorie: "magasin", titre: `⛔ ${r.bon.numero} annulé : ${nomComplet(r.site)}`, corps: motif, lien: lien(id) });
  return { numero: r.bon.numero };
}

import "server-only";

import { aliasedTable, and, asc, desc, eq, exists, inArray, isNull, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { newId } from "@/lib/ids";
import { prochainNumero } from "@/lib/sequences";
import { notifier } from "@/modules/communication/notifications";
import { employees, services } from "@/modules/personnes/schema";

import {
  LIBELLE_STATUT,
  MOTIF_MAX,
  avancement,
  formatNumero,
  gestePermis,
  normaliserLignes,
  parDepartement,
  peutTraiter,
  statutApres,
  voitBesoin,
  type ActeurBesoin,
  type Geste,
  type StatutLigne,
} from "./regles";
import { expressionsBesoins, lignesBesoin } from "./schema";

/**
 * Expression de besoins, côté base. L'entreprise en premier argument,
 * toujours ; les droits du geste se vérifient ici, sur l'acteur.
 */

const lien = (id: string) => `/besoins/${id}`;

/** Départements de la fiche au Personnel liée au compte ; vide sans fiche ou sans service. */
export async function departementsDuCompte(organizationId: string, userId: string): Promise<{ id: string; libelle: string }[]> {
  return db
    .selectDistinct({ id: services.id, libelle: services.libelle })
    .from(employees)
    .innerJoin(services, and(eq(services.organizationId, employees.organizationId), eq(services.libelle, employees.service), isNull(services.deletedAt)))
    .where(and(eq(employees.organizationId, organizationId), eq(employees.userId, userId), eq(employees.actif, true), isNull(employees.deletedAt)));
}

/** Les comptes actifs de chaque département, par identifiant de service. */
export async function comptesParDepartement(organizationId: string): Promise<Map<string, Set<string>>> {
  const lignes = await db
    .select({ serviceId: services.id, userId: users.id })
    .from(employees)
    .innerJoin(services, and(eq(services.organizationId, employees.organizationId), eq(services.libelle, employees.service), isNull(services.deletedAt)))
    .innerJoin(memberships, and(eq(memberships.organizationId, employees.organizationId), eq(memberships.userId, employees.userId), eq(memberships.status, "actif")))
    .innerJoin(users, and(eq(users.id, employees.userId), eq(users.status, "actif")))
    .where(and(eq(employees.organizationId, organizationId), eq(employees.actif, true), isNull(employees.deletedAt)));
  const parService = new Map<string, Set<string>>();
  for (const l of lignes) parService.set(l.serviceId, (parService.get(l.serviceId) ?? new Set()).add(l.userId));
  return parService;
}

export interface DepartementChoix {
  id: string;
  libelle: string;
  /** Personne n'y a de compte : la demande va à la direction. */
  sansCompte: boolean;
}

export async function departementsPossibles(organizationId: string): Promise<DepartementChoix[]> {
  const [liste, comptes] = await Promise.all([
    db
      .select({ id: services.id, libelle: services.libelle })
      .from(services)
      .where(and(eq(services.organizationId, organizationId), eq(services.actif, true), isNull(services.deletedAt)))
      .orderBy(asc(services.ordre), asc(services.libelle)),
    comptesParDepartement(organizationId),
  ]);
  return liste.map((s) => ({ ...s, sansCompte: !comptes.has(s.id) }));
}

/**
 * Prévient un département d'une demande. Quand personne d'autre que le
 * demandeur n'y a de compte, la supervision est prévenue : aucune ligne
 * n'attend sans que quelqu'un le sache.
 */
async function prevenirDepartement(organizationId: string, serviceId: string, auteurs: readonly string[], n: { titre: string; corps: string; lien: string }) {
  const membres = [...((await comptesParDepartement(organizationId)).get(serviceId) ?? [])];
  let destinataires = membres.filter((u) => !auteurs.includes(u));
  if (destinataires.length === 0) destinataires = (await utilisateursAyantDroit(organizationId, "besoins.superviser")).filter((u) => !auteurs.includes(u));
  await notifier(organizationId, destinataires, { categorie: "besoin", ...n });
}

const resume = (ls: readonly { designation: string; quantite: number }[]) => ls.map((l) => `${l.quantite} × ${l.designation}`).join(", ");

/** Envoie un formulaire : numéro dans la transaction, puis chaque département prévenu une fois. */
export async function creerBesoinPour(
  organizationId: string,
  userId: string,
  saisie: { objet: string; lignes: unknown },
  maintenant = new Date(),
): Promise<{ id: string; numero: string; departements: string[] }> {
  const objet = saisie.objet.trim();
  if (objet.length < 2 || objet.length > 200) throw new Error("Indiquez l'objet de la demande (200 caractères au plus).");
  const lignes = normaliserLignes(saisie.lignes);
  const ids = [...new Set(lignes.map((l) => l.serviceId))];
  const connus = await db
    .select({ id: services.id, libelle: services.libelle })
    .from(services)
    .where(and(eq(services.organizationId, organizationId), inArray(services.id, ids), eq(services.actif, true), isNull(services.deletedAt)));
  const noms = new Map(connus.map((s) => [s.id, s.libelle]));
  if (noms.size !== ids.length) throw new Error("Un département choisi n'existe plus : rechargez la page.");

  const [[moi], [chez]] = await Promise.all([db.select({ nom: users.fullName }).from(users).where(eq(users.id, userId)), departementsDuCompte(organizationId, userId)]);
  const id = newId();
  const numero = await db.transaction(async (tx) => {
    const num = await prochainNumero(tx, organizationId, formatNumero(maintenant.getUTCFullYear()));
    await tx.insert(expressionsBesoins).values({ id, organizationId, numero: num, objet, demandeurUserId: userId, demandeurService: chez?.libelle ?? null });
    await tx.insert(lignesBesoin).values(
      lignes.map((l, i) => ({
        id: newId(),
        organizationId,
        besoinId: id,
        rang: i + 1,
        serviceId: l.serviceId,
        designation: l.designation,
        quantite: l.quantite,
        motif: l.motif || null,
        urgence: l.urgence,
      })),
    );
    return num;
  });
  await tracerPour(organizationId, userId, { action: "besoin.envoyer", entite: "expression_besoin", entiteId: id, apres: { numero, lignes: lignes.length, departements: [...noms.values()] } });
  for (const g of parDepartement(lignes)) {
    const urgent = g.lignes.some((l) => l.urgence === "urgente");
    await prevenirDepartement(organizationId, g.serviceId, [userId], {
      titre: `${urgent ? "🔴 Urgent · " : "📋 "}${numero} : ${g.lignes.length > 1 ? `${g.lignes.length} besoins` : "un besoin"} pour ${noms.get(g.serviceId)}`,
      corps: `${moi?.nom ?? "Un collaborateur"} demande : ${resume(g.lignes)}`,
      lien: lien(id),
    });
  }
  return { id, numero, departements: ids.map((s) => noms.get(s)!) };
}

const demandeurs = aliasedTable(users, "demandeurs");
const traitants = aliasedTable(users, "traitants");

export interface LigneVue {
  id: string;
  rang: number;
  serviceId: string;
  departement: string;
  designation: string;
  quantite: number;
  motif: string | null;
  urgence: (typeof lignesBesoin.$inferSelect)["urgence"];
  statut: StatutLigne;
  reponse: string | null;
  traitePar: string | null;
  traiteLe: Date | null;
}

export interface BesoinVue {
  id: string;
  numero: string;
  objet: string;
  demandeurUserId: string;
  demandeurNom: string;
  demandeurService: string | null;
  creeLe: Date;
  lignes: LigneVue[];
}

async function lire(organizationId: string, condition: SQL | undefined, limite: number): Promise<BesoinVue[]> {
  const tetes = await db
    .select({ b: expressionsBesoins, nom: demandeurs.fullName })
    .from(expressionsBesoins)
    .innerJoin(demandeurs, eq(demandeurs.id, expressionsBesoins.demandeurUserId))
    .where(and(eq(expressionsBesoins.organizationId, organizationId), isNull(expressionsBesoins.deletedAt), condition))
    .orderBy(desc(expressionsBesoins.createdAt))
    .limit(limite);
  if (tetes.length === 0) return [];
  const lignes = await db
    .select({ l: lignesBesoin, departement: services.libelle, traitePar: traitants.fullName })
    .from(lignesBesoin)
    .innerJoin(services, eq(services.id, lignesBesoin.serviceId))
    .leftJoin(traitants, eq(traitants.id, lignesBesoin.traiteParUserId))
    .where(and(eq(lignesBesoin.organizationId, organizationId), isNull(lignesBesoin.deletedAt), inArray(lignesBesoin.besoinId, tetes.map((t) => t.b.id))))
    .orderBy(asc(lignesBesoin.rang));
  return tetes.map(({ b, nom }) => ({
    id: b.id,
    numero: b.numero,
    objet: b.objet,
    demandeurUserId: b.demandeurUserId,
    demandeurNom: nom,
    demandeurService: b.demandeurService,
    creeLe: b.createdAt,
    lignes: lignes
      .filter(({ l }) => l.besoinId === b.id)
      .map(({ l, departement, traitePar }) => ({
        id: l.id,
        rang: l.rang,
        serviceId: l.serviceId,
        departement,
        designation: l.designation,
        quantite: l.quantite,
        motif: l.motif,
        urgence: l.urgence,
        statut: l.statut,
        reponse: l.reponse,
        traitePar,
        traiteLe: l.traiteLe,
      })),
  }));
}

export async function mesBesoins(organizationId: string, userId: string): Promise<BesoinVue[]> {
  return lire(organizationId, eq(expressionsBesoins.demandeurUserId, userId), 200);
}

/** Tous les formulaires, pour la supervision ; `serviceId` ne garde que ceux qui sollicitent ce département. */
export async function tousLesBesoins(organizationId: string, serviceId?: string): Promise<BesoinVue[]> {
  return lire(organizationId, serviceId ? avecLigne(eq(lignesBesoin.serviceId, serviceId)) : undefined, 300);
}

function avecLigne(condition: SQL | undefined): SQL {
  return exists(
    db
      .select({ un: sql`1` })
      .from(lignesBesoin)
      .where(and(eq(lignesBesoin.besoinId, expressionsBesoins.id), isNull(lignesBesoin.deletedAt), condition)),
  );
}

/**
 * La file d'un acteur : les lignes qui attendent une réponse ou une remise de
 * sa part. La supervision reçoit en plus celles que personne d'autre ne peut
 * traiter : département sans compte, ou dont le demandeur est le seul membre.
 */
export async function fileDe(organizationId: string, acteur: ActeurBesoin): Promise<BesoinVue[]> {
  if (!acteur.superviser && acteur.serviceIds.length === 0) return [];
  const comptes = acteur.superviser ? await comptesParDepartement(organizationId) : null;
  const orpheline = (serviceId: string, demandeur: string) => comptes !== null && ![...(comptes.get(serviceId) ?? [])].some((u) => u !== demandeur);
  const ouvertes = and(inArray(lignesBesoin.statut, ["a_traiter", "accepte"]), acteur.superviser ? undefined : inArray(lignesBesoin.serviceId, [...acteur.serviceIds]));
  const liste = await lire(organizationId, avecLigne(ouvertes), 500);
  return liste
    .map((b) => ({
      ...b,
      lignes: b.lignes.filter(
        (l) =>
          (l.statut === "a_traiter" || l.statut === "accepte") &&
          (acteur.serviceIds.includes(l.serviceId) || orpheline(l.serviceId, b.demandeurUserId)) &&
          peutTraiter(acteur, l, b.demandeurUserId),
      ),
    }))
    .filter((b) => b.lignes.length > 0);
}

/** Le formulaire ; nul s'il n'existe pas ou ne regarde pas la personne. */
export async function besoinPour(organizationId: string, acteur: ActeurBesoin, id: string): Promise<BesoinVue | null> {
  const [b] = await lire(organizationId, eq(expressionsBesoins.id, id), 1);
  return b && voitBesoin(acteur, b.demandeurUserId, b.lignes.map((l) => l.serviceId)) ? b : null;
}

async function chargerLigne(organizationId: string, ligneId: string) {
  const [r] = await db
    .select({ l: lignesBesoin, b: expressionsBesoins })
    .from(lignesBesoin)
    .innerJoin(expressionsBesoins, eq(expressionsBesoins.id, lignesBesoin.besoinId))
    .where(and(eq(lignesBesoin.organizationId, organizationId), eq(lignesBesoin.id, ligneId), isNull(lignesBesoin.deletedAt), isNull(expressionsBesoins.deletedAt)));
  if (!r) throw new Error("Besoin introuvable.");
  return r;
}

/** Écrit seulement si la ligne est encore telle qu'on l'a lue : deux collègues peuvent répondre ensemble. */
async function ecrire(organizationId: string, l: typeof lignesBesoin.$inferSelect, champs: Partial<typeof lignesBesoin.$inferInsert>) {
  const faits = await db
    .update(lignesBesoin)
    .set({ ...champs, updatedAt: new Date(), version: sql`${lignesBesoin.version} + 1` })
    .where(and(eq(lignesBesoin.organizationId, organizationId), eq(lignesBesoin.id, l.id), eq(lignesBesoin.version, l.version)))
    .returning({ id: lignesBesoin.id });
  if (faits.length === 0) throw new Error("Un collègue vient de répondre à ce besoin : rechargez la page.");
}

const PICTO: Record<Geste, string> = { accepter: "✅", refuser: "⛔", fournir: "📦" };

/** Le département répond à une ligne ; le demandeur l'apprend, et sait quand tous ont répondu. */
export async function traiterLignePour(organizationId: string, acteur: ActeurBesoin, ligneId: string, geste: Geste, reponse: string, maintenant = new Date()): Promise<StatutLigne> {
  const { l, b } = await chargerLigne(organizationId, ligneId);
  if (!peutTraiter(acteur, l, b.demandeurUserId)) {
    throw new Error(acteur.userId === b.demandeurUserId ? "On ne répond pas à sa propre demande." : "Ce besoin s'adresse à un autre département.");
  }
  if (!gestePermis(geste, l.statut)) throw new Error(`Ce besoin est déjà « ${LIBELLE_STATUT[l.statut].toLowerCase()} ».`);
  const mot = reponse.trim();
  if (mot.length > MOTIF_MAX) throw new Error(`Réponse trop longue (${MOTIF_MAX} caractères au plus).`);
  if (geste === "refuser" && mot.length < 3) throw new Error("Indiquez pourquoi le besoin est refusé.");
  const statut = statutApres(geste);
  await ecrire(organizationId, l, { statut, reponse: mot || l.reponse, traiteParUserId: acteur.userId, traiteLe: maintenant });
  await tracerPour(organizationId, acteur.userId, { action: `besoin.${geste}`, entite: "expression_besoin", entiteId: b.id, avant: { statut: l.statut }, apres: { ligne: l.rang, designation: l.designation, statut, reponse: mot || null } });

  if (b.demandeurUserId !== acteur.userId) {
    const toutes = await db.select({ statut: lignesBesoin.statut }).from(lignesBesoin).where(and(eq(lignesBesoin.organizationId, organizationId), eq(lignesBesoin.besoinId, b.id), isNull(lignesBesoin.deletedAt)));
    // Seulement quand cette réponse-ci était la dernière attendue.
    const fini = l.statut === "a_traiter" && avancement(toutes) === "repondu";
    await notifier(organizationId, [b.demandeurUserId], {
      categorie: "besoin",
      titre: `${PICTO[geste]} ${b.numero} : ${l.designation} · ${LIBELLE_STATUT[statut].toLowerCase()}`,
      corps: [mot, fini ? "Tous les départements ont répondu." : ""].filter(Boolean).join(" · ") || b.objet,
      lien: lien(b.id),
    });
  }
  return statut;
}

/** Une ligne adressée au mauvais département part vers le bon, qui est prévenu. */
export async function reorienterLignePour(organizationId: string, acteur: ActeurBesoin, ligneId: string, serviceId: string): Promise<string> {
  const { l, b } = await chargerLigne(organizationId, ligneId);
  if (!peutTraiter(acteur, l, b.demandeurUserId)) throw new Error("Ce besoin s'adresse à un autre département.");
  if (l.statut !== "a_traiter") throw new Error("Seul un besoin en attente se réoriente.");
  if (l.serviceId === serviceId) throw new Error("Ce besoin est déjà dans ce département.");
  const [s] = await db
    .select({ libelle: services.libelle })
    .from(services)
    .where(and(eq(services.organizationId, organizationId), eq(services.id, serviceId), eq(services.actif, true), isNull(services.deletedAt)));
  if (!s) throw new Error("Département introuvable.");
  await ecrire(organizationId, l, { serviceId });
  await tracerPour(organizationId, acteur.userId, { action: "besoin.reorienter", entite: "expression_besoin", entiteId: b.id, avant: { serviceId: l.serviceId }, apres: { ligne: l.rang, serviceId } });
  await prevenirDepartement(organizationId, serviceId, [b.demandeurUserId, acteur.userId], { titre: `📋 ${b.numero} : un besoin réorienté vers ${s.libelle}`, corps: resume([l]), lien: lien(b.id) });
  if (b.demandeurUserId !== acteur.userId) {
    await notifier(organizationId, [b.demandeurUserId], { categorie: "besoin", titre: `↪️ ${b.numero} : ${l.designation} transmis à ${s.libelle}`, corps: b.objet, lien: lien(b.id) });
  }
  return s.libelle;
}

/** Le demandeur retire une ligne à laquelle personne n'a encore répondu. */
export async function annulerLignePour(organizationId: string, userId: string, ligneId: string): Promise<void> {
  const { l, b } = await chargerLigne(organizationId, ligneId);
  if (b.demandeurUserId !== userId) throw new Error("Seul le demandeur annule son besoin.");
  if (l.statut !== "a_traiter") throw new Error("Le département a déjà répondu à ce besoin.");
  await ecrire(organizationId, l, { statut: "annule" });
  await tracerPour(organizationId, userId, { action: "besoin.annuler", entite: "expression_besoin", entiteId: b.id, apres: { ligne: l.rang, designation: l.designation } });
}

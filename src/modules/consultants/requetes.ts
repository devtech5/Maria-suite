import "server-only";

import { after } from "next/server";
import { aliasedTable, and, asc, desc, eq, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { fmtDateIso } from "@/lib/format";
import { newId } from "@/lib/ids";
import { moduleOuvert } from "@/lib/modules/garde";
import { parametre } from "@/lib/parametres";
import { prochainNumero } from "@/lib/sequences";
import { cheminDe, deposer, supprimer, urlSignee } from "@/lib/stockage";
import { notifier } from "@/modules/communication/notifications";
import { jourLocal } from "@/modules/presences/calcul";
import { enregistrerContactDans } from "@/modules/tiers/contacts";
import { creerTiersDans } from "@/modules/tiers/creation";
import { contactsTiers, tiers } from "@/modules/tiers/schema";

import {
  STATUTS_MISSION,
  SUITES_MISSION,
  formatNumeroMission,
  joursJusqua,
  peutRepondre,
  trierRecommandations,
  type ActeurConsultants,
  type Domaine,
  type GenrePiece,
  type GenreRencontre,
  type Periodicite,
  type Priorite,
  type StatutMission,
  type StatutRecommandation,
} from "./regles";
import { cabinetsConsultants, missionsConsultants, piecesConsultants, recommandationsConsultants, rencontresConsultants } from "./schema";

/**
 * Cabinets consultants, côté base. L'entreprise en premier argument,
 * toujours. Les honoraires et les contrats ne sortent d'ici que pour qui
 * tient les cabinets (`acteur.gerer`).
 */

const lien = (id: string) => `/consultants/${id}`;

async function verifierCompte(organizationId: string, userId: string | null): Promise<void> {
  if (!userId) return;
  const [m] = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.organizationId, organizationId), eq(memberships.userId, userId), eq(memberships.status, "actif"), isNull(memberships.deletedAt)));
  if (!m) throw new Error("Ce compte n'est pas actif dans l'entreprise.");
}

async function chargerCabinet(organizationId: string, id: string) {
  const [r] = await db
    .select({ c: cabinetsConsultants, nom: tiers.nom })
    .from(cabinetsConsultants)
    .innerJoin(tiers, eq(tiers.id, cabinetsConsultants.tiersId))
    .where(and(eq(cabinetsConsultants.organizationId, organizationId), eq(cabinetsConsultants.id, id), isNull(cabinetsConsultants.deletedAt)));
  if (!r) throw new Error("Cabinet introuvable.");
  return r;
}

/** Une mission citée appartient au cabinet : sinon un rapport se rangerait chez un autre. */
async function verifierMission(organizationId: string, cabinetId: string, missionId: string | null): Promise<void> {
  if (!missionId) return;
  const [m] = await db
    .select({ id: missionsConsultants.id })
    .from(missionsConsultants)
    .where(and(eq(missionsConsultants.organizationId, organizationId), eq(missionsConsultants.cabinetId, cabinetId), eq(missionsConsultants.id, missionId), isNull(missionsConsultants.deletedAt)));
  if (!m) throw new Error("Mission introuvable chez ce cabinet.");
}

// ------------------------------------------------------------------ cabinets

export interface SaisieCabinet {
  domaine: Domaine;
  objet: string | null;
  suiviParUserId: string | null;
  contratReference: string | null;
  contratDebut: string | null;
  contratFin: string | null;
  honoraires: number | null;
  periodicite: Periodicite | null;
  notes: string | null;
}

export interface NouveauCabinet extends SaisieCabinet {
  /** Un fournisseur déjà connu ; sinon la fiche se crée avec ce qui suit. */
  tiersId: string | null;
  nom: string | null;
  telephone: string | null;
  email: string | null;
  ville: string | null;
  contactNom: string | null;
  contactFonction: string | null;
}

function verifierSaisie(s: SaisieCabinet): SaisieCabinet {
  if (s.contratDebut && s.contratFin && s.contratFin < s.contratDebut) throw new Error("La fin du contrat précède son début.");
  if (s.honoraires !== null && !s.periodicite) throw new Error("Précisez si les honoraires sont par mois, par trimestre, par an ou par mission.");
  return { ...s, periodicite: s.honoraires === null ? null : s.periodicite };
}

export async function creerCabinetPour(organizationId: string, userId: string, saisie: NouveauCabinet): Promise<string> {
  const { tiersId: connu, nom, telephone, email, ville, contactNom, contactFonction, ...reste } = saisie;
  const champs = verifierSaisie(reste);
  await verifierCompte(organizationId, champs.suiviParUserId);
  if (connu && !(await fournisseursLibres(organizationId)).some((t) => t.id === connu)) throw new Error("Ce fournisseur est introuvable, ou déjà inscrit comme cabinet.");
  const id = newId();
  await db.transaction(async (tx) => {
    let tiersId = connu;
    if (!tiersId) {
      if (!nom || nom.length < 2) throw new Error("Indiquez le nom du cabinet.");
      ({ id: tiersId } = await creerTiersDans(tx, organizationId, { nom, nature: "entreprise", estClient: false, estFournisseur: true, telephone, email, ville, secteur: "Conseil" }, userId));
    }
    if (contactNom) await enregistrerContactDans(tx, organizationId, tiersId, null, { nom: contactNom, fonction: contactFonction, principal: true }, userId);
    await tx.insert(cabinetsConsultants).values({ id, organizationId, tiersId, ...champs });
  });
  await tracerPour(organizationId, userId, { action: "consultant.creer", entite: "cabinet_consultant", entiteId: id, apres: { domaine: champs.domaine } });
  return id;
}

export async function modifierCabinetPour(organizationId: string, userId: string, id: string, saisie: SaisieCabinet, actif: boolean): Promise<void> {
  const champs = verifierSaisie(saisie);
  const { c } = await chargerCabinet(organizationId, id);
  if (champs.suiviParUserId !== c.suiviParUserId) await verifierCompte(organizationId, champs.suiviParUserId);
  await db
    .update(cabinetsConsultants)
    .set({ ...champs, actif, updatedAt: new Date(), version: sql`${cabinetsConsultants.version} + 1` })
    .where(eq(cabinetsConsultants.id, id));
  await tracerPour(organizationId, userId, { action: "consultant.modifier", entite: "cabinet_consultant", entiteId: id, avant: { contratFin: c.contratFin, honoraires: c.honoraires, actif: c.actif }, apres: { contratFin: champs.contratFin, honoraires: champs.honoraires, actif } });
}

const suiveurs = aliasedTable(users, "suiveurs");

export async function cabinetsDe(organizationId: string, acteur: ActeurConsultants) {
  if (!acteur.consulter) return [];
  const [lignes, missions, recos] = await Promise.all([
    db
      .select({ c: cabinetsConsultants, nom: tiers.nom, telephone: tiers.telephone, email: tiers.email, ville: tiers.ville, suiviPar: suiveurs.fullName })
      .from(cabinetsConsultants)
      .innerJoin(tiers, eq(tiers.id, cabinetsConsultants.tiersId))
      .leftJoin(suiveurs, eq(suiveurs.id, cabinetsConsultants.suiviParUserId))
      .where(and(eq(cabinetsConsultants.organizationId, organizationId), isNull(cabinetsConsultants.deletedAt)))
      .orderBy(desc(cabinetsConsultants.actif), asc(tiers.nom)),
    db
      .select({ cabinetId: missionsConsultants.cabinetId, statut: missionsConsultants.statut })
      .from(missionsConsultants)
      .where(and(eq(missionsConsultants.organizationId, organizationId), isNull(missionsConsultants.deletedAt))),
    db
      .select({ cabinetId: recommandationsConsultants.cabinetId, echeance: recommandationsConsultants.echeance })
      .from(recommandationsConsultants)
      .where(and(eq(recommandationsConsultants.organizationId, organizationId), eq(recommandationsConsultants.statut, "a_faire"), isNull(recommandationsConsultants.deletedAt))),
  ]);
  return lignes.map(({ c, ...t }) => ({
    ...c,
    ...t,
    honoraires: acteur.gerer ? c.honoraires : null,
    periodicite: acteur.gerer ? c.periodicite : null,
    missionsEnCours: missions.filter((m) => m.cabinetId === c.id && (m.statut === "prevue" || m.statut === "en_cours")).length,
    recommandations: recos.filter((r) => r.cabinetId === c.id),
  }));
}
export type CabinetVu = Awaited<ReturnType<typeof cabinetsDe>>[number];

/** Fournisseurs sans fiche cabinet : le cabinet comptable y figure souvent déjà, ses factures y passent. */
export async function fournisseursLibres(organizationId: string): Promise<{ id: string; nom: string }[]> {
  return db
    .select({ id: tiers.id, nom: tiers.nom })
    .from(tiers)
    .leftJoin(cabinetsConsultants, and(eq(cabinetsConsultants.tiersId, tiers.id), isNull(cabinetsConsultants.deletedAt)))
    .where(and(eq(tiers.organizationId, organizationId), eq(tiers.estFournisseur, true), eq(tiers.actif, true), isNull(tiers.deletedAt), isNull(cabinetsConsultants.id)))
    .orderBy(asc(tiers.nom));
}

export async function cabinetPour(organizationId: string, acteur: ActeurConsultants, id: string) {
  const cabinet = (await cabinetsDe(organizationId, acteur)).find((c) => c.id === id);
  if (!cabinet) return null;
  const [contacts, missions, rencontres, pieces, recommandations] = await Promise.all([
    db.select().from(contactsTiers).where(and(eq(contactsTiers.organizationId, organizationId), eq(contactsTiers.tiersId, cabinet.tiersId), eq(contactsTiers.actif, true), isNull(contactsTiers.deletedAt))).orderBy(desc(contactsTiers.principal), asc(contactsTiers.nom)),
    db.select().from(missionsConsultants).where(and(eq(missionsConsultants.organizationId, organizationId), eq(missionsConsultants.cabinetId, id), isNull(missionsConsultants.deletedAt))).orderBy(desc(missionsConsultants.createdAt)),
    db.select().from(rencontresConsultants).where(and(eq(rencontresConsultants.organizationId, organizationId), eq(rencontresConsultants.cabinetId, id), isNull(rencontresConsultants.deletedAt))).orderBy(desc(rencontresConsultants.jour)),
    db
      .select({ id: piecesConsultants.id, missionId: piecesConsultants.missionId, genre: piecesConsultants.genre, nom: piecesConsultants.nom, recueLe: piecesConsultants.recueLe, nomFichier: piecesConsultants.nomFichier })
      .from(piecesConsultants)
      .where(and(eq(piecesConsultants.organizationId, organizationId), eq(piecesConsultants.cabinetId, id), isNull(piecesConsultants.deletedAt), acteur.gerer ? undefined : ne(piecesConsultants.genre, "contrat")))
      .orderBy(desc(piecesConsultants.recueLe)),
    recommandationsDe(organizationId, acteur, id),
  ]);
  return { cabinet, contacts, missions, rencontres, pieces, recommandations };
}

// ------------------------------------------------------------------ missions

export async function creerMissionPour(
  organizationId: string,
  userId: string,
  cabinetId: string,
  s: { objet: string; description: string | null; debut: string | null; echeance: string | null },
  maintenant = new Date(),
): Promise<string> {
  await chargerCabinet(organizationId, cabinetId);
  if (s.objet.length < 3) throw new Error("Indiquez l'objet de la mission.");
  if (s.debut && s.echeance && s.echeance < s.debut) throw new Error("L'échéance précède le début.");
  const id = newId();
  const numero = await db.transaction(async (tx) => {
    const n = await prochainNumero(tx, organizationId, formatNumeroMission(maintenant.getUTCFullYear()));
    await tx.insert(missionsConsultants).values({ id, organizationId, cabinetId, numero: n, ...s });
    return n;
  });
  await tracerPour(organizationId, userId, { action: "consultant.mission.creer", entite: "mission_consultant", entiteId: id, apres: { numero, objet: s.objet } });
  return numero;
}

export async function avancerMissionPour(organizationId: string, userId: string, id: string, vers: StatutMission, motif: string | null): Promise<string> {
  const [m] = await db.select().from(missionsConsultants).where(and(eq(missionsConsultants.organizationId, organizationId), eq(missionsConsultants.id, id), isNull(missionsConsultants.deletedAt)));
  if (!m) throw new Error("Mission introuvable.");
  if (!SUITES_MISSION[m.statut].includes(vers)) throw new Error(`Cette mission est déjà « ${STATUTS_MISSION[m.statut].toLowerCase()} ».`);
  if (vers === "annulee" && (motif ?? "").length < 3) throw new Error("Indiquez pourquoi la mission est annulée.");
  const [fait] = await db
    .update(missionsConsultants)
    .set({ statut: vers, motifAnnulation: vers === "annulee" ? motif : null, updatedAt: new Date(), version: sql`${missionsConsultants.version} + 1` })
    .where(and(eq(missionsConsultants.id, id), eq(missionsConsultants.version, m.version)))
    .returning({ id: missionsConsultants.id });
  if (!fait) throw new Error("Un collègue vient de modifier cette mission : rechargez la page.");
  await tracerPour(organizationId, userId, { action: "consultant.mission.statut", entite: "mission_consultant", entiteId: id, avant: { statut: m.statut }, apres: { numero: m.numero, statut: vers, motif } });
  return m.numero;
}

// ------------------------------------------------------- rencontres et pièces

export async function noterRencontrePour(
  organizationId: string,
  userId: string,
  cabinetId: string,
  s: { genre: GenreRencontre; jour: string; missionId: string | null; participants: string | null; compteRendu: string | null },
): Promise<void> {
  await chargerCabinet(organizationId, cabinetId);
  await verifierMission(organizationId, cabinetId, s.missionId);
  const id = newId();
  await db.insert(rencontresConsultants).values({ id, organizationId, cabinetId, saisiParUserId: userId, ...s });
  await tracerPour(organizationId, userId, { action: "consultant.rencontre.noter", entite: "cabinet_consultant", entiteId: cabinetId, apres: { genre: s.genre, jour: s.jour } });
}

export async function deposerPiecePour(
  organizationId: string,
  userId: string,
  cabinetId: string,
  s: { genre: GenrePiece; nom: string; recueLe: string; missionId: string | null },
  fichier: { nom: string; typeMime: string; contenu: ArrayBuffer },
): Promise<void> {
  await chargerCabinet(organizationId, cabinetId);
  await verifierMission(organizationId, cabinetId, s.missionId);
  const id = newId();
  const depot = await deposer({ chemin: cheminDe(organizationId, id, fichier.nom.split(".").pop() ?? ""), contenu: fichier.contenu, typeMime: fichier.typeMime });
  if (!depot.ok) throw new Error(depot.raison);
  try {
    await db.insert(piecesConsultants).values({ id, organizationId, cabinetId, ...s, chemin: depot.chemin, nomFichier: fichier.nom, typeMime: fichier.typeMime, tailleOctets: fichier.contenu.byteLength, deposeParUserId: userId });
  } catch (erreur) {
    // Sans sa fiche, le fichier ne serait plus rattaché à rien.
    await supprimer(depot.chemin);
    throw erreur;
  }
  await tracerPour(organizationId, userId, { action: "consultant.piece.deposer", entite: "cabinet_consultant", entiteId: cabinetId, apres: { genre: s.genre, nom: s.nom } });
}

export async function urlPiecePour(organizationId: string, acteur: ActeurConsultants, id: string): Promise<string | null> {
  if (!acteur.consulter) return null;
  const [p] = await db
    .select({ chemin: piecesConsultants.chemin, genre: piecesConsultants.genre })
    .from(piecesConsultants)
    .where(and(eq(piecesConsultants.organizationId, organizationId), eq(piecesConsultants.id, id), isNull(piecesConsultants.deletedAt)));
  if (!p || (p.genre === "contrat" && !acteur.gerer)) return null;
  return urlSignee(p.chemin);
}

// ------------------------------------------------------------ recommandations

const responsables = aliasedTable(users, "responsables");

/** Celles d'un cabinet, ou toutes ; sans droit de consulter, les siennes seulement. */
export async function recommandationsDe(organizationId: string, acteur: ActeurConsultants, cabinetId?: string) {
  const r = recommandationsConsultants;
  const lignes = await db
    .select({
      id: r.id,
      cabinetId: r.cabinetId,
      cabinet: tiers.nom,
      domaine: cabinetsConsultants.domaine,
      mission: missionsConsultants.numero,
      texte: r.texte,
      priorite: r.priorite,
      echeance: r.echeance,
      responsableUserId: r.responsableUserId,
      responsable: responsables.fullName,
      statut: r.statut,
      reponse: r.reponse,
    })
    .from(r)
    .innerJoin(cabinetsConsultants, eq(cabinetsConsultants.id, r.cabinetId))
    .innerJoin(tiers, eq(tiers.id, cabinetsConsultants.tiersId))
    .leftJoin(missionsConsultants, eq(missionsConsultants.id, r.missionId))
    .leftJoin(responsables, eq(responsables.id, r.responsableUserId))
    .where(
      and(
        eq(r.organizationId, organizationId),
        isNull(r.deletedAt),
        cabinetId ? eq(r.cabinetId, cabinetId) : undefined,
        acteur.consulter ? undefined : eq(r.responsableUserId, acteur.userId),
      ),
    )
    .orderBy(desc(r.createdAt));
  return trierRecommandations(lignes);
}
export type RecommandationVue = Awaited<ReturnType<typeof recommandationsDe>>[number];

export async function ajouterRecommandationPour(
  organizationId: string,
  userId: string,
  cabinetId: string,
  s: { texte: string; priorite: Priorite; echeance: string | null; responsableUserId: string | null; missionId: string | null },
): Promise<void> {
  const { nom } = await chargerCabinet(organizationId, cabinetId);
  if (s.texte.length < 3) throw new Error("Écrivez la recommandation.");
  await Promise.all([verifierMission(organizationId, cabinetId, s.missionId), verifierCompte(organizationId, s.responsableUserId)]);
  const id = newId();
  await db.insert(recommandationsConsultants).values({ id, organizationId, cabinetId, ...s });
  await tracerPour(organizationId, userId, { action: "consultant.recommandation.ajouter", entite: "cabinet_consultant", entiteId: cabinetId, apres: { texte: s.texte.slice(0, 200), echeance: s.echeance } });
  if (s.responsableUserId && s.responsableUserId !== userId) {
    await notifier(organizationId, [s.responsableUserId], {
      categorie: "consultant",
      titre: `${nom} : une recommandation à appliquer${s.echeance ? ` avant le ${fmtDateIso(s.echeance)}` : ""}`,
      corps: s.texte,
      lien: "/consultants/recommandations",
    });
  }
}

export async function repondreRecommandationPour(organizationId: string, acteur: ActeurConsultants, id: string, vers: StatutRecommandation, reponse: string | null, maintenant = new Date()): Promise<void> {
  const [r] = await db
    .select()
    .from(recommandationsConsultants)
    .where(and(eq(recommandationsConsultants.organizationId, organizationId), eq(recommandationsConsultants.id, id), isNull(recommandationsConsultants.deletedAt)));
  if (!r || !(acteur.consulter || r.responsableUserId === acteur.userId)) throw new Error("Recommandation introuvable.");
  if (!peutRepondre(acteur, r.responsableUserId, vers)) throw new Error("Cette recommandation est confiée à quelqu'un d'autre.");
  if (r.statut === vers) throw new Error("C'est déjà fait : rechargez la page.");
  if (vers === "ecartee" && (reponse ?? "").length < 3) throw new Error("Indiquez pourquoi elle est écartée.");
  const ouverte = vers === "a_faire";
  const [fait] = await db
    .update(recommandationsConsultants)
    .set({ statut: vers, reponse, traiteeParUserId: ouverte ? null : acteur.userId, traiteeLe: ouverte ? null : maintenant, updatedAt: maintenant, version: sql`${recommandationsConsultants.version} + 1` })
    .where(and(eq(recommandationsConsultants.id, id), eq(recommandationsConsultants.version, r.version)))
    .returning({ id: recommandationsConsultants.id });
  if (!fait) throw new Error("Un collègue vient de répondre : rechargez la page.");
  await tracerPour(organizationId, acteur.userId, { action: "consultant.recommandation.repondre", entite: "cabinet_consultant", entiteId: r.cabinetId, avant: { statut: r.statut }, apres: { statut: vers, reponse } });
  const { c, nom } = await chargerCabinet(organizationId, r.cabinetId);
  if (vers === "faite" && c.suiviParUserId && c.suiviParUserId !== acteur.userId) {
    await notifier(organizationId, [c.suiviParUserId], { categorie: "consultant", titre: `${nom} : une recommandation est appliquée`, corps: reponse || r.texte, lien: lien(c.id) });
  }
}

// ------------------------------------------------------------------- rappels

/**
 * Terme d'un contrat qui approche, mission ou recommandation en retard : une
 * notification chacun. `rappelePour` garde la date annoncée ; la repousser
 * relance le rappel.
 */
export async function rappelerConsultantsPour(organizationId: string, aujourdhui: string): Promise<number> {
  const c = cabinetsConsultants;
  const m = missionsConsultants;
  const r = recommandationsConsultants;
  const limite = new Date(Date.parse(aujourdhui) + parametre("termeCabinetJours") * 86_400_000).toISOString().slice(0, 10);
  // Le marquage EST la sélection : deux serveurs ne préviennent pas deux fois.
  const [contrats, missions, recos] = await Promise.all([
    db
      .update(c)
      .set({ rappelePour: c.contratFin })
      .where(and(eq(c.organizationId, organizationId), eq(c.actif, true), isNull(c.deletedAt), isNotNull(c.contratFin), lte(c.contratFin, limite), or(isNull(c.rappelePour), ne(c.rappelePour, c.contratFin))))
      .returning(),
    db
      .update(m)
      .set({ rappelePour: m.echeance })
      .where(and(eq(m.organizationId, organizationId), isNull(m.deletedAt), sql`${m.statut} in ('prevue', 'en_cours')`, lt(m.echeance, aujourdhui), or(isNull(m.rappelePour), ne(m.rappelePour, m.echeance))))
      .returning(),
    db
      .update(r)
      .set({ rappelePour: r.echeance })
      .where(and(eq(r.organizationId, organizationId), isNull(r.deletedAt), eq(r.statut, "a_faire"), lt(r.echeance, aujourdhui), or(isNull(r.rappelePour), ne(r.rappelePour, r.echeance))))
      .returning(),
  ]);
  if (contrats.length + missions.length + recos.length === 0) return 0;
  const [cabinets, gestionnaires] = await Promise.all([
    db.select({ id: c.id, nom: tiers.nom, suiviPar: c.suiviParUserId }).from(c).innerJoin(tiers, eq(tiers.id, c.tiersId)).where(eq(c.organizationId, organizationId)),
    utilisateursAyantDroit(organizationId, "consultants.gerer"),
  ]);
  const de = (id: string) => cabinets.find((x) => x.id === id)!;
  const suivi = (id: string) => (de(id).suiviPar ? [de(id).suiviPar!] : gestionnaires);
  for (const x of contrats) {
    const reste = joursJusqua(x.contratFin!, aujourdhui);
    await notifier(organizationId, [...suivi(x.id), ...gestionnaires], {
      categorie: "consultant",
      titre: reste < 0 ? `Contrat de ${de(x.id).nom} : terminé depuis le ${fmtDateIso(x.contratFin!)}` : `Contrat de ${de(x.id).nom} : fin le ${fmtDateIso(x.contratFin!)}`,
      corps: "Le renouveler, ou clore le suivi de ce cabinet.",
      lien: lien(x.id),
    });
  }
  for (const x of missions) {
    await notifier(organizationId, suivi(x.cabinetId), { categorie: "consultant", titre: `${x.numero} en retard : ${de(x.cabinetId).nom}`, corps: `${x.objet}, attendue le ${fmtDateIso(x.echeance!)}.`, lien: lien(x.cabinetId) });
  }
  for (const x of recos) {
    await notifier(organizationId, x.responsableUserId ? [x.responsableUserId] : suivi(x.cabinetId), {
      categorie: "consultant",
      titre: `Recommandation en retard : ${de(x.cabinetId).nom}`,
      corps: x.texte,
      lien: "/consultants/recommandations",
    });
  }
  return contrats.length + missions.length + recos.length;
}

const PAS_MS = 60 * 60_000;
const verifiees = new Map<string, number>();

/** Rappels APRÈS la réponse, au plus une vérification par heure et par processus. */
export function rappelerConsultantsApresReponse(organizationId: string): void {
  if (!moduleOuvert("consultants")) return;
  const maintenant = Date.now();
  if (maintenant - (verifiees.get(organizationId) ?? 0) < PAS_MS) return;
  verifiees.set(organizationId, maintenant);
  after(() =>
    rappelerConsultantsPour(organizationId, jourLocal(new Date())).then(
      () => undefined,
      (erreur) => console.error("Rappel des cabinets consultants", erreur),
    ),
  );
}

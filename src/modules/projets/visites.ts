import "server-only";

import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { prochainNumero } from "@/lib/sequences";
import { cheminDe, deposer, supprimer } from "@/lib/stockage";
import { chantiersReperes } from "@/modules/activite-commerciale/schema";
import { notifier } from "@/modules/communication/notifications";
import { employees } from "@/modules/personnes/schema";

import { projets } from "./schema";
import {
  LIBELLE_MODELE,
  estJpeg,
  manques,
  peutLireVisite,
  peutModifierVisite,
  peutSupprimerVisite,
  suivrePieces,
  type ActeurVisite,
  type DonneesVisite,
  type StatutVisite,
} from "./visites-regles";
import { photosVisite, rapportsVisite, type RapportVisite } from "./visites-schema";

const redacteur = alias(users, "redacteur");
const relecteur = alias(users, "relecteur");

const versionSuivante = { updatedAt: sql`now()`, version: sql`${rapportsVisite.version} + 1` };
/** Un brouillon s'enregistre avant d'être nommé. */
const SANS_NOM = "Visite sans nom";
const lien = (id: string) => `/projets/visites/${id}`;

// ------------------------------------------------------------------ lecture

/** Le rapport tel que l'écran de saisie le tient. */
export function donneesDe(r: RapportVisite): DonneesVisite {
  return {
    modele: r.modele,
    site: r.site === SANS_NOM ? "" : r.site,
    lieu: r.lieu ?? "",
    objet: r.objet,
    jour: r.jour,
    maitreOuvrage: r.maitreOuvrage ?? "",
    contact: r.contact ?? "",
    projetId: r.projetId,
    repereId: r.repereId,
    position: r.latitudeMicro !== null && r.longitudeMicro !== null ? { latitudeMicro: r.latitudeMicro, longitudeMicro: r.longitudeMicro, precisionM: r.precisionM } : null,
    ...r.contenu,
    pieces: r.pieces.map((p) => p.nom),
    avis: r.avis,
    conclusion: r.conclusion ?? "",
    recommandations: r.recommandations,
  };
}

const vivant = (organizationId: string, id: string) => and(eq(rapportsVisite.organizationId, organizationId), eq(rapportsVisite.id, id), isNull(rapportsVisite.deletedAt));

/** Un rapport et ses noms, si ce compte peut le lire. */
export async function visiteDe(organizationId: string, acteur: ActeurVisite, id: string) {
  const [l] = await db
    .select({ r: rapportsVisite, redacteur: redacteur.fullName, relecteur: relecteur.fullName, projet: projets.nom, projetCode: projets.code, repere: chantiersReperes.intitule, repereNumero: chantiersReperes.numero })
    .from(rapportsVisite)
    .leftJoin(redacteur, eq(redacteur.id, rapportsVisite.redigeParUserId))
    .leftJoin(relecteur, eq(relecteur.id, rapportsVisite.reluParUserId))
    .leftJoin(projets, eq(projets.id, rapportsVisite.projetId))
    .leftJoin(chantiersReperes, eq(chantiersReperes.id, rapportsVisite.repereId))
    .where(vivant(organizationId, id));
  if (!l || !peutLireVisite(acteur, l.r)) return null;
  const { r, ...noms } = l;
  return { ...r, ...noms, donnees: donneesDe(r) };
}

export type VisiteVue = NonNullable<Awaited<ReturnType<typeof visiteDe>>>;

export interface LigneVisite {
  id: string;
  numero: string | null;
  modele: RapportVisite["modele"];
  statut: StatutVisite;
  site: string;
  lieu: string | null;
  jour: string;
  avis: RapportVisite["avis"];
  redacteur: string | null;
  redigeParUserId: string | null;
  photos: number;
  /** Pièces demandées, pas encore reçues. */
  attendues: { nom: string; demandeeLe: string }[];
}

/** Les rapports que ce compte peut lire, les plus récents d'abord. */
export async function listerVisites(organizationId: string, acteur: ActeurVisite, projetId?: string): Promise<LigneVisite[]> {
  const lignes = await db
    .select({ r: rapportsVisite, redacteur: redacteur.fullName })
    .from(rapportsVisite)
    .leftJoin(redacteur, eq(redacteur.id, rapportsVisite.redigeParUserId))
    .where(
      and(
        eq(rapportsVisite.organizationId, organizationId),
        isNull(rapportsVisite.deletedAt),
        projetId ? eq(rapportsVisite.projetId, projetId) : undefined,
        or(sql`${rapportsVisite.statut} <> 'brouillon'`, eq(rapportsVisite.redigeParUserId, acteur.userId)),
      ),
    )
    .orderBy(desc(rapportsVisite.jour), desc(rapportsVisite.createdAt))
    .limit(300);
  return lignes.map(({ r, redacteur: nom }) => ({
    id: r.id,
    numero: r.numero,
    modele: r.modele,
    statut: r.statut,
    site: r.site,
    lieu: r.lieu,
    jour: r.jour,
    avis: r.avis,
    redacteur: nom,
    redigeParUserId: r.redigeParUserId,
    photos: r.contenu.photos.length,
    attendues: r.statut === "brouillon" ? [] : r.pieces.filter((p) => !p.recueLe),
  }));
}

export interface ChoixVisite {
  projets: { id: string; libelle: string }[];
  reperes: { id: string; libelle: string }[];
  equipe: { nom: string; poste: string }[];
}

/** Ce que l'écran de saisie propose, en ligne comme sans réseau. */
export async function choixVisite(organizationId: string): Promise<ChoixVisite> {
  const [p, r, e] = await Promise.all([
    db
      .select({ id: projets.id, code: projets.code, nom: projets.nom })
      .from(projets)
      .where(and(eq(projets.organizationId, organizationId), isNull(projets.deletedAt), inArray(projets.statut, ["preparation", "en_cours"])))
      .orderBy(desc(projets.createdAt))
      .limit(100),
    db
      .select({ id: chantiersReperes.id, numero: chantiersReperes.numero, intitule: chantiersReperes.intitule })
      .from(chantiersReperes)
      .where(and(eq(chantiersReperes.organizationId, organizationId), isNull(chantiersReperes.deletedAt), sql`${chantiersReperes.statut} <> 'ecarte'`))
      .orderBy(desc(chantiersReperes.createdAt))
      .limit(100),
    db
      .select({ nom: employees.nom, poste: employees.poste })
      .from(employees)
      .where(and(eq(employees.organizationId, organizationId), eq(employees.actif, true), isNull(employees.deletedAt)))
      .orderBy(employees.nom),
  ]);
  return {
    projets: p.map((x) => ({ id: x.id, libelle: `${x.code} · ${x.nom}` })),
    reperes: r.map((x) => ({ id: x.id, libelle: `${x.numero} · ${x.intitule}` })),
    equipe: e.map((x) => ({ nom: x.nom, poste: x.poste ?? "" })),
  };
}

// ----------------------------------------------------------------- écriture

export type IssueEnregistrement =
  | { issue: "enregistre"; version: number; manquantes: string[] }
  | { issue: "conflit"; message: string };

/**
 * Enregistre la saisie. `version` est celle que l'appareil connaissait
 * (`null` : le rapport naît ici) ; si le serveur en détient une autre, rien
 * n'est écrasé sans `forcer`, sauf si la dernière saisie vient du même appareil. Rend les photos dont le fichier manque encore.
 */
export async function enregistrerVisitePour(organizationId: string, acteur: ActeurVisite, id: string, d: DonneesVisite, version: number | null, jour: string, o: { forcer?: boolean; appareil?: string | null } = {}): Promise<IssueEnregistrement> {
  if (d.projetId) {
    const [p] = await db.select({ id: projets.id }).from(projets).where(and(eq(projets.organizationId, organizationId), eq(projets.id, d.projetId), isNull(projets.deletedAt)));
    if (!p) throw new Error("Le projet choisi n'existe plus.");
  }
  if (d.repereId) {
    const [r] = await db.select({ id: chantiersReperes.id }).from(chantiersReperes).where(and(eq(chantiersReperes.organizationId, organizationId), eq(chantiersReperes.id, d.repereId), isNull(chantiersReperes.deletedAt)));
    if (!r) throw new Error("Le chantier repéré choisi n'existe plus.");
  }
  const valeurs = {
    modele: d.modele,
    site: d.site || SANS_NOM,
    lieu: d.lieu || null,
    objet: d.objet,
    jour: d.jour,
    maitreOuvrage: d.maitreOuvrage || null,
    contact: d.contact || null,
    projetId: d.projetId,
    repereId: d.repereId,
    latitudeMicro: d.position?.latitudeMicro ?? null,
    longitudeMicro: d.position?.longitudeMicro ?? null,
    precisionM: d.position?.precisionM ?? null,
    contenu: { presents: d.presents, constats: d.constats, lots: d.lots, travaux: d.travaux, photos: d.photos },
    avis: d.avis,
    conclusion: d.conclusion || null,
    recommandations: d.recommandations,
    appareil: o.appareil ?? null,
  };

  const ecrit = await db.transaction(async (tx) => {
    const cree = await tx
      .insert(rapportsVisite)
      .values({ id, organizationId, ...valeurs, pieces: suivrePieces(d.pieces, [], jour), redigeParUserId: acteur.userId })
      .onConflictDoNothing({ target: rapportsVisite.id })
      .returning({ version: rapportsVisite.version });
    if (cree.length > 0) return { version: cree[0].version, statut: "brouillon" as StatutVisite };

    const [r] = await tx.select().from(rapportsVisite).where(and(eq(rapportsVisite.organizationId, organizationId), eq(rapportsVisite.id, id))).for("update");
    if (!r || r.deletedAt) throw new Error("Ce rapport n'existe plus.");
    if (!peutModifierVisite(acteur, r)) throw new Error(r.statut === "transmis" || r.statut === "valide" ? "Ce rapport est transmis : il ne se modifie plus ici." : "Ce rapport est tenu par une autre personne.");
    if (!o.forcer && version !== r.version && !(o.appareil && o.appareil === r.appareil)) return { conflit: true as const };
    const [maj] = await tx
      .update(rapportsVisite)
      .set({ ...valeurs, pieces: suivrePieces(d.pieces, r.pieces, jour), ...versionSuivante })
      .where(eq(rapportsVisite.id, id))
      .returning({ version: rapportsVisite.version });
    return { version: maj.version, statut: r.statut };
  });
  if ("conflit" in ecrit) return { issue: "conflit", message: "Ce rapport a été modifié depuis un autre appareil." };
  if (ecrit.statut === "transmis") await tracerPour(organizationId, acteur.userId, { action: "projet.visite.corriger", entite: "rapport_visite", entiteId: id, apres: { version: ecrit.version } });
  return { issue: "enregistre", version: ecrit.version, manquantes: await photosManquantes(db, organizationId, id, d) };
}

async function photosManquantes(base: Pick<typeof db, "select">, organizationId: string, id: string, d: Pick<DonneesVisite, "photos">): Promise<string[]> {
  if (d.photos.length === 0) return [];
  const la = await base
    .select({ id: photosVisite.id })
    .from(photosVisite)
    .where(and(eq(photosVisite.organizationId, organizationId), eq(photosVisite.rapportId, id), isNull(photosVisite.deletedAt)));
  const recues = new Set(la.map((p) => p.id));
  return d.photos.filter((p) => !recues.has(p.id)).map((p) => p.id);
}

/** Reçoit le fichier d'une photo déjà citée dans le rapport. Un renvoi du même fichier ne fait rien. */
export async function deposerPhotoVisitePour(organizationId: string, acteur: ActeurVisite, id: string, photoId: string, contenu: Uint8Array): Promise<void> {
  const [r] = await db.select().from(rapportsVisite).where(vivant(organizationId, id));
  if (!r || !peutModifierVisite(acteur, r)) throw new Error("Ce rapport ne reçoit plus de photo.");
  if (!r.contenu.photos.some((p) => p.id === photoId)) throw new Error("Cette photo n'est pas dans le rapport.");
  if (!estJpeg(contenu)) throw new Error("Cette photo est illisible : reprenez-la.");
  const [deja] = await db.select({ rapportId: photosVisite.rapportId }).from(photosVisite).where(eq(photosVisite.id, photoId));
  if (deja) {
    if (deja.rapportId !== id) throw new Error("Cette photo appartient à un autre rapport.");
    return;
  }
  const chemin = cheminDe(organizationId, photoId, "jpg");
  const depot = await deposer({ chemin, contenu: new Uint8Array(contenu).buffer, typeMime: "image/jpeg" });
  if (!depot.ok) throw new Error(depot.raison);
  try {
    await db.insert(photosVisite).values({ id: photoId, organizationId, rapportId: id, chemin, tailleOctets: contenu.byteLength }).onConflictDoNothing();
  } catch (erreur) {
    await supprimer(chemin);
    throw erreur;
  }
}

/** Transmet le rapport au relecteur. Son numéro naît à la première transmission. */
export async function transmettreVisitePour(organizationId: string, acteur: ActeurVisite, id: string, jour: string): Promise<{ numero: string }> {
  const fait = await db.transaction(async (tx) => {
    const [r] = await tx.select().from(rapportsVisite).where(vivant(organizationId, id)).for("update");
    if (!r || r.redigeParUserId !== acteur.userId) throw new Error("Rapport introuvable.");
    // Un envoi repris après une coupure retrouve le rapport déjà transmis.
    if (r.statut === "transmis" && r.numero) return { numero: r.numero, site: r.site, deja: true };
    if (r.statut === "valide") throw new Error("Ce rapport est déjà validé.");
    const d = donneesDe(r);
    const reste = manques(d, jour);
    if (reste.length > 0) throw new Error(reste[0]);
    const sans = await photosManquantes(tx, organizationId, id, d);
    if (sans.length > 0) throw new Error(`${sans.length} photo${sans.length > 1 ? "s ne sont pas encore envoyées" : " n'est pas encore envoyée"}.`);
    const annee = jour.slice(0, 4);
    const numero = r.numero ?? (await prochainNumero(tx, organizationId, { cle: "rapport_visite", prefix: `RV-${annee}-`, padding: 5, periode: annee }));
    await tx
      .update(rapportsVisite)
      .set({ statut: "transmis", numero, transmisLe: new Date(), reluParUserId: null, reluLe: null, commentaire: null, ...versionSuivante })
      .where(eq(rapportsVisite.id, id));
    return { numero, site: r.site, deja: false };
  });
  if (!fait.deja) {
    await tracerPour(organizationId, acteur.userId, { action: "projet.visite.transmettre", entite: "rapport_visite", entiteId: id, apres: { numero: fait.numero } });
    await notifier(organizationId, (await utilisateursAyantDroit(organizationId, "projet.gerer")).filter((u) => u !== acteur.userId), {
      categorie: "projet",
      titre: `${fait.numero} · Rapport de visite à relire`,
      corps: fait.site,
      lien: lien(id),
    });
  }
  return { numero: fait.numero };
}

/** Le relecteur valide, ou renvoie avec son motif. Validé, la direction est prévenue. */
export async function relireVisitePour(organizationId: string, acteur: ActeurVisite, id: string, decision: "valide" | "a_corriger", mot: string): Promise<void> {
  if (!acteur.relecteur) throw new Error("La relecture revient au responsable de projets.");
  const commentaire = mot.trim().slice(0, 1000) || null;
  if (decision === "a_corriger" && (commentaire?.length ?? 0) < 3) throw new Error("Dites ce qu'il faut corriger.");
  const [r] = await db
    .update(rapportsVisite)
    .set({ statut: decision, commentaire, reluParUserId: acteur.userId, reluLe: new Date(), ...versionSuivante })
    .where(and(vivant(organizationId, id), eq(rapportsVisite.statut, "transmis")))
    .returning();
  if (!r) throw new Error("Ce rapport n'attend pas de relecture.");
  await tracerPour(organizationId, acteur.userId, { action: `projet.visite.${decision === "valide" ? "valider" : "renvoyer"}`, entite: "rapport_visite", entiteId: id, apres: { numero: r.numero, commentaire } });
  if (r.redigeParUserId && r.redigeParUserId !== acteur.userId) {
    await notifier(organizationId, [r.redigeParUserId], { categorie: "projet", titre: `${r.numero} · Rapport de visite ${decision === "valide" ? "validé" : "à corriger"}`, corps: commentaire ?? r.site, lien: lien(id) });
  }
  if (decision === "valide") {
    const direction = (await utilisateursAyantDroit(organizationId, "budgets.direction.valider")).filter((u) => u !== acteur.userId && u !== r.redigeParUserId);
    await notifier(organizationId, direction, { categorie: "projet", titre: `${r.numero} · Rapport de visite disponible`, corps: r.site, lien: `/imprimer/rapport-visite/${id}` });
  }
}

/** Une pièce demandée est arrivée, ou ne l'était pas : possible même une fois le rapport validé. */
export async function recevoirPiecePour(organizationId: string, acteur: ActeurVisite, id: string, nom: string, recue: boolean, jour: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [r] = await tx.select().from(rapportsVisite).where(vivant(organizationId, id)).for("update");
    if (!r || r.statut === "brouillon" || !(acteur.relecteur || r.redigeParUserId === acteur.userId)) throw new Error("Rapport introuvable.");
    if (!r.pieces.some((p) => p.nom === nom)) throw new Error("Cette pièce n'est pas dans la liste.");
    await tx
      .update(rapportsVisite)
      .set({ pieces: r.pieces.map((p) => (p.nom === nom ? { ...p, recueLe: recue ? (p.recueLe ?? jour) : null } : p)), ...versionSuivante })
      .where(eq(rapportsVisite.id, id));
  });
  await tracerPour(organizationId, acteur.userId, { action: "projet.visite.piece", entite: "rapport_visite", entiteId: id, apres: { piece: nom, recue } });
}

export async function supprimerVisitePour(organizationId: string, acteur: ActeurVisite, id: string): Promise<void> {
  const [r] = await db.select().from(rapportsVisite).where(vivant(organizationId, id));
  if (!r || !peutSupprimerVisite(acteur, r)) throw new Error("Seul un brouillon se supprime, par son auteur.");
  await db.update(rapportsVisite).set({ deletedAt: new Date(), ...versionSuivante }).where(eq(rapportsVisite.id, id));
  await tracerPour(organizationId, acteur.userId, { action: "projet.visite.supprimer", entite: "rapport_visite", entiteId: id, avant: { site: r.site, modele: LIBELLE_MODELE[r.modele] } });
}

/** Chemins des photos d'un rapport, pour les signer à l'affichage. */
export async function cheminsPhotosVisite(organizationId: string, id: string): Promise<{ id: string; chemin: string }[]> {
  return db
    .select({ id: photosVisite.id, chemin: photosVisite.chemin })
    .from(photosVisite)
    .where(and(eq(photosVisite.organizationId, organizationId), eq(photosVisite.rapportId, id), isNull(photosVisite.deletedAt)));
}

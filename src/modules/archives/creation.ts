import "server-only";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { estDoublon } from "@/lib/erreurs-pg";
import { newId } from "@/lib/ids";
import { prochainNumero } from "@/lib/sequences";
import { cheminDe, deposer, lireFichier, supprimer } from "@/lib/stockage";
import { TAILLE_MAX_FICHIER, TAILLE_MAX_FICHIER_DOSSIER } from "@/lib/taille-fichiers";

import {
  depotAccessible,
  dossierAccessible,
  familleDe,
  type NoeudDossier,
  profondeur,
  PROFONDEUR_MAX_DOSSIERS,
  refusEnvoi,
  retraitPossible,
  type RegleDossier,
  typeEffectif,
} from "./calcul";
import { empreinte } from "./empreinte";
import { bonsCaisse } from "@/modules/tresorerie/schema";

import { accesDossiersArchives, archives, dossiersArchives } from "./schema";

export interface FichierArchive {
  nom: string;
  typeMime: string;
  contenu: ArrayBuffer;
}

export interface NouvelEnvoi {
  /** Titre de l'archive. Ne sert que pour un fichier seul : un lot garde les noms de fichier. */
  titre?: string | null;
  dossier?: string | null;
  description?: string | null;
  /** Dossier partagé de destination. Nul : l'espace personnel seul. */
  dossierId?: string | null;
  /**
   * Bon de caisse que ces fichiers justifient. Réservé au dépôt de preuve
   * (`deposerPreuveBonPour`), qui a vérifié le bon et le droit d'en déposer.
   */
  bonCaisseId?: string | null;
  fichiers: FichierArchive[];
}

async function journaliser(
  organizationId: string,
  userId: string,
  action: string,
  archiveId: string,
  apres: Record<string, unknown>,
) {
  await db.insert(auditLogs).values({
    id: newId(),
    organizationId,
    userId,
    action,
    entityType: "archive",
    entityId: archiveId,
    after: apres,
  });
}

/** Octets occupés par l'espace d'une personne. Les archives retirées n'y comptent plus. */
export async function espaceUtilise(organizationId: string, userId: string): Promise<number> {
  const [ligne] = await db
    .select({ total: sql<string>`coalesce(sum(${archives.tailleOctets}), 0)` })
    .from(archives)
    .where(
      and(
        eq(archives.organizationId, organizationId),
        eq(archives.userId, userId),
        isNull(archives.retireeLe),
        isNull(archives.deletedAt),
      ),
    );
  return Number(ligne?.total ?? 0);
}

const sansExtension = (nom: string) => (nom.includes(".") ? nom.slice(0, nom.lastIndexOf(".")) : nom).trim() || nom;
const extensionDe = (nom: string) => (nom.includes(".") ? nom.split(".").pop()! : "");

/**
 * Archive un lot de fichiers dans l'espace de la personne.
 *
 * Tout le lot est contrôlé avant le premier dépôt. Ensuite, fichier par
 * fichier : le fichier part au dépôt, puis la fiche s'écrit avec son numéro.
 * Si la fiche échoue, le fichier est retiré — jamais de fichier sans fiche.
 *
 * L'empreinte est prise sur les octets REÇUS, avant le dépôt : c'est elle qui
 * fait foi, et non ce que le dépôt dira avoir stocké.
 */
export async function archiverPour(
  organizationId: string,
  userId: string,
  envoi: NouvelEnvoi,
  gestionnaire = false,
): Promise<{ numeros: string[] }> {
  if (envoi.dossierId) {
    const arbre = await arbreDossiers(organizationId);
    const dossier = arbre.get(envoi.dossierId);
    if (!dossier) throw new Error("Dossier introuvable.");
    if (dossier.contenu === "bons_caisse") {
      throw new Error(`« ${dossier.nom} » réunit tout seul les bons de caisse : on n'y dépose pas de fichier.`);
    }
    if (dossier.contenu === "preuves_bons_caisse" && !envoi.bonCaisseId) {
      throw new Error(`Dans « ${dossier.nom} », chaque fichier se rattache à un bon de caisse : choisissez le bon.`);
    }
    // Le dépôt d'une preuve a ses propres règles, vérifiées par l'appelant.
    if (!envoi.bonCaisseId && !depotAccessible(arbre, envoi.dossierId, userId, gestionnaire)) {
      throw new Error(`Le dossier « ${dossier.nom} » n'accepte pas vos dépôts.`);
    }
  }

  // Un type muet (« » ou octet-stream) se déduit de l'extension : RAR, PSD, MKV sous Windows.
  const fichiers = envoi.fichiers.map((f) => ({ ...f, typeMime: typeEffectif(f.nom, f.typeMime) }));
  const refus = refusEnvoi(
    fichiers.map((f) => ({ nom: f.nom, typeMime: f.typeMime, taille: f.contenu.byteLength })),
    await espaceUtilise(organizationId, userId),
    envoi.dossierId ? TAILLE_MAX_FICHIER_DOSSIER : TAILLE_MAX_FICHIER,
  );
  if (refus) throw new Error(refus);

  const seul = fichiers.length === 1;
  const numeros: string[] = [];

  for (const fichier of fichiers) {
    const id = newId();
    const chemin = cheminDe(organizationId, id, extensionDe(fichier.nom));
    const sceau = empreinte(fichier.contenu);

    const depot = await deposer({ chemin, contenu: fichier.contenu, typeMime: fichier.typeMime });
    if (!depot.ok) throw new Error(numeros.length ? `${depot.raison} (${numeros.length} fichier(s) déjà archivé(s))` : depot.raison);

    try {
      const numero = await db.transaction(async (tx) => {
        const annee = String(new Date().getUTCFullYear());
        const attribue = await prochainNumero(tx, organizationId, {
          cle: "archive",
          prefix: `ARC-${annee}-`,
          padding: 5,
          periode: annee,
        });
        await tx.insert(archives).values({
          id,
          organizationId,
          numero: attribue,
          userId,
          titre:
            (seul && envoi.titre?.trim()) ||
            // Une preuve garde le numéro du bon dans son titre, même en lot.
            (envoi.bonCaisseId && envoi.titre?.trim() ? `${envoi.titre.trim()} · ${sansExtension(fichier.nom)}` : sansExtension(fichier.nom)),
          dossier: envoi.dossier?.trim() || null,
          dossierId: envoi.dossierId ?? null,
          bonCaisseId: envoi.bonCaisseId ?? null,
          description: envoi.description?.trim() || null,
          chemin,
          nomFichier: fichier.nom,
          typeMime: fichier.typeMime,
          tailleOctets: fichier.contenu.byteLength,
          empreinte: sceau,
        });
        await tx.insert(auditLogs).values({
          id: newId(),
          organizationId,
          userId,
          action: "archive.deposer",
          entityType: "archive",
          entityId: id,
          after: {
            numero: attribue,
            fichier: fichier.nom,
            taille: fichier.contenu.byteLength,
            empreinte: sceau,
            dossierId: envoi.dossierId ?? null,
            ...(envoi.bonCaisseId ? { bonCaisseId: envoi.bonCaisseId } : {}),
          },
        });
        return attribue;
      });
      numeros.push(numero);
    } catch (erreur) {
      await supprimer(chemin);
      throw erreur;
    }
  }

  return { numeros };
}

/** Qui agit sur une archive : son auteur, ou l'administration qui supervise. */
export interface Gestionnaire {
  /** Porte `archives.deposer` : gère ce qu'il a lui-même déposé. */
  auteur: boolean;
  /** Porte `archives.superviser` : gère toutes les archives de l'entreprise. */
  superviseur: boolean;
  /** Porte `archives.dossier.gerer` : peut verser dans n'importe quel dossier partagé. */
  gestionnaireDossiers?: boolean;
}

/**
 * Lit l'archive qu'on veut gérer et vérifie qu'on en a le droit. L'auteur ne
 * touche qu'aux siennes ; le superviseur à toutes. Ailleurs : introuvable,
 * sans dire si elle existe.
 */
async function archiveGerable(organizationId: string, userId: string, archiveId: string, qui: Gestionnaire) {
  const [archive] = await db
    .select({
      numero: archives.numero,
      userId: archives.userId,
      titre: archives.titre,
      dossier: archives.dossier,
      dossierId: archives.dossierId,
      bonCaisseId: archives.bonCaisseId,
      description: archives.description,
      deposeLe: archives.createdAt,
      retireeLe: archives.retireeLe,
      motifRetrait: archives.motifRetrait,
    })
    .from(archives)
    .where(and(eq(archives.id, archiveId), eq(archives.organizationId, organizationId), isNull(archives.deletedAt)));
  if (!archive) throw new Error("Archive introuvable.");
  const sienne = qui.auteur && archive.userId === userId;
  if (!sienne && !qui.superviseur) throw new Error("Archive introuvable dans votre espace.");
  return { ...archive, sienne };
}

export interface ModificationArchive {
  titre: string;
  dossier?: string | null;
  description?: string | null;
  /** Dossier partagé : nul la garde dans l'espace de son auteur seul. */
  dossierId?: string | null;
}

/**
 * Change le titre, la rubrique, la description ou le dossier partagé d'une
 * archive. Le FICHIER ne change jamais : son empreinte reste celle du dépôt.
 * Le journal garde l'avant et l'après.
 */
export async function modifierArchivePour(
  organizationId: string,
  userId: string,
  archiveId: string,
  modification: ModificationArchive,
  qui: Gestionnaire,
): Promise<{ numero: string }> {
  const archive = await archiveGerable(organizationId, userId, archiveId, qui);
  const titre = modification.titre.trim();
  if (titre.length === 0) throw new Error("Indiquez un titre.");

  const dossierId = modification.dossierId ?? null;
  if (dossierId && dossierId !== archive.dossierId) {
    const arbre = await arbreDossiers(organizationId);
    const cible = arbre.get(dossierId);
    if (!cible) throw new Error("Dossier introuvable.");
    if (cible.contenu === "bons_caisse") throw new Error(`« ${cible.nom} » réunit tout seul les bons de caisse : on n'y range pas de fichier.`);
    if (cible.contenu === "preuves_bons_caisse" && !archive.bonCaisseId) {
      throw new Error(`« ${cible.nom} » ne reçoit que des preuves rattachées à un bon de caisse : déposez-la depuis ce dossier.`);
    }
    // Le superviseur range où il veut ; l'auteur, là où il a le droit de déposer.
    if (!qui.superviseur && !depotAccessible(arbre, dossierId, userId, qui.gestionnaireDossiers ?? false)) {
      throw new Error(`Le dossier « ${cible.nom} » n'accepte pas vos dépôts.`);
    }
  }

  const apres = {
    titre,
    dossier: modification.dossier?.trim() || null,
    description: modification.description?.trim() || null,
    dossierId,
  };
  await db.transaction(async (tx) => {
    await tx
      .update(archives)
      .set({ ...apres, updatedAt: new Date(), version: sql`${archives.version} + 1` })
      .where(and(eq(archives.id, archiveId), eq(archives.organizationId, organizationId)));
    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId,
      userId,
      action: "archive.modifier",
      entityType: "archive",
      entityId: archiveId,
      before: {
        numero: archive.numero,
        titre: archive.titre,
        dossier: archive.dossier,
        description: archive.description,
        dossierId: archive.dossierId,
      },
      after: { numero: archive.numero, ...apres },
    });
  });
  return { numero: archive.numero };
}

/**
 * Désactive une archive : elle sort des dossiers partagés et ne s'ouvre plus
 * que par son auteur et l'administration. Elle reste conservée et se réactive
 * d'un clic. Désactiver masque, n'efface pas.
 */
export async function desactiverArchivePour(
  organizationId: string,
  userId: string,
  archiveId: string,
  motif: string | null,
  qui: Gestionnaire,
): Promise<{ numero: string }> {
  const archive = await archiveGerable(organizationId, userId, archiveId, qui);
  if (archive.retireeLe) throw new Error(`${archive.numero} est déjà désactivée.`);
  const raison =
    motif?.trim().slice(0, 300) || (archive.sienne ? "Désactivée par son auteur" : "Désactivée par l'administration");

  await db
    .update(archives)
    .set({ retireeLe: new Date(), motifRetrait: raison, updatedAt: new Date(), version: sql`${archives.version} + 1` })
    .where(and(eq(archives.id, archiveId), eq(archives.organizationId, organizationId)));
  await journaliser(organizationId, userId, "archive.retirer", archiveId, { numero: archive.numero, motif: raison });
  return { numero: archive.numero };
}

/** Réactive une archive désactivée : elle reparaît dans ses dossiers partagés. */
export async function reactiverArchivePour(
  organizationId: string,
  userId: string,
  archiveId: string,
  qui: Gestionnaire,
): Promise<{ numero: string }> {
  const archive = await archiveGerable(organizationId, userId, archiveId, qui);
  if (!archive.retireeLe) throw new Error(`${archive.numero} est déjà active.`);

  await db
    .update(archives)
    .set({ retireeLe: null, motifRetrait: null, updatedAt: new Date(), version: sql`${archives.version} + 1` })
    .where(and(eq(archives.id, archiveId), eq(archives.organizationId, organizationId)));
  await journaliser(organizationId, userId, "archive.reactiver", archiveId, {
    numero: archive.numero,
    motifPrecedent: archive.motifRetrait,
  });
  return { numero: archive.numero };
}

/**
 * Supprime une archive. L'auteur le peut pendant le délai de correction ;
 * passé ce délai, l'archive est scellée et seule l'administration la
 * supprime. La suppression est logique — elle se réplique — et le journal
 * garde le numéro et le titre de ce qui a été supprimé.
 */
export async function supprimerArchivePour(
  organizationId: string,
  userId: string,
  archiveId: string,
  qui: Gestionnaire,
): Promise<{ numero: string }> {
  const archive = await archiveGerable(organizationId, userId, archiveId, qui);
  if (!qui.superviseur && !retraitPossible(archive.deposeLe)) {
    throw new Error(`${archive.numero} est scellée : seule l'administration peut la supprimer.`);
  }

  await db.transaction(async (tx) => {
    await tx
      .update(archives)
      .set({ deletedAt: new Date(), updatedAt: new Date(), version: sql`${archives.version} + 1` })
      .where(and(eq(archives.id, archiveId), eq(archives.organizationId, organizationId)));
    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId,
      userId,
      action: "archive.supprimer",
      entityType: "archive",
      entityId: archiveId,
      before: { numero: archive.numero, titre: archive.titre, auteur: archive.userId },
    });
  });
  return { numero: archive.numero };
}

/** Une archive, lue pour l'ouvrir ou la vérifier. */
async function archiveDe(organizationId: string, archiveId: string) {
  const [archive] = await db
    .select({
      numero: archives.numero,
      userId: archives.userId,
      chemin: archives.chemin,
      empreinte: archives.empreinte,
      retireeLe: archives.retireeLe,
      dossierId: archives.dossierId,
    })
    .from(archives)
    .where(and(eq(archives.id, archiveId), eq(archives.organizationId, organizationId), isNull(archives.deletedAt)));
  return archive ?? null;
}

/**
 * Autorise l'ouverture et la journalise.
 *
 * L'auteur ouvre ce qu'il a déposé ; un membre ouvre ce que contient un
 * dossier partagé qui lui est visible ; l'administrateur légal ouvre tout.
 * Chaque ouverture laisse une ligne : l'auteur voit qu'on a consulté son
 * archive, l'administrateur répond de ses consultations.
 */
export async function autoriserOuverture(
  organizationId: string,
  userId: string,
  archiveId: string,
  droits: { consulter: boolean; gestionnaire: boolean; superviseur: boolean },
): Promise<string | null> {
  const archive = await archiveDe(organizationId, archiveId);
  if (!archive) return null;

  // L'auteur rouvre aussi ce qu'il a désactivé : désactiver masque aux AUTRES.
  const sienne = droits.consulter && archive.userId === userId;
  let partagee = false;
  if (!sienne && !droits.superviseur && archive.dossierId && !archive.retireeLe) {
    partagee = dossierAccessible(await arbreDossiers(organizationId), archive.dossierId, userId, droits.gestionnaire);
  }
  if (!sienne && !partagee && !droits.superviseur) return null;

  await journaliser(organizationId, userId, "archive.ouvrir", archiveId, {
    numero: archive.numero,
    parAdministrateur: archive.userId !== userId,
  });
  return archive.chemin;
}

/**
 * Les vignettes d'un espace : les images que CETTE personne a elle-même
 * déposées, et elles seules. Regarder son propre fichier n'est pas une
 * consultation à signaler ; l'archive d'un autre, en revanche, ne s'affiche
 * qu'ouverte — et l'ouverture est journalisée (`autoriserOuverture`).
 */
export async function vignettesPropres(organizationId: string, userId: string, ids: readonly string[]): Promise<{ id: string; chemin: string }[]> {
  if (ids.length === 0) return [];
  const lignes = await db
    .select({ id: archives.id, chemin: archives.chemin, typeMime: archives.typeMime })
    .from(archives)
    .where(
      and(
        eq(archives.organizationId, organizationId),
        eq(archives.userId, userId),
        inArray(archives.id, [...ids]),
        isNull(archives.deletedAt),
      ),
    );
  // HEIC : le navigateur ne l'affiche pas, l'icône du format suffit.
  return lignes.filter((l) => familleDe(l.typeMime) === "image" && l.typeMime !== "image/heic").map(({ id, chemin }) => ({ id, chemin }));
}

export type ResultatVerification =
  | { etat: "conforme"; numero: string }
  | { etat: "altere"; numero: string; attendue: string; trouvee: string }
  | { etat: "absent"; numero: string };

/**
 * Relit le fichier dans le dépôt et compare son empreinte à celle du dépôt.
 * Le résultat est journalisé, conforme ou non : une vérification est une preuve.
 */
export async function verifierArchivePour(
  organizationId: string,
  userId: string,
  archiveId: string,
): Promise<ResultatVerification> {
  const archive = await archiveDe(organizationId, archiveId);
  if (!archive) throw new Error("Archive introuvable.");

  const contenu = await lireFichier(archive.chemin);
  const resultat: ResultatVerification = !contenu
    ? { etat: "absent", numero: archive.numero }
    : empreinte(contenu) === archive.empreinte
      ? { etat: "conforme", numero: archive.numero }
      : { etat: "altere", numero: archive.numero, attendue: archive.empreinte, trouvee: empreinte(contenu) };

  await journaliser(organizationId, userId, "archive.verifier", archiveId, { numero: archive.numero, etat: resultat.etat });
  return resultat;
}

// ------------------------------------------------------------ dossiers partagés

export type ContenuDossier = "libre" | "bons_caisse" | "preuves_bons_caisse";

export interface NoeudArbre extends NoeudDossier {
  nom: string;
  contenu: ContenuDossier;
}

/**
 * Tous les dossiers de l'entreprise avec leur règle : de quoi juger l'accès
 * à un dossier en remontant sa branche. Quelques dizaines de lignes au plus.
 */
export async function arbreDossiers(organizationId: string): Promise<Map<string, NoeudArbre>> {
  const [dossiers, acces] = await Promise.all([
    db
      .select({
        id: dossiersArchives.id,
        parentId: dossiersArchives.parentId,
        nom: dossiersArchives.nom,
        contenu: dossiersArchives.contenu,
        visibilite: dossiersArchives.visibilite,
        visibiliteHeritee: dossiersArchives.visibiliteHeritee,
        depotOuvert: dossiersArchives.depotOuvert,
      })
      .from(dossiersArchives)
      .where(and(eq(dossiersArchives.organizationId, organizationId), isNull(dossiersArchives.deletedAt))),
    db
      .select({ dossierId: accesDossiersArchives.dossierId, userId: accesDossiersArchives.userId, peutDeposer: accesDossiersArchives.peutDeposer })
      .from(accesDossiersArchives)
      .where(and(eq(accesDossiersArchives.organizationId, organizationId), isNull(accesDossiersArchives.deletedAt))),
  ]);
  const arbre = new Map<string, NoeudArbre>();
  for (const d of dossiers) arbre.set(d.id, { ...d, designes: [], deposants: [] });
  for (const a of acces) {
    const d = arbre.get(a.dossierId);
    if (!d) continue;
    (d.designes as string[]).push(a.userId);
    if (a.peutDeposer) (d.deposants as string[]).push(a.userId);
  }
  return arbre;
}

/** Règle de visibilité d'un dossier, membres désignés compris. */
export async function regleDossier(
  organizationId: string,
  dossierId: string,
): Promise<(RegleDossier & { nom: string; parentId: string | null; visibiliteHeritee: boolean; contenu: ContenuDossier }) | null> {
  const noeud = (await arbreDossiers(organizationId)).get(dossierId);
  return noeud ?? null;
}

export interface DefinitionDossier {
  nom: string;
  description?: string | null;
  visibilite: "tous" | "selection";
  /** Sous-dossier vu par ceux qui voient son parent : `visibilite` et `membres` sont alors ignorés. */
  visibiliteHeritee?: boolean;
  depotOuvert: boolean;
  /** Membres désignés. Ignorés quand le dossier est visible de tous. */
  membres: string[];
  /**
   * Membres à qui le dépôt est accordé un par un, quelle que soit la visibilité.
   * Ignorés quand le dépôt est ouvert à tous ceux qui voient le dossier.
   */
  deposants?: string[];
  /** Ce que montre le dossier ; fixé à la création. */
  contenu?: ContenuDossier;
}

/** Ce qui s'enregistre vraiment : un dossier « comme le parent » se range en « tous », seul le parent décide. */
function definitionEffective(definition: DefinitionDossier, aUnParent: boolean): DefinitionDossier & { visibiliteHeritee: boolean } {
  const heritee = aUnParent && Boolean(definition.visibiliteHeritee);
  return heritee ? { ...definition, visibilite: "tous", membres: [], visibiliteHeritee: true } : { ...definition, visibiliteHeritee: false };
}

/**
 * Les lignes d'accès d'un dossier : qui voit, qui dépose. Un déposant voit
 * toujours — « sélection » l'ajoute aux désignés ; « tous » ne garde que lui.
 */
function lignesAcces(definition: DefinitionDossier, voyants: string[], deposants: string[]): { userId: string; peutDeposer: boolean }[] {
  const aDeposer = definition.depotOuvert ? new Set<string>() : new Set(deposants);
  const ids = definition.visibilite === "selection" ? new Set([...voyants, ...aDeposer]) : new Set(aDeposer);
  return [...ids].map((userId) => ({ userId, peutDeposer: aDeposer.has(userId) }));
}

/** Ne garde que les membres actifs de l'entreprise : un identifiant inventé ne désigne personne. */
async function membresValides(organizationId: string, demandes: string[]): Promise<string[]> {
  if (demandes.length === 0) return [];
  const lignes = await db.execute<{ user_id: string }>(sql`
    select user_id from memberships
    where organization_id = ${organizationId} and status = 'actif'
  `);
  const actifs = new Set(lignes.map((l) => l.user_id));
  return [...new Set(demandes)].filter((id) => actifs.has(id));
}

const LIBELLE_AUTOMATIQUE: Record<Exclude<ContenuDossier, "libre">, string> = {
  bons_caisse: "des bons de caisse",
  preuves_bons_caisse: "des factures et reçus des bons de caisse",
};

/** Message d'un doublon : même nom sous le même parent, ou second dossier automatique. */
function messageDoublon(erreur: unknown, nom: string, contenu: ContenuDossier): string {
  const detail = erreur instanceof Error ? `${erreur.message} ${String((erreur as { cause?: unknown }).cause ?? "")}` : "";
  if (contenu !== "libre" && detail.includes("dossiers_archives_contenu_unique")) {
    return `Un dossier ${LIBELLE_AUTOMATIQUE[contenu]} existe déjà : il n'en faut qu'un.`;
  }
  return `Un dossier « ${nom.trim()} » existe déjà à cet endroit.`;
}

export async function creerDossierPour(
  organizationId: string,
  userId: string,
  brute: DefinitionDossier & { parentId?: string | null },
): Promise<{ id: string }> {
  const parentId = brute.parentId ?? null;
  const contenu = brute.contenu ?? "libre";
  if (parentId) {
    const arbre = await arbreDossiers(organizationId);
    const parent = arbre.get(parentId);
    if (!parent) throw new Error("Dossier parent introuvable.");
    if (parent.contenu !== "libre") throw new Error(`« ${parent.nom} » se remplit tout seul : on n'y crée pas de sous-dossier.`);
    if (profondeur(arbre, parentId) >= PROFONDEUR_MAX_DOSSIERS) {
      throw new Error(`Pas plus de ${PROFONDEUR_MAX_DOSSIERS} niveaux de dossiers : créez-le plus haut.`);
    }
  }
  const definition = definitionEffective(brute, parentId !== null);
  const voyants = await membresValides(organizationId, definition.membres);
  const deposants = await membresValides(organizationId, definition.deposants ?? []);
  const acces = lignesAcces(definition, voyants, deposants);
  const membres = acces.map((a) => a.userId);
  const id = newId();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(dossiersArchives).values({
        id,
        organizationId,
        parentId,
        nom: definition.nom.trim(),
        description: definition.description?.trim() || null,
        contenu,
        visibilite: definition.visibilite,
        visibiliteHeritee: definition.visibiliteHeritee,
        depotOuvert: definition.depotOuvert,
        creeParUserId: userId,
      });
      if (acces.length) {
        await tx.insert(accesDossiersArchives).values(acces.map((a) => ({ dossierId: id, organizationId, userId: a.userId, peutDeposer: a.peutDeposer })));
      }
      await tx.insert(auditLogs).values({
        id: newId(),
        organizationId,
        userId,
        action: "archive_dossier.creer",
        entityType: "archive_dossier",
        entityId: id,
        after: {
          nom: definition.nom,
          parentId,
          contenu,
          visibilite: definition.visibilite,
          visibiliteHeritee: definition.visibiliteHeritee,
          depotOuvert: definition.depotOuvert,
          membres,
          deposants: acces.filter((a) => a.peutDeposer).map((a) => a.userId),
        },
      });
    });
  } catch (erreur) {
    if (estDoublon(erreur)) throw new Error(messageDoublon(erreur, definition.nom, contenu));
    throw erreur;
  }
  return { id };
}

/**
 * Change le nom, la visibilité ou le dépôt d'un dossier. Son parent et son
 * contenu ne changent pas.
 *
 * Les désignations se remplacent d'un bloc : l'écran envoie la liste complète
 * des membres cochés. Le journal garde l'avant et l'après — qui a ouvert ou
 * fermé un dossier à qui, et quand.
 */
export async function modifierDossierPour(
  organizationId: string,
  userId: string,
  dossierId: string,
  brute: DefinitionDossier,
): Promise<void> {
  const avant = await regleDossier(organizationId, dossierId);
  if (!avant) throw new Error("Dossier introuvable.");
  const definition = definitionEffective(brute, avant.parentId !== null);
  const voyants = await membresValides(organizationId, definition.membres);
  const deposants = await membresValides(organizationId, definition.deposants ?? []);
  const acces = lignesAcces(definition, voyants, deposants);
  const membres = acces.map((a) => a.userId);

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(dossiersArchives)
        .set({
          nom: definition.nom.trim(),
          description: definition.description?.trim() || null,
          visibilite: definition.visibilite,
          visibiliteHeritee: definition.visibiliteHeritee,
          depotOuvert: definition.depotOuvert,
          updatedAt: new Date(),
          version: sql`${dossiersArchives.version} + 1`,
        })
        .where(and(eq(dossiersArchives.id, dossierId), eq(dossiersArchives.organizationId, organizationId)));
      await tx
        .delete(accesDossiersArchives)
        .where(and(eq(accesDossiersArchives.dossierId, dossierId), eq(accesDossiersArchives.organizationId, organizationId)));
      if (acces.length) {
        await tx.insert(accesDossiersArchives).values(acces.map((a) => ({ dossierId, organizationId, userId: a.userId, peutDeposer: a.peutDeposer })));
      }
      await tx.insert(auditLogs).values({
        id: newId(),
        organizationId,
        userId,
        action: "archive_dossier.modifier",
        entityType: "archive_dossier",
        entityId: dossierId,
        before: {
          nom: avant.nom,
          visibilite: avant.visibilite,
          visibiliteHeritee: avant.visibiliteHeritee,
          depotOuvert: avant.depotOuvert,
          membres: avant.designes,
          deposants: avant.deposants ?? [],
        },
        after: {
          nom: definition.nom,
          visibilite: definition.visibilite,
          visibiliteHeritee: definition.visibiliteHeritee,
          depotOuvert: definition.depotOuvert,
          membres,
          deposants: acces.filter((a) => a.peutDeposer).map((a) => a.userId),
        },
      });
    });
  } catch (erreur) {
    if (estDoublon(erreur)) throw new Error(`Un dossier « ${definition.nom.trim()} » existe déjà à cet endroit.`);
    throw erreur;
  }
}

/**
 * Renomme un dossier : nom et description seuls, visibilité et dépôt
 * inchangés. Un nom déjà porté par un dossier frère est refusé.
 */
export async function renommerDossierPour(
  organizationId: string,
  userId: string,
  dossierId: string,
  nouveau: { nom: string; description?: string | null },
): Promise<{ avant: string; apres: string }> {
  const [avant] = await db
    .select({ nom: dossiersArchives.nom, description: dossiersArchives.description })
    .from(dossiersArchives)
    .where(and(eq(dossiersArchives.id, dossierId), eq(dossiersArchives.organizationId, organizationId), isNull(dossiersArchives.deletedAt)));
  if (!avant) throw new Error("Dossier introuvable.");
  const nom = nouveau.nom.trim();
  if (nom.length < 2) throw new Error("Indiquez le nom du dossier.");
  const description = nouveau.description?.trim() || null;
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(dossiersArchives)
        .set({ nom, description, updatedAt: new Date(), version: sql`${dossiersArchives.version} + 1` })
        .where(and(eq(dossiersArchives.id, dossierId), eq(dossiersArchives.organizationId, organizationId)));
      await tx.insert(auditLogs).values({
        id: newId(),
        organizationId,
        userId,
        action: "archive_dossier.renommer",
        entityType: "archive_dossier",
        entityId: dossierId,
        before: { nom: avant.nom, description: avant.description },
        after: { nom, description },
      });
    });
  } catch (erreur) {
    if (estDoublon(erreur)) throw new Error(`Un dossier « ${nom} » existe déjà à cet endroit.`);
    throw erreur;
  }
  return { avant: avant.nom, apres: nom };
}

/**
 * Supprime un dossier vide. Un dossier qui contient des archives ou des
 * sous-dossiers ne se supprime pas : il se masque, ou on le vide d'abord.
 * Un dossier automatique se supprime toujours : les bons restent dans la
 * Trésorerie, il ne contient rien d'autre que ses preuves.
 */
export async function supprimerDossierPour(organizationId: string, userId: string, dossierId: string): Promise<{ nom: string; parentId: string | null }> {
  const regle = await regleDossier(organizationId, dossierId);
  if (!regle) throw new Error("Dossier introuvable.");
  const [contenu] = await db
    .select({ n: sql<string>`count(*)` })
    .from(archives)
    .where(and(eq(archives.organizationId, organizationId), eq(archives.dossierId, dossierId)));
  if (Number(contenu?.n ?? 0) > 0) {
    throw new Error(`« ${regle.nom} » contient des archives : masquez-le plutôt que de le supprimer.`);
  }
  const [enfants] = await db
    .select({ n: sql<string>`count(*)` })
    .from(dossiersArchives)
    .where(and(eq(dossiersArchives.organizationId, organizationId), eq(dossiersArchives.parentId, dossierId)));
  if (Number(enfants?.n ?? 0) > 0) {
    throw new Error(`« ${regle.nom} » contient des sous-dossiers : supprimez-les d'abord.`);
  }
  await db.transaction(async (tx) => {
    await tx
      .delete(dossiersArchives)
      .where(and(eq(dossiersArchives.id, dossierId), eq(dossiersArchives.organizationId, organizationId)));
    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId,
      userId,
      action: "archive_dossier.supprimer",
      entityType: "archive_dossier",
      entityId: dossierId,
      before: { nom: regle.nom, parentId: regle.parentId },
    });
  });
  return { nom: regle.nom, parentId: regle.parentId };
}

// ------------------------------------------------------------ preuves de décaissement

/** Le dossier des factures et reçus des bons de caisse, s'il a été créé. */
export async function dossierPreuves(organizationId: string): Promise<{ id: string; nom: string } | null> {
  const [d] = await db
    .select({ id: dossiersArchives.id, nom: dossiersArchives.nom })
    .from(dossiersArchives)
    .where(
      and(
        eq(dossiersArchives.organizationId, organizationId),
        eq(dossiersArchives.contenu, "preuves_bons_caisse"),
        isNull(dossiersArchives.deletedAt),
      ),
    );
  return d ?? null;
}

/**
 * Dépose la facture ou le reçu qui prouve un décaissement.
 *
 * Le bon doit être décaissé. Dépose : son demandeur, qui a reçu l'argent et
 * rapporte la pièce, ou qui tient ou administre la caisse. Les fichiers vont
 * dans le dossier « Factures et reçus » quand il existe, sinon dans l'espace
 * du déposant ; ils portent le bon dans tous les cas. Comme toute archive,
 * ils sont scellés par leur empreinte.
 */
export async function deposerPreuveBonPour(
  organizationId: string,
  userId: string,
  bonId: string,
  fichiers: FichierArchive[],
  droits: { caisse: boolean },
  description?: string | null,
): Promise<{ numeros: string[]; bon: string; dossier: string | null }> {
  const [bon] = await db
    .select({ numero: bonsCaisse.numero, statut: bonsCaisse.statut, demandeur: bonsCaisse.demandeParUserId })
    .from(bonsCaisse)
    .where(and(eq(bonsCaisse.id, bonId), eq(bonsCaisse.organizationId, organizationId), isNull(bonsCaisse.deletedAt)));
  if (!bon || (!droits.caisse && bon.demandeur !== userId)) throw new Error("Bon de caisse introuvable.");
  if (bon.statut !== "decaisse") throw new Error(`${bon.numero} n'est pas décaissé : sa preuve se dépose après le décaissement.`);
  if (fichiers.length === 0) throw new Error("Joignez la facture ou le reçu.");

  const dossier = await dossierPreuves(organizationId);
  const { numeros } = await archiverPour(organizationId, userId, {
    titre: `Preuve ${bon.numero}`,
    description: description ?? `Facture ou reçu du bon de caisse ${bon.numero}`,
    dossierId: dossier?.id ?? null,
    bonCaisseId: bonId,
    fichiers,
  });
  return { numeros, bon: bon.numero, dossier: dossier?.nom ?? null };
}

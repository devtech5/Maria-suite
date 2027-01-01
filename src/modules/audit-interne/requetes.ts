import "server-only";

import { cache } from "react";
import { after } from "next/server";
import { aliasedTable, and, desc, eq, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { fmtDateIso } from "@/lib/format";
import { newId } from "@/lib/ids";
import { moduleOuvert } from "@/lib/modules/garde";
import { reglages } from "@/lib/reglages";
import { prochainNumero } from "@/lib/sequences";
import { notifier } from "@/modules/communication/notifications";
import { jourLocal } from "@/modules/presences/calcul";

import { detecter, effectif } from "./detection";
import {
  cleJustification,
  constater,
  controleDe,
  etatPoint,
  figer,
  formatNumeroAudit,
  formatNumeroCorrection,
  peutRepondreCorrection,
  pointDe,
  pointsApplicables,
  titreSujet,
  verifierCorrection,
  type Constat,
  type EtatControle,
  type EtatPoint,
  type Justifications,
  type PointVu,
  type Reponse,
  type StatutCorrection,
} from "./regles";
import { alertesAudit, auditsInternes, correctionsAudit, declarationsAudit, justificationsAudit } from "./schema";

/** Audit interne, côté base. L'entreprise en premier argument, toujours. */

export interface ActeurAudit {
  userId: string;
  auditer: boolean;
}

// ------------------------------------------------------------- constats

async function justificationsDe(org: string): Promise<Justifications> {
  const lignes = await db
    .select({ controle: justificationsAudit.controle, cible: justificationsAudit.cible, motif: justificationsAudit.motif, par: users.fullName })
    .from(justificationsAudit)
    .leftJoin(users, eq(users.id, justificationsAudit.justifieParUserId))
    .where(and(eq(justificationsAudit.organizationId, org), isNull(justificationsAudit.deletedAt)));
  return new Map(lignes.map((l) => [cleJustification(l.controle, l.cible), { motif: l.motif, par: l.par }]));
}

/** Les contrôles du jour, justifications retirées. `seulement` : quelques clés, sans relire toute l'entreprise. */
export async function constatsDe(org: string, jour: string, seulement?: readonly string[]): Promise<Constat[]> {
  const [lues, justifications] = await Promise.all([detecter(org, jour, seulement), justificationsDe(org)]);
  return [...lues].map(([cle, lecture]) => constater(cle, lecture, justifications));
}

/** Lus une fois par page. */
export const constatsDuJour = cache((org: string, jour: string) => constatsDe(org, jour));

export async function pointsDe(org: string, jour: string): Promise<PointVu[]> {
  const [lignes, n] = await Promise.all([
    db.select({ d: declarationsAudit, par: users.fullName }).from(declarationsAudit).leftJoin(users, eq(users.id, declarationsAudit.verifieParUserId)).where(and(eq(declarationsAudit.organizationId, org), isNull(declarationsAudit.deletedAt))),
    effectif(org),
  ]);
  return pointsApplicables(reglages().pays, n).map((p) => {
    const l = lignes.find((x) => x.d.point === p.cle);
    return { cle: p.cle, etat: etatPoint(p, l?.d, jour), precision: l?.d.precision ?? null, verifieLe: l?.d.verifieLe ?? null, par: l?.par ?? null };
  });
}

// -------------------------------------------------------- déclarations

export async function declarerPointPour(org: string, userId: string, point: string, reponse: Reponse, precision: string | null, jour: string): Promise<void> {
  if (!pointDe(point)) throw new Error("Point inconnu.");
  if (reponse !== "conforme" && (precision ?? "").length < 3) throw new Error(reponse === "sans_objet" ? "Indiquez pourquoi l'entreprise n'est pas concernée." : "Décrivez ce qui ne va pas.");
  const champs = { reponse, precision, verifieLe: jour, verifieParUserId: userId };
  await db
    .insert(declarationsAudit)
    .values({ id: newId(), organizationId: org, point, ...champs })
    .onConflictDoUpdate({ target: [declarationsAudit.organizationId, declarationsAudit.point], set: { ...champs, deletedAt: null, updatedAt: new Date(), version: sql`${declarationsAudit.version} + 1` } });
  await tracerPour(org, userId, { action: "audit.declarer", entite: "audit_interne", entiteId: null, apres: { point, reponse, precision } });
}

// ------------------------------------------------------ justifications

/** La pièce reste relevée, avec son explication. Son libellé vient du contrôle, pas du navigateur. */
export async function justifierPour(org: string, userId: string, controle: string, cible: string, motif: string, jour: string): Promise<string> {
  if (!controleDe(controle)) throw new Error("Contrôle inconnu.");
  if (motif.length < 10) throw new Error("Expliquez en une phrase : un contrôleur lira cette justification.");
  const [constat] = await constatsDe(org, jour, [controle]);
  const trouvee = constat?.cibles.find((c) => c.cle === cible);
  if (!trouvee) throw new Error("Cet élément n'est plus relevé : rechargez la page.");
  const champs = { libelle: trouvee.libelle, motif, justifieParUserId: userId };
  await db
    .insert(justificationsAudit)
    .values({ id: newId(), organizationId: org, controle, cible, ...champs })
    .onConflictDoUpdate({ target: [justificationsAudit.organizationId, justificationsAudit.controle, justificationsAudit.cible], set: { ...champs, deletedAt: null, updatedAt: new Date() } });
  await tracerPour(org, userId, { action: "audit.justifier", entite: "audit_interne", entiteId: null, apres: { controle, element: trouvee.libelle, motif } });
  return trouvee.libelle;
}

export async function retirerJustificationPour(org: string, userId: string, controle: string, cible: string): Promise<void> {
  const [l] = await db
    .update(justificationsAudit)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(justificationsAudit.organizationId, org), eq(justificationsAudit.controle, controle), eq(justificationsAudit.cible, cible), isNull(justificationsAudit.deletedAt)))
    .returning({ libelle: justificationsAudit.libelle, motif: justificationsAudit.motif });
  if (!l) throw new Error("Cette justification est déjà retirée.");
  await tracerPour(org, userId, { action: "audit.justification.retirer", entite: "audit_interne", entiteId: null, avant: { controle, element: l.libelle, motif: l.motif } });
}

// --------------------------------------------------------- corrections

async function verifierCompte(org: string, userId: string): Promise<void> {
  const [m] = await db.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.organizationId, org), eq(memberships.userId, userId), eq(memberships.status, "actif"), isNull(memberships.deletedAt)));
  if (!m) throw new Error("Ce compte n'est pas actif dans l'entreprise.");
}

const prevenir = (org: string, auteur: string, responsable: string, texte: string, echeance: string) =>
  responsable === auteur ? Promise.resolve() : notifier(org, [responsable], { categorie: "audit", titre: `Audit interne : une correction vous est confiée avant le ${fmtDateIso(echeance)}`, corps: texte, lien: "/audit/corrections" });

export interface SaisieCorrection {
  sujet: string | null;
  texte: string;
  responsableUserId: string;
  echeance: string;
}

export async function creerCorrectionPour(org: string, userId: string, s: SaisieCorrection, maintenant = new Date()): Promise<string> {
  if (s.sujet && !titreSujet(s.sujet)) throw new Error("Point d'audit inconnu.");
  if (s.texte.length < 3) throw new Error("Décrivez la correction attendue.");
  if (s.echeance < jourLocal(maintenant)) throw new Error("La date limite est déjà passée.");
  await verifierCompte(org, s.responsableUserId);
  const id = newId();
  const numero = await db.transaction(async (tx) => {
    const n = await prochainNumero(tx, org, formatNumeroCorrection(Number(jourLocal(maintenant).slice(0, 4))));
    await tx.insert(correctionsAudit).values({ id, organizationId: org, numero: n, creeParUserId: userId, ...s });
    return n;
  });
  await tracerPour(org, userId, { action: "audit.correction.creer", entite: "correction_audit", entiteId: id, apres: { numero, sujet: s.sujet, echeance: s.echeance } });
  await prevenir(org, userId, s.responsableUserId, s.texte, s.echeance);
  return numero;
}

async function chargerCorrection(org: string, id: string) {
  const [c] = await db.select().from(correctionsAudit).where(and(eq(correctionsAudit.organizationId, org), eq(correctionsAudit.id, id), isNull(correctionsAudit.deletedAt)));
  return c;
}

/** Change la personne ou la date d'une correction encore à faire. */
export async function replanifierCorrectionPour(org: string, userId: string, id: string, s: { responsableUserId: string; echeance: string }, jour: string): Promise<string> {
  const c = await chargerCorrection(org, id);
  if (!c) throw new Error("Correction introuvable.");
  if (c.statut !== "a_faire") throw new Error("Cette correction est terminée : rouvrez-la d'abord.");
  if (s.echeance < jour) throw new Error("La date limite est déjà passée.");
  await verifierCompte(org, s.responsableUserId);
  const [fait] = await db
    .update(correctionsAudit)
    .set({ ...s, updatedAt: new Date(), version: sql`${correctionsAudit.version} + 1` })
    .where(and(eq(correctionsAudit.id, id), eq(correctionsAudit.version, c.version)))
    .returning({ id: correctionsAudit.id });
  if (!fait) throw new Error("Un collègue vient de modifier cette correction : rechargez la page.");
  await tracerPour(org, userId, { action: "audit.correction.replanifier", entite: "correction_audit", entiteId: id, avant: { responsableUserId: c.responsableUserId, echeance: c.echeance }, apres: { numero: c.numero, ...s } });
  if (s.responsableUserId !== c.responsableUserId) await prevenir(org, userId, s.responsableUserId, c.texte, s.echeance);
  return c.numero;
}

export async function repondreCorrectionPour(org: string, acteur: ActeurAudit, id: string, vers: StatutCorrection, reponse: string | null, maintenant = new Date()): Promise<string> {
  const c = await chargerCorrection(org, id);
  if (!c || !(acteur.auditer || c.responsableUserId === acteur.userId)) throw new Error("Correction introuvable.");
  if (!peutRepondreCorrection(acteur, c.responsableUserId, vers)) throw new Error("Seul qui tient l'audit peut abandonner ou rouvrir une correction.");
  if (c.statut === vers) throw new Error("C'est déjà fait : rechargez la page.");
  if (c.statut !== "a_faire" && vers !== "a_faire") throw new Error("Cette correction est terminée : rouvrez-la d'abord.");
  if (vers === "abandonnee" && (reponse ?? "").length < 3) throw new Error("Indiquez pourquoi elle est abandonnée.");
  const ouverte = vers === "a_faire";
  const [fait] = await db
    .update(correctionsAudit)
    .set({ statut: vers, reponse: ouverte ? null : reponse, traiteeParUserId: ouverte ? null : acteur.userId, traiteeLe: ouverte ? null : maintenant, updatedAt: maintenant, version: sql`${correctionsAudit.version} + 1` })
    .where(and(eq(correctionsAudit.id, id), eq(correctionsAudit.version, c.version)))
    .returning({ id: correctionsAudit.id });
  if (!fait) throw new Error("Un collègue vient de répondre : rechargez la page.");
  await tracerPour(org, acteur.userId, { action: "audit.correction.repondre", entite: "correction_audit", entiteId: id, avant: { statut: c.statut }, apres: { numero: c.numero, statut: vers, reponse } });
  if (vers === "faite" && c.creeParUserId && c.creeParUserId !== acteur.userId) {
    await notifier(org, [c.creeParUserId], { categorie: "audit", titre: `Correction ${c.numero} déclarée faite`, corps: reponse || c.texte, lien: "/audit/corrections" });
  }
  return c.numero;
}

const responsables = aliasedTable(users, "responsables");

/** Toutes pour qui tient l'audit, les siennes pour les autres. L'état se recalcule sur les pièces. */
export async function correctionsDe(org: string, acteur: ActeurAudit, jour: string, constats?: readonly Constat[]) {
  const lignes = await db
    .select({
      id: correctionsAudit.id,
      numero: correctionsAudit.numero,
      sujet: correctionsAudit.sujet,
      texte: correctionsAudit.texte,
      responsableUserId: correctionsAudit.responsableUserId,
      responsable: responsables.fullName,
      echeance: correctionsAudit.echeance,
      statut: correctionsAudit.statut,
      reponse: correctionsAudit.reponse,
    })
    .from(correctionsAudit)
    .leftJoin(responsables, eq(responsables.id, correctionsAudit.responsableUserId))
    .where(and(eq(correctionsAudit.organizationId, org), isNull(correctionsAudit.deletedAt), acteur.auditer ? undefined : eq(correctionsAudit.responsableUserId, acteur.userId)))
    .orderBy(desc(correctionsAudit.createdAt));
  const sujets = [...new Set(lignes.flatMap((l) => (l.statut === "faite" && l.sujet ? [l.sujet] : [])))];
  const controles = sujets.filter((s) => controleDe(s));
  const [vus, points] = await Promise.all([
    constats ?? (controles.length ? constatsDe(org, jour, controles) : []),
    sujets.length > controles.length ? pointsDe(org, jour) : [],
  ]);
  const etats = new Map<string, EtatControle | EtatPoint>([...vus.map((c) => [c.cle, c.etat] as const), ...points.map((p) => [p.cle, p.etat] as const)]);
  return lignes.map((l) => ({ ...l, titre: titreSujet(l.sujet), verification: verifierCorrection(l, l.sujet ? etats.get(l.sujet) : undefined, jour) }));
}
export type CorrectionVue = Awaited<ReturnType<typeof correctionsDe>>[number];

/** Pour le menu : sans relire les contrôles. */
export const compteCorrections = cache(async (org: string, acteurId: string, auditer: boolean): Promise<{ total: number; ouvertes: number }> => {
  const [l] = await db
    .select({ total: sql<number>`count(*)::int`, ouvertes: sql<number>`(count(*) filter (where ${correctionsAudit.statut} = 'a_faire'))::int` })
    .from(correctionsAudit)
    .where(and(eq(correctionsAudit.organizationId, org), isNull(correctionsAudit.deletedAt), auditer ? undefined : eq(correctionsAudit.responsableUserId, acteurId)));
  return l;
});

// ------------------------------------------------------- audits arrêtés

export async function arreterAuditPour(org: string, auteur: { userId: string; nom: string }, conclusion: string | null, maintenant = new Date()): Promise<{ id: string; numero: string }> {
  const jour = jourLocal(maintenant);
  const constats = await constatsDe(org, jour);
  // Un audit troué se comparerait mal au suivant, et le papier mentirait.
  const panne = constats.find((c) => c.etat === "panne");
  if (panne) throw new Error(`« ${controleDe(panne.cle)!.titre} » n'a pas pu être lu. Réessayez dans un instant.`);
  const [points, corrections] = await Promise.all([pointsDe(org, jour), correctionsDe(org, { userId: auteur.userId, auditer: true }, jour, constats)]);
  const contenu = figer(constats, points, corrections.map((c) => ({ numero: c.numero, texte: c.texte, responsable: c.responsable, echeance: c.echeance, etat: c.verification })));
  const id = newId();
  const numero = await db.transaction(async (tx) => {
    const n = await prochainNumero(tx, org, formatNumeroAudit(Number(jour.slice(0, 4))));
    await tx.insert(auditsInternes).values({ id, organizationId: org, numero: n, jour, contenu, conclusion, arreteParUserId: auteur.userId, arreteParNom: auteur.nom });
    return n;
  });
  await tracerPour(org, auteur.userId, { action: "audit.arreter", entite: "audit_interne", entiteId: id, apres: { numero, ...contenu.synthese } });
  return { id, numero };
}

/** Du plus récent au plus ancien. */
export const auditsDe = (org: string) =>
  db.select().from(auditsInternes).where(and(eq(auditsInternes.organizationId, org), isNull(auditsInternes.deletedAt))).orderBy(desc(auditsInternes.createdAt));
export type AuditArrete = Awaited<ReturnType<typeof auditsDe>>[number];

// -------------------------------------------------------------- rappels

/**
 * Annonce les points critiques NOUVEAUX à qui tient l'audit, en une seule
 * notification, et chaque correction en retard à son responsable.
 */
export async function rappelerAuditPour(org: string, jour: string): Promise<number> {
  const constats = await constatsDe(org, jour);
  const critiques = constats.filter((c) => controleDe(c.cle)!.gravite === "critique");
  const connues = await db.select().from(alertesAudit).where(eq(alertesAudit.organizationId, org));
  // Un problème réglé quitte la liste ; un contrôle illisible ou sans réponse ne prouve rien.
  const lus = new Set(critiques.filter((c) => c.etat !== "panne" && c.etat !== "impossible").map((c) => c.cle as string));
  const presentes = new Set(critiques.flatMap((c) => c.cibles.map((x) => cleJustification(c.cle, x.cle))));
  for (const a of connues) if (lus.has(a.controle) && !presentes.has(cleJustification(a.controle, a.cible))) await db.delete(alertesAudit).where(eq(alertesAudit.id, a.id));

  const nouvelles = critiques.flatMap((c) => c.cibles.map((x) => ({ id: newId(), organizationId: org, controle: c.cle as string, cible: x.cle })));
  const annoncees: { controle: string }[] = [];
  // L'insertion EST la sélection : deux serveurs ne préviennent pas deux fois.
  for (let i = 0; i < nouvelles.length; i += 500) annoncees.push(...(await db.insert(alertesAudit).values(nouvelles.slice(i, i + 500)).onConflictDoNothing().returning({ controle: alertesAudit.controle })));
  if (annoncees.length > 0) {
    const titres = [...new Set(annoncees.map((a) => a.controle))].map((cle) => `${controleDe(cle)!.titre} (${annoncees.filter((a) => a.controle === cle).length})`);
    await notifier(org, await utilisateursAyantDroit(org, "audit.consulter"), {
      categorie: "audit",
      titre: annoncees.length === 1 ? "Audit interne : un nouveau point critique" : `Audit interne : ${annoncees.length} nouveaux points critiques`,
      corps: titres.slice(0, 6).join(". "),
      lien: "/audit",
    });
  }

  const c = correctionsAudit;
  const retards = await db
    .update(c)
    .set({ rappelePour: c.echeance })
    .where(and(eq(c.organizationId, org), isNull(c.deletedAt), eq(c.statut, "a_faire"), isNotNull(c.responsableUserId), lt(c.echeance, jour), or(isNull(c.rappelePour), ne(c.rappelePour, c.echeance))))
    .returning();
  for (const r of retards) await notifier(org, [r.responsableUserId!], { categorie: "audit", titre: `Correction ${r.numero} en retard depuis le ${fmtDateIso(r.echeance!)}`, corps: r.texte, lien: "/audit/corrections" });
  return annoncees.length + retards.length;
}

/** L'audit relit toute l'entreprise : quatre fois par jour suffisent. */
const PAS_MS = 6 * 60 * 60_000;
const verifiees = new Map<string, number>();

/** Rappels APRÈS la réponse, au plus un toutes les six heures et par processus. */
export function rappelerAuditApresReponse(org: string): void {
  if (!moduleOuvert("audit")) return;
  const maintenant = Date.now();
  if (maintenant - (verifiees.get(org) ?? 0) < PAS_MS) return;
  verifiees.set(org, maintenant);
  after(() =>
    rappelerAuditPour(org, jourLocal(new Date())).then(
      () => undefined,
      (erreur) => console.error("Rappel de l'audit interne", erreur),
    ),
  );
}

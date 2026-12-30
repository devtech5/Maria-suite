import "server-only";

import { and, count, desc, eq, gte, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { auditLogs, memberships, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { prochainNumero, type Transaction } from "@/lib/sequences";
import { notifier, notifierDetenteurs } from "@/modules/communication/notifications";

import { jourLocal, joursEntre } from "./calcul";
import { reglagesDe } from "./creation";
import { periodeNote, refusNote, type SaisieNote, type StatutNote } from "./notes-regles";
import { conges, joursFeries, notesService } from "./schema";

/** Notes de service « jour férié » : base et notifications. Règles dans `notes-regles.ts` ; les droits se vérifient dans l'action. */

const LIEN = "/presences/notes";

const tracer = (tx: Transaction, organizationId: string, userId: string, action: string, id: string, apres: unknown, avant?: unknown) =>
  tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "note_service", entityId: id, after: apres, before: avant });

async function controler(organizationId: string, s: SaisieNote): Promise<void> {
  const r = await reglagesDe(organizationId);
  const refus = refusNote(s, jourLocal(new Date(), r.fuseau), r.joursTravailles);
  if (refus) throw new Error(refus);
}

async function verrouiller(tx: Transaction, organizationId: string, id: string, statut: StatutNote) {
  const [n] = await tx.select().from(notesService).where(and(eq(notesService.id, id), eq(notesService.organizationId, organizationId), isNull(notesService.deletedAt))).for("update");
  if (!n) throw new Error("Note de service introuvable.");
  if (n.statut !== statut) throw new Error(statut === "a_valider" ? "Cette note est déjà publiée ou annulée." : "Cette note n'est pas publiée.");
  return n;
}

const comptesActifs = async (organizationId: string) =>
  (
    await db
      .select({ id: users.id })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.status, "actif"), isNull(memberships.deletedAt), eq(users.status, "actif")))
  ).map((u) => u.id);

/** Prépare une note, ou corrige celle qui attend. */
export async function enregistrerNotePour(organizationId: string, userId: string, s: SaisieNote, id?: string): Promise<string> {
  await controler(organizationId, s);
  const valeurs = { du: s.du, au: s.au, libelle: s.libelle, objet: s.objet, corps: s.corps };
  const noteId = id ?? newId();
  await db.transaction(async (tx) => {
    if (id) {
      const avant = await verrouiller(tx, organizationId, id, "a_valider");
      await tx.update(notesService).set({ ...valeurs, updatedAt: new Date(), version: sql`${notesService.version} + 1` }).where(eq(notesService.id, id));
      await tracer(tx, organizationId, userId, "note_service.modifier", id, valeurs, { du: avant.du, au: avant.au, libelle: avant.libelle, objet: avant.objet, corps: avant.corps });
    } else {
      await tx.insert(notesService).values({ id: noteId, organizationId, ...valeurs, prepareParUserId: userId });
      await tracer(tx, organizationId, userId, "note_service.preparer", noteId, valeurs);
    }
  });
  return noteId;
}

export const demanderPublication = (organizationId: string, userId: string, s: SaisieNote) =>
  notifierDetenteurs(organizationId, "budgets.direction.valider", { categorie: "presence", titre: "Note de service à valider", corps: s.objet, lien: LIEN }, userId);

/**
 * Publie : le numéro, les jours au calendrier et la note ne font qu'une
 * transaction, puis tout le monde est prévenu. Un jour déjà férié reste tel
 * quel : annuler la note ne le retirerait pas.
 */
export async function publierNotePour(organizationId: string, userId: string, id: string): Promise<{ numero: string; conges: number }> {
  const r = await reglagesDe(organizationId);
  const aujourdhui = jourLocal(new Date(), r.fuseau);
  const { note, numero } = await db.transaction(async (tx) => {
    const n = await verrouiller(tx, organizationId, id, "a_valider");
    const refus = refusNote(n, aujourdhui, r.joursTravailles);
    if (refus) throw new Error(refus);
    const annee = aujourdhui.slice(0, 4);
    const numero = await prochainNumero(tx, organizationId, { cle: "note_service", prefix: `NDS-${annee}-`, padding: 5, periode: annee });
    const maintenant = new Date();
    await tx
      .update(notesService)
      .set({ statut: "publiee", numero, publieeLe: maintenant, publieeParUserId: userId, updatedAt: maintenant, version: sql`${notesService.version} + 1` })
      .where(eq(notesService.id, id));
    await tx
      .insert(joursFeries)
      .values(joursEntre(n.du, n.au).map((jour) => ({ id: newId(), organizationId, jour, libelle: n.libelle, noteId: id })))
      .onConflictDoUpdate({
        target: [joursFeries.organizationId, joursFeries.jour],
        set: { libelle: n.libelle, noteId: id, deletedAt: null, updatedAt: maintenant },
        setWhere: isNotNull(joursFeries.deletedAt),
      });
    await tracer(tx, organizationId, userId, "note_service.publier", id, { numero, du: n.du, au: n.au });
    return { note: n, numero };
  });

  await notifier(organizationId, await comptesActifs(organizationId), {
    categorie: "presence",
    titre: `Note de service : ${note.objet}`,
    corps: note.corps,
    lien: `/imprimer/note-service/${id}`,
  });
  const [{ n }] = await db
    .select({ n: count() })
    .from(conges)
    .where(and(eq(conges.organizationId, organizationId), eq(conges.statut, "approuve"), eq(conges.nature, "paye"), lte(conges.debut, note.au), gte(conges.fin, note.du), isNull(conges.deletedAt)));
  return { numero, conges: n };
}

/** Annule une note publiée : ses jours redeviennent ordinaires, la note reste lisible avec son motif. */
export async function annulerNotePour(organizationId: string, userId: string, id: string, motif: string): Promise<{ numero: string }> {
  if (motif.trim().length < 3) throw new Error("Indiquez le motif de l'annulation.");
  const note = await db.transaction(async (tx) => {
    const n = await verrouiller(tx, organizationId, id, "publiee");
    const maintenant = new Date();
    await tx
      .update(notesService)
      .set({ statut: "annulee", annuleeLe: maintenant, motifAnnulation: motif.trim().slice(0, 300), updatedAt: maintenant, version: sql`${notesService.version} + 1` })
      .where(eq(notesService.id, id));
    await tx.delete(joursFeries).where(and(eq(joursFeries.organizationId, organizationId), eq(joursFeries.noteId, id)));
    await tracer(tx, organizationId, userId, "note_service.annuler", id, { numero: n.numero, motif: motif.trim() });
    return n;
  });
  await notifier(organizationId, await comptesActifs(organizationId), {
    categorie: "presence",
    titre: `Note de service ${note.numero} annulée`,
    corps: `${periodeNote(note.du, note.au)} : ${motif.trim()}`,
    lien: `/imprimer/note-service/${id}`,
  });
  return { numero: note.numero! };
}

/** Retire une note qui attendait ; qui l'avait préparée en est prévenu. */
export async function supprimerNotePour(organizationId: string, userId: string, id: string): Promise<void> {
  const n = await db.transaction(async (tx) => {
    const n = await verrouiller(tx, organizationId, id, "a_valider");
    await tx.update(notesService).set({ deletedAt: new Date(), updatedAt: new Date(), version: sql`${notesService.version} + 1` }).where(eq(notesService.id, id));
    await tracer(tx, organizationId, userId, "note_service.supprimer", id, null, { du: n.du, au: n.au, objet: n.objet });
    return n;
  });
  if (n.prepareParUserId !== userId) await notifier(organizationId, [n.prepareParUserId], { categorie: "presence", titre: "Note de service non retenue", corps: n.objet, lien: LIEN });
}

const preparateur = alias(users, "preparateur");
const editeur = alias(users, "editeur");

/** Les notes de l'entreprise, la plus récente en tête ; celles qui attendent ne se montrent qu'à qui les prépare. */
export async function listerNotes(organizationId: string, avecAttente: boolean, id?: string) {
  const lignes = await db
    .select({ note: notesService, preparePar: preparateur.fullName, publieePar: editeur.fullName })
    .from(notesService)
    .leftJoin(preparateur, eq(preparateur.id, notesService.prepareParUserId))
    .leftJoin(editeur, eq(editeur.id, notesService.publieeParUserId))
    .where(
      and(
        eq(notesService.organizationId, organizationId),
        isNull(notesService.deletedAt),
        avecAttente ? undefined : sql`${notesService.statut} <> 'a_valider'`,
        id ? eq(notesService.id, id) : undefined,
      ),
    )
    .orderBy(desc(notesService.du), desc(notesService.createdAt))
    .limit(200);
  return lignes.map(({ note, ...l }) => ({ ...note, ...l, statut: note.statut as StatutNote }));
}

export type NoteVue = Awaited<ReturnType<typeof listerNotes>>[number];

export const noteDe = async (organizationId: string, id: string): Promise<NoteVue | null> => (await listerNotes(organizationId, true, id))[0] ?? null;

import "server-only";

import { and, eq, inArray, isNull, max } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { newId } from "@/lib/ids";

import { ouvrages, postesDqe } from "./dqe-schema";
import { GABARIT, generer, ouvragesDeDepart, prixDepartDisponibles, REFUS_PRIX_DEPART, type Generation, type PrixBibliotheque, type SaisieGenerateur } from "./generateur-regles";
import { projets } from "./schema";

/** Les prix de la bibliothèque pour les codes du gabarit : ouvrages actifs seulement. */
export async function prixBibliotheque(organizationId: string): Promise<Map<string, PrixBibliotheque>> {
  const lignes = await db
    .select()
    .from(ouvrages)
    .where(
      and(
        eq(ouvrages.organizationId, organizationId),
        isNull(ouvrages.deletedAt),
        eq(ouvrages.actif, true),
        inArray(
          ouvrages.code,
          GABARIT.map((g) => g.code),
        ),
      ),
    );
  return new Map(lignes.map((o) => [o.code, { ouvrageId: o.id, prixUnitaire: o.prixUnitaire, debourseUnitaire: o.materiaux + o.mainOeuvre + o.materiel }]));
}

/**
 * Verse la génération dans le DQE du projet. Le calcul est REFAIT ici, sur
 * la saisie et la bibliothèque du moment, jamais repris du navigateur. Un
 * DQE qui a déjà des postes n'est complété que sur demande expresse.
 */
export async function genererDqePour(
  organizationId: string,
  userId: string,
  projetId: string,
  saisie: SaisieGenerateur,
  completer: boolean,
): Promise<{ postes: number; generation: Generation }> {
  if (!prixDepartDisponibles()) throw new Error(REFUS_PRIX_DEPART);
  const generation = generer(saisie, await prixBibliotheque(organizationId));
  return db.transaction(async (tx) => {
    const [p] = await tx
      .select({ code: projets.code, statut: projets.statut })
      .from(projets)
      .where(and(eq(projets.id, projetId), eq(projets.organizationId, organizationId), isNull(projets.deletedAt)))
      .for("update");
    if (!p) throw new Error("Projet introuvable.");
    if (p.statut === "annule" || p.statut === "termine") throw new Error(`Le projet ${p.code} est clos : son DQE ne change plus.`);
    const existants = await tx
      .select({ lot: postesDqe.lot, rang: max(postesDqe.rang) })
      .from(postesDqe)
      .where(and(eq(postesDqe.organizationId, organizationId), eq(postesDqe.projetId, projetId), isNull(postesDqe.deletedAt)))
      .groupBy(postesDqe.lot);
    if (existants.length > 0 && !completer) throw new Error(`Le DQE du projet ${p.code} a déjà des postes : cochez « Compléter le DQE existant » pour ajouter ceux-ci à la suite.`);
    const rangs = new Map(existants.map((e) => [e.lot, e.rang ?? 0]));
    await tx.insert(postesDqe).values(
      generation.lignes.map((l) => {
        const rang = (rangs.get(l.lot) ?? 0) + 1;
        rangs.set(l.lot, rang);
        return {
          id: newId(),
          organizationId,
          projetId,
          lot: l.lot,
          rang,
          ouvrageId: l.ouvrageId,
          code: l.code,
          designation: l.designation,
          unite: l.unite,
          quantiteMilliemes: l.quantiteMilliemes,
          prixUnitaire: l.prixUnitaire,
          debourseUnitaire: l.debourseUnitaire,
          creeParUserId: userId,
        };
      }),
    );
    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId,
      userId,
      action: "dqe.generer",
      entityType: "projet",
      entityId: projetId,
      after: { projet: p.code, ...saisie, postes: generation.lignes.length, totalHt: generation.totalHt },
    });
    return { postes: generation.lignes.length, generation };
  });
}

/** Ajoute à la bibliothèque les ouvrages de départ qui n'y sont pas encore (par code). */
export async function chargerBibliothequeDepartPour(organizationId: string, userId: string): Promise<{ ajoutes: number }> {
  if (!prixDepartDisponibles()) throw new Error(REFUS_PRIX_DEPART);
  return db.transaction(async (tx) => {
    const depart = ouvragesDeDepart();
    const presents = new Set(
      (
        await tx
          .select({ code: ouvrages.code })
          .from(ouvrages)
          .where(
            and(
              eq(ouvrages.organizationId, organizationId),
              isNull(ouvrages.deletedAt),
              inArray(
                ouvrages.code,
                depart.map((o) => o.code),
              ),
            ),
          )
      ).map((o) => o.code),
    );
    const nouveaux = depart.filter((o) => !presents.has(o.code));
    if (nouveaux.length > 0) {
      await tx.insert(ouvrages).values(nouveaux.map((o) => ({ id: newId(), organizationId, ...o })));
      await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action: "ouvrage.depart", entityType: "ouvrage", entityId: organizationId, after: { ajoutes: nouveaux.length } });
    }
    return { ajoutes: nouveaux.length };
  });
}

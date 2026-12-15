import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { newId } from "@/lib/ids";

import { suivreBudget, type DepenseSuivie, type SuiviBudgetChantier } from "./budget-regles";
import { dqeDe, type Dqe } from "./dqe";
import { depensesPostesDqe, postesDqe } from "./dqe-schema";
import { depenses, projets } from "./schema";
import { conditionsDe, listerSituations } from "./situations";

export interface DepenseBudget extends DepenseSuivie {
  numero: string;
  objet: string;
}

/** Les dépenses du projet, avec le poste du DQE auquel chacune est rattachée. */
export async function depensesDuProjet(organizationId: string, projetId: string): Promise<DepenseBudget[]> {
  const lignes = await db
    .select({
      id: depenses.id,
      numero: depenses.numero,
      objet: depenses.objet,
      statut: depenses.statut,
      montant: depenses.montant,
      tauxTva: depenses.tauxTva,
      posteId: depensesPostesDqe.posteId,
    })
    .from(depenses)
    .leftJoin(depensesPostesDqe, and(eq(depensesPostesDqe.depenseId, depenses.id), isNull(depensesPostesDqe.deletedAt)))
    .where(and(eq(depenses.organizationId, organizationId), eq(depenses.projetId, projetId), isNull(depenses.deletedAt)))
    .orderBy(asc(depenses.numero));
  return lignes.map((l) => ({ ...l, posteId: l.posteId ?? null }));
}

export interface BudgetChantier {
  dqe: Dqe;
  suivi: SuiviBudgetChantier;
  depenses: DepenseBudget[];
  /** Montant du marché HT : conditions du marché, sinon total du DQE. */
  marcheHt: number | null;
  /** Dernière situation active : cumul HT et avancement. */
  situation: { numero: string; cumulHt: number; avancementBp: number } | null;
}

export async function budgetChantier(organizationId: string, projetId: string): Promise<BudgetChantier> {
  const [dqe, lesDepenses, conditions, situations] = await Promise.all([
    dqeDe(organizationId, projetId),
    depensesDuProjet(organizationId, projetId),
    conditionsDe(organizationId, projetId),
    listerSituations(organizationId, projetId),
  ]);
  const derniere = situations.filter((s) => !s.annulee).at(-1) ?? null;
  return {
    dqe,
    suivi: suivreBudget(
      dqe.lots.flatMap((l) => l.postes),
      lesDepenses,
    ),
    depenses: lesDepenses,
    marcheHt: conditions.conditions?.montantMarcheHt ?? (dqe.totalHt > 0 ? dqe.totalHt : null),
    situation: derniere ? { numero: derniere.numero, cumulHt: derniere.cumulTravauxHt, avancementBp: derniere.avancementBp } : null,
  };
}

/**
 * Rattache une dépense du projet à un poste de SON DQE, ou l'en détache
 * (poste nul). Le circuit de la dépense n'en est pas touché.
 */
export async function rattacherDepensePour(organizationId: string, userId: string, depenseId: string, posteId: string | null): Promise<{ projetId: string }> {
  return db.transaction(async (tx) => {
    const [d] = await tx
      .select({ id: depenses.id, numero: depenses.numero, projetId: depenses.projetId, statutProjet: projets.statut })
      .from(depenses)
      .leftJoin(projets, eq(projets.id, depenses.projetId))
      .where(and(eq(depenses.id, depenseId), eq(depenses.organizationId, organizationId), isNull(depenses.deletedAt)));
    if (!d) throw new Error("Dépense introuvable.");
    if (!d.projetId) throw new Error(`La dépense ${d.numero} n'est rattachée à aucun projet.`);
    if (d.statutProjet === "annule") throw new Error("Le projet est annulé : son budget ne bouge plus.");
    let designation: string | null = null;
    if (posteId) {
      const [p] = await tx
        .select({ id: postesDqe.id, designation: postesDqe.designation })
        .from(postesDqe)
        .where(and(eq(postesDqe.id, posteId), eq(postesDqe.organizationId, organizationId), eq(postesDqe.projetId, d.projetId), isNull(postesDqe.deletedAt)));
      if (!p) throw new Error("Ce poste n'appartient pas au DQE du projet de la dépense.");
      designation = p.designation;
    }
    const [lien] = await tx.select({ id: depensesPostesDqe.id }).from(depensesPostesDqe).where(eq(depensesPostesDqe.depenseId, depenseId)).for("update");
    if (posteId === null) {
      if (lien) await tx.delete(depensesPostesDqe).where(eq(depensesPostesDqe.id, lien.id));
    } else if (lien) {
      await tx
        .update(depensesPostesDqe)
        .set({ posteId, rattacheeParUserId: userId, deletedAt: null, updatedAt: new Date() })
        .where(eq(depensesPostesDqe.id, lien.id));
    } else {
      await tx.insert(depensesPostesDqe).values({ id: newId(), organizationId, depenseId, posteId, rattacheeParUserId: userId });
    }
    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId,
      userId,
      action: "depense.poste_dqe",
      entityType: "depense",
      entityId: depenseId,
      after: { numero: d.numero, poste: designation },
    });
    return { projetId: d.projetId };
  });
}

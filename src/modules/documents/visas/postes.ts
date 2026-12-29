import "server-only";

import { cache } from "react";
import { and, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { clePoste } from "@/modules/personnes/postes";
import { affectationsPostes, employees, postes } from "@/modules/personnes/schema";

import type { CaseVisa } from "./regles";

type Titulaire = Pick<CaseVisa, "nom" | "comptes">;

/**
 * Qui tient chaque poste au Personnel, et son compte. Même ordre que
 * `titulairesDesPostes` : le nom imprimé est celui dont on attend la signature.
 */
export const titulairesVisas = cache(async (organizationId: string) => {
  const enPoste = and(eq(employees.organizationId, organizationId), eq(employees.actif, true), isNull(employees.deletedAt));
  const champs = { id: employees.id, superieurId: employees.superieurId, nom: employees.nom, userId: employees.userId, debut: employees.debut };
  const [referentiel, affectes, fiches] = await Promise.all([
    db.select({ id: postes.id, libelle: postes.libelle }).from(postes).where(and(eq(postes.organizationId, organizationId), isNull(postes.deletedAt))),
    db
      .select({ ...champs, libelle: postes.libelle, principal: affectationsPostes.principal })
      .from(affectationsPostes)
      .innerJoin(postes, eq(postes.id, affectationsPostes.posteId))
      .innerJoin(employees, eq(employees.id, affectationsPostes.employeeId))
      .where(and(eq(affectationsPostes.organizationId, organizationId), isNull(affectationsPostes.deletedAt), enPoste)),
    db.select({ ...champs, libelle: employees.poste }).from(employees).where(enPoste),
  ]);
  const tous = [...affectes, ...fiches.map((f) => ({ ...f, principal: true }))].sort(
    (a, b) => Number(b.principal) - Number(a.principal) || a.debut.localeCompare(b.debut) || a.nom.localeCompare(b.nom, "fr"),
  );
  const libelles = new Map(referentiel.map((p) => [p.id, p.libelle]));
  const parFiche = new Map(fiches.map((f) => [f.id, f]));
  const compteDe = (f: (typeof fiches)[number] | undefined): Titulaire => ({ nom: f?.nom ?? null, comptes: [f?.userId] });
  return {
    postes: referentiel,
    /** Le collaborateur d'une fiche du Personnel. */
    collaborateur: (employeeId: string | null | undefined) => compteDe(parFiche.get(employeeId ?? "")),
    /** Le collaborateur en poste qui porte exactement ce nom. */
    nomme: (nom: string): Titulaire => ({ nom, comptes: fiches.filter((f) => clePoste(f.nom) === clePoste(nom)).map((f) => f.userId) }),
    /** Son supérieur dans l'organigramme, d'après sa fiche ou son compte. */
    superieurDe(qui: { employeeId?: string | null; userId?: string | null }): Titulaire {
      const f = parFiche.get(qui.employeeId ?? "") ?? fiches.find((x) => x.userId !== null && x.userId === qui.userId);
      return compteDe(parFiche.get(f?.superieurId ?? ""));
    },
    du(libelle: string): Titulaire {
      const eux = tous.filter((t) => clePoste(t.libelle) === clePoste(libelle));
      return { nom: eux[0]?.nom ?? null, comptes: [...new Set(eux.map((t) => t.userId))] };
    },
    libelleDe: (id: string) => libelles.get(id) ?? null,
  };
});

export type Titulaires = Awaited<ReturnType<typeof titulairesVisas>>;

type Regle = Omit<CaseVisa, "place" | "qualite">;

/** La comptable : le poste, sinon qui passe les écritures. */
export const comptable = (t: Titulaires): Regle => ({ ...t.du("Comptable"), droits: ["comptabilite.ecriture.enregistrer"] });

/** La PDG : le poste, sinon qui décide pour la direction. */
export const pdg = (t: Titulaires): Regle => ({ ...t.du("PDG"), droits: ["budgets.direction.valider"] });

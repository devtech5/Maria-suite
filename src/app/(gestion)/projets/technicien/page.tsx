import type { Metadata } from "next";
import Link from "next/link";

import { EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { aujourdhuiPour } from "@/modules/crm/requetes";
import { LIBELLE_PHASE, phaseEnRetard } from "@/modules/technicien/regles";
import { chantiersDuTechnicien } from "@/modules/technicien/requetes";

export const metadata: Metadata = { title: "Espace technicien" };

const BOUTON = "h-cible inline-flex items-center justify-center rounded-lg border border-[var(--filet)] px-3 text-sm font-semibold hover:bg-[var(--surface-creuse)]";

/** Tous les chantiers ouverts et ce que le technicien y doit. */
export default async function PageTechnicien() {
  const { organizationId } = await exigerEntreprise();
  const aujourdhui = await aujourdhuiPour(organizationId);
  const chantiers = await chantiersDuTechnicien(organizationId, aujourdhui);
  return (
    <>
      <EnTetePage titre="Espace technicien" sousTitre="Préparer, contrôler et rendre compte, chantier par chantier" />
      {chantiers.length === 0 ? (
        <EtatVide titre="Aucun chantier ouvert" message="Dès qu'un projet s'ouvre, sa préparation, ses contrôles et son rapport de la semaine se suivent ici." />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {chantiers.map((c) => {
            const retard = c.plan && !c.plan.pretLe ? phaseEnRetard(c.plan.debut, c.plan.etapes, aujourdhui) : null;
            return (
              <li key={c.id} className="flex flex-col gap-3 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
                <div>
                  <p className="chiffres text-xs text-[var(--encre-faible)]">{c.code}</p>
                  <h2 className="font-semibold">{c.nom}</h2>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {!c.plan ? (
                    <Pastille>Plan de travail à ouvrir</Pastille>
                  ) : c.plan.pretLe ? (
                    <Pastille ton="valide">Prêt à démarrer</Pastille>
                  ) : (
                    <Pastille ton={retard ? "danger" : "alerte"}>{retard ? `${LIBELLE_PHASE[retard]} en retard` : "En préparation"}</Pastille>
                  )}
                  <Pastille ton={c.hebdo && c.hebdo !== "brouillon" ? "valide" : "neutre"}>{c.hebdo && c.hebdo !== "brouillon" ? "Rapport de la semaine transmis" : "Rapport de la semaine à faire"}</Pastille>
                  {c.reservesOuvertes > 0 && (
                    <Pastille ton={c.reservesEnRetard ? "danger" : "alerte"}>
                      {c.reservesOuvertes} réserve{c.reservesOuvertes > 1 ? "s" : ""} à lever{c.reservesEnRetard ? `, ${c.reservesEnRetard} en retard` : ""}
                    </Pastille>
                  )}
                </div>
                <div className="actions-ligne mt-auto flex flex-wrap gap-2">
                  <Link href={`/projets/${c.id}/preparation`} className={BOUTON}>
                    Préparation
                  </Link>
                  <Link href={`/projets/${c.id}/controles`} className={BOUTON}>
                    Contrôles
                  </Link>
                  <Link href={`/projets/${c.id}/hebdo`} className={BOUTON}>
                    Rapport de la semaine
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

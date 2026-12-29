import type { Metadata } from "next";
import Link from "next/link";

import { EnTetePage, EtatVide, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { departements } from "@/modules/budgets/budgets";
import { accesPlanning } from "@/modules/planning/acces";
import { titreJour } from "@/modules/planning/affichage";
import { nomsProjets, planningsDe, projetsLances } from "@/modules/planning/departement";
import { preparePour, STATUTS_DEPARTEMENT, type StatutPlanningDepartement } from "@/modules/planning/departement-regles";
import { lundiDe } from "@/modules/planning/calcul";
import { fuseauEntreprise } from "@/modules/planning/requetes";
import { ajouterJours, jourLocal } from "@/modules/presences/calcul";

import { NouveauPlanning } from "./composants";

export const metadata: Metadata = { title: "Plannings des départements" };

/** Ce que chaque département propose pour les projets lancés ; validé, il s'inscrit au planning commun. */
export default async function PageDepartements() {
  const { session, departemental, departement } = await accesPlanning();
  const org = session.organizationId;
  const [plannings, services, projets, fuseau] = await Promise.all([planningsDe(org, departemental), departements(org), projetsLances(org), fuseauEntreprise(org)]);
  const noms = await nomsProjets(org, plannings.flatMap((p) => p.projetIds));
  const siens = services.filter((s) => preparePour(departemental, s.id));
  const lundi = ajouterJours(lundiDe(jourLocal(new Date(), fuseau)), 7);
  const ordre: StatutPlanningDepartement[] = ["propose", "a_corriger", "brouillon", "valide"];
  const tries = [...plannings].sort((a, b) => ordre.indexOf(a.statut as StatutPlanningDepartement) - ordre.indexOf(b.statut as StatutPlanningDepartement));

  return (
    <>
      <EnTetePage
        titre="Plannings des départements"
        sousTitre="Un département propose son planning sur un ou plusieurs projets lancés. Validé par la direction, il s'inscrit au planning commun."
        actions={siens.length > 0 && projets.length > 0 ? <NouveauPlanning services={siens} parDefaut={departement?.id ?? siens[0].id} projets={projets} debut={lundi} fin={ajouterJours(lundi, 4)} /> : undefined}
      />
      {projets.length === 0 && siens.length > 0 && <p className="mb-4 rounded-xl border border-[var(--filet)] bg-[var(--surface)] px-4 py-3 text-sm">Aucun projet n&apos;est lancé. Un planning se propose sur un projet « en cours » : la direction le passe à cet état depuis sa fiche.</p>}
      {siens.length === 0 && <p className="mb-4 rounded-xl border border-[var(--filet)] bg-[var(--surface)] px-4 py-3 text-sm">Votre fiche au Personnel ne porte pas de département : vous lisez les plannings, sans en proposer.</p>}
      {tries.length === 0 ? (
        <EtatVide titre="Aucun planning pour l'instant" message="Le premier planning proposé par un département apparaîtra ici." />
      ) : (
        <Tableau>
          <thead>
            <tr>
              <Th>Planning</Th>
              <Th>Étape</Th>
              <Th>Période</Th>
              <Th>Projets</Th>
              <Th aligne="droite">Activités</Th>
            </tr>
          </thead>
          <tbody>
            {tries.map((p) => {
              const statut = STATUTS_DEPARTEMENT[p.statut as StatutPlanningDepartement];
              return (
                <tr key={p.id} className="hover:bg-[var(--surface-creuse)]">
                  <Td fort>
                    <Link href={`/planning/departements/${p.id}`} className="text-marque-600 hover:underline">
                      {p.titre}
                    </Link>
                    <span className="block text-xs font-normal text-[var(--encre-faible)]">{[p.departement, p.numero].filter(Boolean).join(" · ")}</span>
                  </Td>
                  <Td>
                    <Pastille ton={statut.ton}>{statut.libelle}</Pastille>
                  </Td>
                  <Td>
                    {titreJour(p.debut)} au {titreJour(p.fin)}
                  </Td>
                  <Td>{p.projetIds.map((id) => noms.get(id) ?? "Projet retiré").join(", ")}</Td>
                  <Td aligne="droite" chiffres>
                    {p.lignes.length}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Tableau>
      )}
    </>
  );
}

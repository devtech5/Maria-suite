import type { Metadata } from "next";

import { FormulaireBesoins } from "@/components/besoins/formulaire-besoins";
import { ListeBesoins } from "@/components/besoins/liste-besoins";
import { CarteIndicateur, EnTetePage, EtatVide } from "@/components/ui/primitives";
import { accesBesoins } from "@/modules/besoins/acces";
import { departementsPossibles, mesBesoins } from "@/modules/besoins/requetes";

export const metadata: Metadata = { title: "Expression de besoins" };

/** Ce que j'ai demandé, et où en est chaque ligne. */
export default async function PageBesoins() {
  const a = await accesBesoins();
  const org = a.session.organizationId;
  const [liste, departements] = await Promise.all([mesBesoins(org, a.session.userId), departementsPossibles(org)]);
  const lignes = liste.flatMap((b) => b.lignes);
  const compte = (s: string) => lignes.filter((l) => l.statut === s).length;
  return (
    <>
      <EnTetePage titre="Expression de besoins" sousTitre="Un seul formulaire : chaque besoin part au département concerné" actions={<FormulaireBesoins departements={departements} />} />
      {liste.length === 0 ? (
        <EtatVide titre="Aucun besoin exprimé" message="Ordinateur, fournitures, véhicule, document… Indiquez pour chaque besoin le département concerné : il le reçoit aussitôt et vous répond ici." />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <CarteIndicateur libelle="En attente" valeur={String(compte("a_traiter"))} ton={compte("a_traiter") ? "alerte" : "neutre"} />
            <CarteIndicateur libelle="Acceptés" valeur={String(compte("accepte"))} ton="marque" />
            <CarteIndicateur libelle="Fournis" valeur={String(compte("fourni"))} ton="valide" />
            <CarteIndicateur libelle="Refusés" valeur={String(compte("refuse"))} ton={compte("refuse") ? "danger" : "neutre"} />
          </div>
          <ListeBesoins liste={liste} />
        </>
      )}
    </>
  );
}

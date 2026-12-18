import type { Metadata } from "next";

import { FormulaireRepliable } from "@/components/ui/operations";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { Recherche } from "@/components/ui/recherche";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { fmtEntier } from "@/lib/format";
import { correspond, lireFiltresListe } from "@/lib/recherche";
import { creerDossier } from "@/modules/archives/actions";
import { contenusLibres } from "@/modules/archives/calcul";
import { dossiersVisibles, membresEntreprise } from "@/modules/archives/requetes";

import { ChampsDossier } from "./champs-dossier";
import { GrilleDossiers } from "./grille-dossiers";

export const metadata: Metadata = { title: "Dossiers partagés" };


/**
 * Dossiers partagés.
 *
 * Les administrateurs les créent et décident, membre par membre, qui les voit.
 * Chacun ne trouve ici que les dossiers qui lui sont ouverts ; un dossier
 * masqué n'apparaît pas, même vide de sens pour lui.
 */
export default async function PageDossiers({ searchParams }: PageProps<"/archives/dossiers">) {
  const session = await exigerEntreprise();
  // Recherche seule : un dossier n'a pas de date qui compte.
  const filtres = lireFiltresListe(await searchParams);
  const gestionnaire = await peut("archives.dossier.gerer");

  const [dossiers, membres] = await Promise.all([
    dossiersVisibles(session.organizationId, session.userId, gestionnaire),
    gestionnaire ? membresEntreprise(session.organizationId) : Promise.resolve([]),
  ]);
  // Filtre sur les dossiers déjà visibles : la recherche ne montre jamais plus que la liste.
  // Les membres désignés ne se cherchent que par qui les voit affichés, le gestionnaire.
  // Sans recherche, le premier niveau ; une recherche trouve aussi les sous-dossiers.
  const affiches = dossiers.filter((d) =>
    filtres.q
      ? correspond(filtres.q, [d.chemin, d.description, ...(gestionnaire ? d.designes.map((m) => m.nom) : [])])
      : d.parentId === null || !dossiers.some((p) => p.id === d.parentId),
  );

  return (
    <>
      <EnTetePage
        titre="Dossiers partagés"
        sousTitre={
          gestionnaire
            ? "Créez des dossiers et choisissez quels membres les voient"
            : "Les dossiers que l'administration a ouverts pour vous"
        }
        actions={
          gestionnaire ? (
            <FormulaireRepliable libelle="Nouveau dossier" titre="Nouveau dossier partagé" action={creerDossier}>
              <ChampsDossier membres={membres} contenusDisponibles={contenusLibres(dossiers)} />
            </FormulaireRepliable>
          ) : undefined
        }
      />

      {dossiers.length === 0 ? (
        <EtatVide
          titre="Aucun dossier"
          message={
            gestionnaire
              ? "Un dossier partagé réunit des archives et décide qui les voit : notes de service pour tous, contrats pour la comptabilité, dossier d'un chantier pour son équipe."
              : "Aucun dossier ne vous est ouvert pour l'instant. Vos propres archives restent dans « Mes archives »."
          }
        />
      ) : (
        <>
          <Recherche
            chemin="/archives/dossiers"
            valeur={filtres.q}
            placeholder={gestionnaire ? "Nom, description, membre désigné…" : "Nom, description…"}
            resultats={filtres.q ? `${fmtEntier(affiches.length)} sur ${fmtEntier(dossiers.length)}` : undefined}
          />
          {affiches.length === 0 ? (
            <EtatVide titre="Aucun résultat" message="Aucun dossier ouvert pour vous ne répond à cette recherche." />
          ) : (
            <GrilleDossiers dossiers={affiches} gestionnaire={gestionnaire} />
          )}
        </>
      )}
    </>
  );
}

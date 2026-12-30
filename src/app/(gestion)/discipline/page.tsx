import type { Metadata } from "next";
import Link from "next/link";

import { FormulaireRapport } from "@/components/discipline/formulaire-rapport";
import { ListeDossiers } from "@/components/discipline/liste-dossiers";
import { CarteIndicateur, EnTetePage, EtatVide } from "@/components/ui/primitives";
import { Recherche } from "@/components/ui/recherche";
import { correspond, dansPeriode, lireFiltresListe } from "@/lib/recherche";
import { accesDiscipline } from "@/modules/discipline/acces";
import { CATEGORIES, SANCTIONS, STATUTS, peutEtreDecide } from "@/modules/discipline/regles";
import { collaborateursSignalables, dossiersSuivis, mesDossiers } from "@/modules/discipline/requetes";
import { jourLocal } from "@/modules/presences/calcul";

export const metadata: Metadata = { title: "Discipline" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Mes dossiers, puis ceux que je suis : mon équipe, ou toute l'entreprise pour la direction. */
export default async function PageDiscipline({ searchParams }: PageProps<"/discipline">) {
  const p = await searchParams;
  const filtres = lireFiltresListe(p);
  const salarie = typeof p.salarie === "string" && UUID.test(p.salarie) ? p.salarie : undefined;
  const a = await accesDiscipline();
  const org = a.session.organizationId;
  const [miens, tous, signalables] = await Promise.all([mesDossiers(org, a.acteur), dossiersSuivis(org, a.acteur, salarie), collaborateursSignalables(org, a.acteur)]);
  const maintenant = new Date();
  const suivis = tous.filter(
    (d) => correspond(filtres.q, [d.numero, d.nom, d.matricule, CATEGORIES[d.categorie].libelle, STATUTS[d.statut], d.sanction && SANCTIONS[d.sanction].libelle]) && dansPeriode(d.faitsLe, filtres.periode),
  );
  const compte = (test: (d: (typeof tous)[number]) => boolean) => tous.filter(test).length;
  const aDecider = compte((d) => peutEtreDecide(d, maintenant));
  const suit = a.suit || tous.length > 0;
  return (
    <>
      <EnTetePage
        titre="Discipline"
        sousTitre="Avertissements et sanctions selon le règlement intérieur"
        actions={signalables.length > 0 ? <FormulaireRapport collaborateurs={signalables} aujourdhui={jourLocal(maintenant)} salarie={salarie} /> : undefined}
      />

      {(miens.length > 0 || !suit) && (
        <section className="mb-8">
          <h2 className="mb-3 text-base font-semibold">Ce qui me concerne</h2>
          {miens.length > 0 ? (
            <ListeDossiers liste={miens} />
          ) : (
            <EtatVide titre="Aucun dossier à votre nom" message="Si des explications vous sont un jour demandées, vous les donnerez ici. « Fautes et sanctions » explique ce que prévoit le règlement et vos droits." />
          )}
        </section>
      )}

      {suit && (
        <section>
          <h2 className="mb-3 text-base font-semibold">{a.acteur.consulter || a.acteur.prononcer ? "Toute l'entreprise" : "Mon équipe"}</h2>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <CarteIndicateur libelle="Faits à examiner" valeur={String(compte((d) => d.statut === "signale"))} ton={compte((d) => d.statut === "signale") ? "alerte" : "neutre"} />
            <CarteIndicateur libelle="Explications attendues" valeur={String(compte((d) => d.statut === "demande" && !peutEtreDecide(d, maintenant)))} ton="marque" />
            <CarteIndicateur libelle="À décider" valeur={String(aDecider)} ton={aDecider ? "alerte" : "neutre"} />
            <CarteIndicateur libelle="Sanctions en cours" valeur={String(compte((d) => d.statut === "sanctionne"))} />
          </div>
          {tous.length > 0 && (
            <Recherche
              valeur={filtres.q}
              placeholder="Nom, numéro, nature des faits…"
              chemin="/discipline"
              periode={{ ...filtres.periode, libelle: "Faits" }}
              resultats={filtres.actif ? `${suivis.length} sur ${tous.length}` : undefined}
            />
          )}
          {salarie && (
            <p className="mb-3 text-sm">
              Dossiers d&apos;un seul collaborateur.{" "}
              <Link href="/discipline" className="font-semibold text-marque-600 hover:underline">
                Voir tous les dossiers
              </Link>
            </p>
          )}
          {suivis.length > 0 ? (
            <ListeDossiers liste={suivis} avecNom />
          ) : (
            <EtatVide titre={tous.length > 0 ? "Aucun dossier ne correspond" : "Aucun dossier"} message={tous.length > 0 ? "Élargissez la recherche ou la période." : "Le supérieur direct rapporte les faits, la direction demande des explications puis décide. Rien ne part tout seul."} />
          )}
        </section>
      )}
    </>
  );
}

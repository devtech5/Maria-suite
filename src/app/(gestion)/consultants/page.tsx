import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { FormulaireCabinet } from "@/components/consultants/formulaires";
import { CarteIndicateur, EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { fmt, fmtDateIso, fmtEntier } from "@/lib/format";
import { parametre } from "@/lib/parametres";
import { symboleCourt } from "@/lib/reglages";
import { membresEntreprise } from "@/modules/archives/requetes";
import { accesConsultants } from "@/modules/consultants/acces";
import { DOMAINES, PERIODICITES, enRetard, etatContrat } from "@/modules/consultants/regles";
import { cabinetsDe, fournisseursLibres } from "@/modules/consultants/requetes";
import { jourLocal } from "@/modules/presences/calcul";

export const metadata: Metadata = { title: "Consultants" };

export default async function PageConsultants() {
  const { session, acteur } = await accesConsultants();
  if (!acteur.consulter) redirect("/consultants/recommandations");
  const org = session.organizationId;
  const [cabinets, membres, fournisseurs] = await Promise.all([cabinetsDe(org, acteur), acteur.gerer ? membresEntreprise(org) : [], acteur.gerer ? fournisseursLibres(org) : []]);
  const aujourdhui = jourLocal(new Date());
  const preavis = parametre("termeCabinetJours");
  const actifs = cabinets.filter((c) => c.actif);
  const recos = actifs.flatMap((c) => c.recommandations);
  const retard = recos.filter((r) => enRetard(r.echeance, true, aujourdhui)).length;
  const termes = actifs.filter((c) => ["bientot", "expire"].includes(etatContrat(c.contratFin, aujourdhui, preavis))).length;
  const ajouter = acteur.gerer ? <FormulaireCabinet membres={membres} fournisseurs={fournisseurs} /> : undefined;

  return (
    <>
      <EnTetePage titre="Cabinets consultants" sousTitre="Les cabinets qui suivent l'entreprise : leurs missions, leurs rapports et ce qu'ils recommandent." actions={ajouter} />
      {cabinets.length === 0 ? (
        <EtatVide titre="Aucun cabinet" message="Commencez par le cabinet comptable, puis le cabinet QHSE : leur domaine, leur interlocuteur et la fin de leur contrat suffisent." />
      ) : (
        <>
          <section className="mb-6 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
            <CarteIndicateur libelle="Cabinets suivis" valeur={fmtEntier(actifs.length)} />
            <CarteIndicateur libelle="Missions en cours" valeur={fmtEntier(actifs.reduce((n, c) => n + c.missionsEnCours, 0))} />
            <CarteIndicateur
              libelle="Recommandations à appliquer"
              valeur={fmtEntier(recos.length)}
              ton={retard ? "danger" : "neutre"}
              precision={retard ? `${retard} en retard` : "Aucune en retard"}
              href="/consultants/recommandations"
            />
            <CarteIndicateur libelle="Contrats à renouveler" valeur={fmtEntier(termes)} ton={termes ? "alerte" : "neutre"} precision={`Fin dans moins de ${preavis} jours, ou dépassée`} />
          </section>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {cabinets.map((c) => {
              const contrat = etatContrat(c.contratFin, aujourdhui, preavis);
              const tard = c.recommandations.filter((r) => enRetard(r.echeance, true, aujourdhui)).length;
              return (
                <li key={c.id}>
                  <Link href={`/consultants/${c.id}`} className={`flex h-full flex-col rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 hover:border-marque-400 ${c.actif ? "" : "opacity-60"}`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="font-semibold" translate="no">{c.nom}</p>
                      <Pastille ton={c.actif ? "marque" : "neutre"}>{c.actif ? DOMAINES[c.domaine] : "Suivi clos"}</Pastille>
                    </div>
                    {c.objet && <p className="mt-1 text-sm text-[var(--encre-douce)]">{c.objet}</p>}
                    <p className="mt-2 text-xs text-[var(--encre-faible)]">
                      {[c.suiviPar && `Suivi par ${c.suiviPar}`, c.honoraires !== null && c.periodicite ? `${fmt(c.honoraires)} ${symboleCourt()} ${PERIODICITES[c.periodicite]}` : null].filter(Boolean).join(" · ")}
                    </p>
                    <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
                      <Pastille>{`${c.missionsEnCours} mission${c.missionsEnCours > 1 ? "s" : ""} en cours`}</Pastille>
                      {c.recommandations.length > 0 && <Pastille ton={tard ? "danger" : "alerte"}>{tard ? `${tard} recommandation${tard > 1 ? "s" : ""} en retard` : `${c.recommandations.length} à appliquer`}</Pastille>}
                      {c.actif && contrat === "expire" && <Pastille ton="danger">{`Contrat terminé le ${fmtDateIso(c.contratFin!)}`}</Pastille>}
                      {c.actif && contrat === "bientot" && <Pastille ton="alerte">{`Contrat jusqu'au ${fmtDateIso(c.contratFin!)}`}</Pastille>}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

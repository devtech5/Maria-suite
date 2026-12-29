import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EnTeteImpression, PiedImpression } from "@/components/impression/impression-ecran";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { EnTetePage, Pastille } from "@/components/ui/primitives";
import { identiteEntreprise } from "@/lib/identite";
import { accesPlanning } from "@/modules/planning/acces";
import { titreJour } from "@/modules/planning/affichage";
import { minutesEnHeure } from "@/modules/planning/calcul";
import { nomsProjets, planningPour, projetsLances } from "@/modules/planning/departement";
import { gestesDepartement, STATUTS_DEPARTEMENT, type StatutPlanningDepartement } from "@/modules/planning/departement-regles";
import { membresPlanning } from "@/modules/planning/requetes";

import { EditeurPlanning, GestesPlanning, LignesPlanning } from "../composants";

export const metadata: Metadata = { title: "Planning du département" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PagePlanningDepartement({ params }: PageProps<"/planning/departements/[id]">) {
  const { id } = await params;
  const { session, departemental } = await accesPlanning();
  const org = session.organizationId;
  const lu = UUID.test(id) ? await planningPour(org, departemental, id) : null;
  if (!lu) notFound();
  const { planning: p, noms } = lu;
  const statut = p.statut as StatutPlanningDepartement;
  const { modifier, gestes } = gestesDepartement({ ...p, statut }, departemental);
  const [projets, membres, identite, attaches] = await Promise.all([projetsLances(org), modifier ? membresPlanning(org) : Promise.resolve([]), identiteEntreprise(org), nomsProjets(org, p.projetIds)]);
  const nomProjet = (projetId: string) => attaches.get(projetId) ?? "Projet retiré";
  const nom = (userId: string | null) => (userId ? (noms.get(userId) ?? "Compte supprimé") : null);
  const lignes = p.lignes.map((l) => ({
    jour: l.jour,
    debut: l.debutMinutes === null ? "" : minutesEnHeure(l.debutMinutes),
    fin: l.finMinutes === null ? "" : minutesEnHeure(l.finMinutes),
    projetId: l.projetId,
    activite: l.activite,
    userId: l.userId ?? "",
    lieu: l.lieu ?? "",
    surTerrain: l.surTerrain,
  }));

  return (
    <>
      <EnTeteImpression identite={identite} />
      <EnTetePage
        titre={p.titre}
        sousTitre={[p.departement, p.numero, `${titreJour(p.debut)} au ${titreJour(p.fin)}`].filter(Boolean).join(" · ")}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Link href="/planning/departements" className="flex h-cible items-center px-2 text-sm font-medium text-marque-600 hover:underline">
              Tous les plannings
            </Link>
            <BoutonImprimer />
            {!modifier && <GestesPlanning id={p.id} version={p.version} gestes={gestes} valide={statut === "valide"} />}
          </div>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <Pastille ton={STATUTS_DEPARTEMENT[statut].ton}>{STATUTS_DEPARTEMENT[statut].libelle}</Pastille>
        {p.projetIds.map((x) => (
          <span key={x} className="rounded-full bg-or-50 px-3 py-0.5 text-xs font-semibold text-or-700">
            {nomProjet(x)}
          </span>
        ))}
        <span className="text-[var(--encre-faible)]">
          {p.proposeParUserId ? `Proposé par ${nom(p.proposeParUserId)}` : `Préparé par ${nom(p.prepareParUserId)}`}
          {statut === "valide" && `, validé par ${nom(p.decideParUserId)}`}
        </span>
      </div>
      {statut === "a_corriger" && (
        <p className="mb-4 rounded-xl border border-danger-500 bg-danger-50 px-4 py-3 text-sm text-danger-600">
          <strong>À corriger</strong> ({nom(p.decideParUserId)}) : {p.commentaire}
        </p>
      )}
      {modifier ? (
        <EditeurPlanning
          key={p.version}
          id={p.id}
          version={p.version}
          depart={{ titre: p.titre, debut: p.debut, fin: p.fin, projetIds: p.projetIds, lignes }}
          projets={[...projets.map((x) => ({ id: x.id, nom: x.nom })), ...p.projetIds.filter((x) => !projets.some((y) => y.id === x)).map((x) => ({ id: x, nom: nomProjet(x) }))]}
          membres={membres}
          brouillon={statut === "brouillon"}
        />
      ) : (
        <LignesPlanning lignes={lignes.map((l) => ({ ...l, titreJour: titreJour(l.jour), projet: nomProjet(l.projetId), qui: nom(l.userId || null) ?? "À désigner" }))} />
      )}
      <PiedImpression identite={identite} />
    </>
  );
}

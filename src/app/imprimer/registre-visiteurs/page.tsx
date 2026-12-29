import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { ApercuA4, FeuilleA4 } from "@/components/impression/feuille-a4";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { tracer } from "@/lib/audit";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesVisiteurs } from "@/modules/visiteurs/acces";
import { lireRegistreVisites } from "@/modules/visiteurs/registre";
import { LIBELLE_STATUT } from "@/modules/visiteurs/regles";

export const metadata: Metadata = { title: "Registre des visiteurs" };

const QUAND = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Abidjan" });
const jour = (d: string) => d.split("-").reverse().join("/");

/** Le registre des visiteurs sur papier à en-tête, avec les filtres et les droits de l'écran. L'impression se trace. */
export default async function ImpressionRegistreVisiteurs({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!moduleOuvert("visiteurs")) notFound();
  const acces = await accesVisiteurs();
  if (!acces.accueillir) return <AccesRefuse droit="visiteurs.accueillir" />;
  const [r, identite] = await Promise.all([lireRegistreVisites(acces, await searchParams), identiteEntreprise(acces.session.organizationId)]);
  await tracer({
    action: "visiteurs.registre.imprimer",
    entite: "registre_visiteurs",
    apres: { visites: r.lignes.length, du: r.du, au: r.au, q: r.q || undefined, accueil: r.accueil?.nom, statut: r.statut ?? undefined },
  });
  const filtres = [r.accueil && `Accueil : ${r.accueil.nom}`, r.statut && `Statut : ${LIBELLE_STATUT[r.statut]}`, r.q && `Recherche : « ${r.q} »`].filter(Boolean);
  const cellule = "border border-black/30 px-[1.8mm] py-[1.2mm] align-top";

  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/visiteurs/registre?${r.adresse}`}>Registre</BoutonRetour>
        <BoutonImprimer />
      </div>
      <ApercuA4>
        <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
          <TitreDocument identite={identite}>
            <p className="text-[14pt] font-bold uppercase tracking-wide">Registre des visiteurs</p>
            <p className="text-[9pt]">
              Du {jour(r.du)} au {jour(r.au)}
            </p>
            {filtres.length > 0 && <p className="text-[9pt]">{filtres.join(" · ")}</p>}
          </TitreDocument>
          <p className="mt-[5mm] text-[9pt]">
            {r.lignes.length} visite{r.lignes.length > 1 ? "s" : ""}
            {r.tronque && " (les 1 000 plus récentes : choisissez une période plus courte)"}
          </p>
          <table className="mt-[3mm] w-full table-fixed border-collapse text-[8pt] leading-[10.5pt]">
            <thead className="[display:table-header-group]">
              <tr className="bg-black/5 text-left">
                <th className={`${cellule} w-[25mm]`}>N°</th>
                <th className={cellule}>Visiteur</th>
                <th className={cellule}>Motif · pour</th>
                <th className={`${cellule} w-[23mm]`}>Accueil</th>
                <th className={`${cellule} w-[20mm]`}>Arrivée</th>
                <th className={`${cellule} w-[20mm]`}>Sortie</th>
                <th className={`${cellule} w-[18mm]`}>Statut</th>
              </tr>
            </thead>
            <tbody>
              {r.lignes.length === 0 && (
                <tr>
                  <td colSpan={7} className={`${cellule} py-[6mm] text-center text-black/60`}>
                    Aucune visite sur cette période.
                  </td>
                </tr>
              )}
              {r.lignes.map((v) => (
                <tr key={v.id} className="[break-inside:avoid] [overflow-wrap:anywhere]">
                  <td className={`${cellule} whitespace-nowrap`}>{v.numero}</td>
                  <td className={cellule}>
                    <span className="font-semibold">{v.nom}</span>
                    {v.societe && <span className="block text-[7pt] text-black/60">{v.societe}</span>}
                  </td>
                  <td className={cellule}>
                    {v.motif}
                    {(v.visiteNom || v.visiteLibelle) && <span className="block text-[7pt] text-black/60">pour {v.visiteNom ?? v.visiteLibelle}</span>}
                  </td>
                  <td className={cellule}>{v.accueil}</td>
                  <td className={cellule}>{v.arriveeLe ? QUAND.format(v.arriveeLe) : v.attenduLe ? `attendu ${QUAND.format(v.attenduLe)}` : "—"}</td>
                  <td className={cellule}>{v.sortieLe ? QUAND.format(v.sortieLe) : "—"}</td>
                  <td className={cellule}>{LIBELLE_STATUT[v.statut]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </FeuilleA4>
      </ApercuA4>
    </main>
  );
}

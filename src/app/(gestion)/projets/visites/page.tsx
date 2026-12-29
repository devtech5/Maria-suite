import type { Metadata } from "next";
import Link from "next/link";

import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { ListeVisites } from "@/components/visites/liste";
import { VisitesSurAppareil } from "@/components/visites/sur-appareil";
import { fmtDateIso } from "@/lib/format";
import { listerVisites } from "@/modules/projets/visites";
import { accesVisites } from "@/modules/projets/visites-acces";

export const metadata: Metadata = { title: "Rapports de visite" };

const BOUTON = "h-cible inline-flex items-center rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700";

export default async function PageVisites() {
  const { session, acteur } = await accesVisites();
  const visites = await listerVisites(session.organizationId, acteur);
  // Ce qui attend la personne d'abord ; le reste garde l'ordre des dates.
  const aFaire = visites.filter((v) => (v.statut === "transmis" && acteur.relecteur) || (v.statut === "a_corriger" && v.redigeParUserId === acteur.userId));
  const autres = visites.filter((v) => !aFaire.includes(v));
  const attendues = visites.filter((v) => v.attendues.length > 0);

  return (
    <>
      <EnTetePage
        titre="Rapports de visite"
        sousTitre="La visite d'un site ou d'un terrain, saisie sur place avec ses photos"
        actions={
          <Link href="/projets/visites/nouveau" className={BOUTON}>
            Nouveau rapport
          </Link>
        }
      />
      <VisitesSurAppareil />
      {visites.length === 0 && <EtatVide titre="Aucun rapport de visite" message="Commencez-en un sur place, au téléphone : il se garde même sans réseau." />}
      {aFaire.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold">À traiter ({aFaire.length})</h2>
          <ListeVisites visites={aFaire} />
        </section>
      )}
      {autres.length > 0 && (
        <section className="mb-6">
          {aFaire.length > 0 && <h2 className="mb-2 text-sm font-semibold">Tous les autres</h2>}
          <ListeVisites visites={autres} />
        </section>
      )}
      {attendues.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">Pièces attendues</h2>
          <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
            {attendues.map((v) => (
              <li key={v.id} className="px-4 py-3 text-sm">
                <Link href={`/projets/visites/${v.id}#pieces`} className="font-semibold text-marque-600 hover:underline dark:text-[var(--encre)]">
                  {v.site}
                </Link>
                <p className="mt-0.5 text-[var(--encre-douce)]">{v.attendues.map((p) => `${p.nom} (demandée le ${fmtDateIso(p.demandeeLe)})`).join(", ")}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

import Link from "next/link";

import { IconeDossier } from "@/components/archives/icones";
import { Pastille } from "@/components/ui/primitives";
import { resumeDepotCourt, resumeVisibilite, resumeVisibiliteCourt, tailleLisible } from "@/modules/archives/calcul";
import type { DossierVue } from "@/modules/archives/requetes";

import { RenommerDossier } from "./renommer-dossier";

const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Africa/Abidjan" });

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Ce que contient un dossier, en une ligne : sous-dossiers, archives ou bons. */
function contenuCourt(d: DossierVue): string {
  if (d.contenu === "bons_caisse") return d.bons === 0 ? "Aucun bon" : pluriel(d.bons, "bon") + " de caisse";
  if (d.contenu === "preuves_bons_caisse") {
    const preuves = d.archives === 0 ? "Aucune preuve" : pluriel(d.archives, "preuve");
    return d.bons > 0 ? `${preuves} · ${d.bons} en attente` : preuves;
  }
  const parties = [
    ...(d.sousDossiers > 0 ? [pluriel(d.sousDossiers, "sous-dossier")] : []),
    ...(d.archives > 0 ? [pluriel(d.archives, "archive")] : []),
  ];
  return parties.length ? parties.join(" · ") : "Vide";
}

/**
 * Grille de dossiers partagés : premier niveau sur la page des dossiers,
 * sous-dossiers dans un dossier.
 */
export function GrilleDossiers({ dossiers, gestionnaire }: { dossiers: DossierVue[]; gestionnaire: boolean }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {dossiers.map((d) => {
        const masque = !d.visibiliteHeritee && d.visibilite === "selection" && d.designes.length === 0;
        const automatique = d.contenu !== "libre";
        const vide = automatique ? d.bons === 0 && d.archives === 0 : d.archives === 0 && d.sousDossiers === 0;
        const compte = d.contenu === "bons_caisse" ? d.bons : d.archives;
        return (
          <li key={d.id} className="relative">
            <Link
              href={`/archives/dossiers/${d.id}`}
              className="group flex h-full flex-col items-center rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-or hover:shadow-md"
            >
              <span className="relative">
                <IconeDossier
                  id={d.id}
                  rang={d.rang}
                  masque={masque}
                  vide={vide}
                  className="h-20 w-auto drop-shadow-sm transition duration-300 group-hover:scale-105 group-hover:-rotate-2 sm:h-24"
                />
                {compte > 0 && (
                  <span className="chiffres absolute -top-1 -right-2 min-w-6 rounded-full bg-nuit px-1.5 py-0.5 text-[11px] font-bold text-white ring-2 ring-[var(--surface)]">
                    {compte}
                  </span>
                )}
              </span>

              <span className="mt-2 block w-full truncate text-sm font-semibold" title={d.chemin}>
                {d.nom}
              </span>
              {d.description && (
                <span className="mt-0.5 line-clamp-2 block text-xs text-[var(--encre-faible)]">{d.description}</span>
              )}

              <span className="mt-2 flex flex-wrap justify-center gap-1">
                {gestionnaire && d.visibiliteHeritee && <Pastille>Comme le parent</Pastille>}
                {gestionnaire && !d.visibiliteHeritee && (
                  <span className="inline-flex" title={resumeVisibilite({ visibilite: d.visibilite, designes: d.designes.map((m) => m.userId) })}>
                    <Pastille ton={masque ? "danger" : d.visibilite === "tous" ? "valide" : "neutre"}>
                      {resumeVisibiliteCourt({ visibilite: d.visibilite, designes: d.designes.map((m) => m.userId) })}
                    </Pastille>
                  </span>
                )}
                {automatique ? (
                  <Pastille ton="marque">Automatique</Pastille>
                ) : (
                  <Pastille ton={d.depotOuvert || d.deposants.length > 0 ? "marque" : "neutre"}>{resumeDepotCourt({ depotOuvert: d.depotOuvert, deposants: d.deposants.map((m) => m.userId) })}</Pastille>
                )}
              </span>

              {gestionnaire && !d.visibiliteHeritee && d.visibilite === "selection" && d.designes.length > 0 && (
                <span className="mt-1.5 block w-full truncate text-xs text-[var(--encre-douce)]">
                  {d.designes.map((m) => m.nom).join(", ")}
                </span>
              )}

              <span className="chiffres mt-auto block pt-2 text-[11px] text-[var(--encre-faible)]">
                {contenuCourt(d)}
                {d.octets > 0 && ` · ${tailleLisible(d.octets)}`}
                {d.derniereArchiveLe && <span className="block">dernière le {JOUR.format(d.derniereArchiveLe)}</span>}
              </span>
            </Link>
            {gestionnaire && (
              <div className="absolute top-2 right-2">
                <RenommerDossier dossier={d} variante="discret" />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

import type { Metadata } from "next";

import { FormulaireSite, GestesSite } from "@/components/magasin/gestes-sites";
import { EnTetePage, EtatVide, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { accesMagasin } from "@/modules/magasin/acces";
import { ACCES_MAGASIN, conduit } from "@/modules/magasin/regles";
import { magasiniersPossibles, nomComplet } from "@/modules/magasin/requetes";

export const metadata: Metadata = { title: "Sites et magasiniers" };

/** Où se déroule chaque projet, qui tient chaque magasin, et ce que chacun peut y faire. */
export default async function PageSites() {
  const a = await accesMagasin();
  const choix = a.organiser ? await magasiniersPossibles(a.org) : [];
  const sansSite = a.projets.filter((p) => !a.sites.some((s) => s.projetId === p.id && s.actif));
  const projets = [...new Map(a.sites.map((s) => [s.projetId, s])).values()];
  return (
    <>
      <EnTetePage titre="Sites et magasiniers" sousTitre="Un projet peut se dérouler sur plusieurs sites, chacun avec un ou plusieurs magasiniers" actions={a.projets.length > 0 ? <FormulaireSite projets={a.projets} magasiniers={choix} /> : undefined} />
      {a.organiser && choix.length === 0 && (
        <p className="mb-4 rounded-xl bg-alerte-50 px-4 py-3 text-sm text-alerte-600">Aucun compte n&apos;a encore le rôle Magasinier. À l&apos;embauche, créez son accès dans « Utilisateurs » avec le rôle Magasinier, puis affectez-le ici.</p>
      )}
      {projets.length === 0 ? (
        <EtatVide titre="Aucun site" message="Ouvrez un site par lieu où le projet se déroule : son magasin naît avec lui." />
      ) : (
        <div className="space-y-6">
          {projets.map((p) => (
            <section key={p.projetId}>
              <h2 className="mb-2 text-sm font-bold">
                {p.projetNom} <span className="font-normal text-[var(--encre-faible)]">{p.projetCode}</span>
              </h2>
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {a.sites
                  .filter((s) => s.projetId === p.projetId)
                  .map((s) => (
                    <li key={s.id} className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
                      <div className="mb-3 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="font-semibold">{s.nom}</h3>
                          {s.localite && <p className="text-xs text-[var(--encre-faible)]">{s.localite}</p>}
                        </div>
                        <Pastille ton={!s.actif ? "neutre" : s.magasiniers.length ? "valide" : "danger"}>{!s.actif ? "Fermé" : s.magasiniers.length ? "Ouvert" : "Sans magasinier"}</Pastille>
                      </div>
                      {conduit(a.acteur, s) ? (
                        <GestesSite siteId={s.id} nom={nomComplet(s)} actif={s.actif} tenu={s.magasiniers} choix={choix} />
                      ) : (
                        <p className="text-sm">{s.magasiniers.map((m) => m.nom).join(", ")}</p>
                      )}
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      {sansSite.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 text-sm font-bold">Projets ouverts sans magasin</h2>
          <p className="text-sm text-[var(--encre-douce)]">{sansSite.map((p) => `${p.nom} (${p.code})`).join(", ")}</p>
        </section>
      )}
      <section className="mt-8">
        <h2 className="mb-2 text-sm font-bold">Qui peut faire quoi</h2>
        <Tableau>
          <thead>
            <tr>
              <Th>Geste</Th>
              <Th>Magasinier</Th>
              <Th>Chef de projet, conducteur de travaux</Th>
              <Th>Direction, gérance, logistique</Th>
            </tr>
          </thead>
          <tbody>
            {ACCES_MAGASIN.map((l) => (
              <tr key={l.geste}>
                <Td fort>{l.geste}</Td>
                <Td>{l.magasinier}</Td>
                <Td>{l.responsable}</Td>
                <Td>{l.supervision}</Td>
              </tr>
            ))}
          </tbody>
        </Tableau>
      </section>
    </>
  );
}

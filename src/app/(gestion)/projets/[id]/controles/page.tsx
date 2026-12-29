import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { LeverReserve, NouveauControle } from "@/components/technicien/formulaires";
import { EtatVide, Pastille } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { aujourdhuiPour } from "@/modules/crm/requetes";
import { chantierOuvert } from "@/modules/projets/journal";
import { accesChantier } from "@/modules/projets/journal-acces";
import { LIBELLE_NATURE, conclusion, nonConformes, reserveEnRetard } from "@/modules/technicien/regles";
import { controlesDuProjet } from "@/modules/technicien/requetes";

import { EnTeteChantier } from "../entete";

export const metadata: Metadata = { title: "Contrôles du chantier" };

/** Contrôles de qualité, de sécurité et réceptions ; les réserves ouvertes d'abord, ce sont elles qui attendent. */
export default async function PageControles({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await accesChantier(id);
  if (!a || !a.voir) notFound();
  const org = a.session.organizationId;
  const [controles, aujourdhui] = await Promise.all([controlesDuProjet(org, id), aujourdhuiPour(org)]);
  const ecrire = chantierOuvert(a.projet.statut) && a.rediger;
  const ouvertes = controles
    .flatMap((c) => c.reserves.filter((r) => !r.leveeLe).map((r) => ({ ...r, controle: c })))
    .sort((x, y) => (x.echeance ?? "9").localeCompare(y.echeance ?? "9"));

  return (
    <>
      <EnTeteChantier projet={a.projet} titre="Contrôles et réserves" actif="controles" actions={ecrire && <NouveauControle projetId={id} aujourdhui={aujourdhui} />} />
      {controles.length === 0 ? (
        <EtatVide titre="Aucun contrôle" message="Qualité, sécurité ou réception : chaque point non conforme ouvre une réserve, suivie jusqu'à ce qu'elle soit levée." />
      ) : (
        <div className="space-y-6">
          {ouvertes.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-semibold">Réserves à lever ({ouvertes.length})</h2>
              <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)]">
                {ouvertes.map((r) => {
                  const retard = reserveEnRetard(r, aujourdhui);
                  return (
                    <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                      <div className="min-w-0 flex-1 basis-60">
                        <p className="font-semibold">{r.point}</p>
                        <p>{r.description}</p>
                        <p className="text-xs text-[var(--encre-faible)]">
                          {r.controle.numero} · {r.controle.ouvrage}
                          {r.chargeDe && ` · ${r.chargeDe}`}
                        </p>
                      </div>
                      {r.echeance && <Pastille ton={retard ? "danger" : "alerte"}>{retard ? `En retard, ${fmtDateIso(r.echeance)}` : `Avant le ${fmtDateIso(r.echeance)}`}</Pastille>}
                      {a.rediger && (
                        <div className="actions-ligne">
                          <LeverReserve projetId={id} id={r.id} point={r.point} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <section>
            <h2 className="mb-2 text-sm font-semibold">Contrôles effectués</h2>
            <ul className="grid gap-3 lg:grid-cols-2">
              {controles.map((c) => {
                const defauts = nonConformes(c.points).length;
                const levees = c.reserves.filter((r) => r.leveeLe);
                return (
                  <li key={c.id} className="flex flex-col gap-2 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 text-sm shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="chiffres text-xs text-[var(--encre-faible)]">
                          {c.numero} · {fmtDateIso(c.jour)}
                        </p>
                        <h3 className="font-semibold">{c.ouvrage}</h3>
                        <p className="text-[var(--encre-douce)]">
                          {LIBELLE_NATURE[c.nature]}
                          {c.controleur && `, par ${c.controleur}`}
                        </p>
                      </div>
                      <Pastille ton={defauts === 0 ? "valide" : levees.length === defauts ? "marque" : "danger"}>{defauts > 0 && levees.length === defauts ? "Réserves levées" : conclusion(c.nature, c.points)}</Pastille>
                    </div>
                    {levees.map((r) => (
                      <p key={r.id} className="text-xs text-[var(--encre-douce)]">
                        {r.point} : levée le {fmtDateIso(r.leveeLe as string)}
                        {r.leveePar && ` par ${r.leveePar}`}. {r.leveeNote}
                      </p>
                    ))}
                    <Link href={`/imprimer/controle-chantier/${id}?controle=${c.id}`} className="mt-auto font-semibold text-marque-600 hover:underline">
                      Imprimer le procès-verbal
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}

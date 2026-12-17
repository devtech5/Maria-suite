import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ChoixJourRapport } from "@/components/taches/rapport-journalier";
import { PastilleRapport } from "@/components/taches/vue-rapport";
import { CarteIndicateur, EnTetePage, EtatVide } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { fmtEntier } from "@/lib/format";
import { attendus, maintenantPour, rapportsPeriode, subordonnesDe } from "@/modules/taches/rapports";
import { ajouterJours, estJour, estJourOuvre, formatDuree, jourLisible, lignesDeStatut, manquants, pourcent, recapParService, totalMinutes } from "@/modules/taches/rapports-regles";

export const metadata: Metadata = { title: "Suivi des rapports" };

const LIEN = "inline-flex h-cible items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]";

/**
 * Suivi des rapports journaliers, jour par jour : qui a rendu son rapport,
 * qui manque, ce qui est terminé et ce qui bloque, service par service. Qui
 * suit les rapports voit toute l'entreprise ; un supérieur, son équipe
 * directe. Les récaps de la semaine et du semestre s'impriment d'ici.
 */
export default async function PageSuiviRapports({ searchParams }: PageProps<"/taches/rapports">) {
  const session = await exigerEntreprise();
  const org = session.organizationId;
  const [droits, subordonnes, maintenant] = await Promise.all([droitsActifs(), subordonnesDe(org, session.userId), maintenantPour(org)]);
  const suivre = droits.has("taches.rapport.suivre");
  if (!suivre && subordonnes.size === 0) return <AccesRefuse droit="taches.rapport.suivre" />;

  const aujourdhui = maintenant.jour;
  const demande = (await searchParams).jour;
  const jour = typeof demande === "string" && estJour(demande) && demande <= aujourdhui ? demande : aujourdhui;
  const perimetre = suivre ? undefined : subordonnes;

  const [tous, rapportsJour, recents] = await Promise.all([attendus(org), rapportsPeriode(org, jour, jour, perimetre), rapportsPeriode(org, ajouterJours(aujourdhui, -14), aujourdhui, perimetre)]);
  const qui = perimetre ? tous.filter((a) => perimetre.has(a.userId)) : tous;
  const { services, total } = recapParService(rapportsJour, qui, estJourOuvre(jour) ? 1 : 0);
  const absents = manquants(qui, rapportsJour, jour);
  const bloquees = lignesDeStatut(rapportsJour, "bloquee");
  const aValider = recents.filter((r) => r.statut === "soumis" && r.userId !== session.userId);
  const rendus = rapportsJour.filter((r) => r.statut !== "brouillon");

  return (
    <>
      <EnTetePage
        titre="Suivi des rapports"
        sousTitre={`${jourLisible(jour)} · ${suivre ? "toute l'entreprise" : "votre équipe"}`}
        actions={
          <>
            <ChoixJourRapport jour={jour} max={aujourdhui} chemin="/taches/rapports" />
            {suivre && (
              <>
                <Link href={`/imprimer/rapport-taches?periode=jour&jour=${jour}`} className={LIEN}>
                  Récap du jour
                </Link>
                <Link href={`/imprimer/rapport-taches?periode=semaine&jour=${jour}`} className={LIEN}>
                  Rapport de la semaine
                </Link>
                <Link href={`/imprimer/rapport-taches?periode=semestre&jour=${jour}`} className={LIEN}>
                  Rapport du semestre
                </Link>
              </>
            )}
          </>
        }
      />

      <section className="mb-5 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <CarteIndicateur libelle="Rapports rendus" valeur={`${fmtEntier(total.rendus)} / ${fmtEntier(total.attendus)}`} ton={total.rendus >= total.attendus ? "valide" : "alerte"} precision={`${pourcent(total.rendus, total.attendus)} %`} />
        <CarteIndicateur libelle="À valider" valeur={fmtEntier(aValider.length)} ton={aValider.length ? "alerte" : "valide"} precision="Sur les 15 derniers jours" />
        <CarteIndicateur libelle="Tâches terminées" valeur={fmtEntier(total.terminees)} ton="valide" />
        <CarteIndicateur libelle="Blocages" valeur={fmtEntier(total.bloquees)} ton={total.bloquees ? "danger" : "valide"} />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
            <table className="w-full min-w-[560px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-[11px] font-bold uppercase tracking-wider text-[var(--encre-faible)]">
                  {["Service", "Rendus", "Validés", "Terminées", "Blocages", "Temps"].map((t, i) => (
                    <th key={t} className={`border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3.5 py-2.5 ${i ? "text-right" : ""}`}>
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {services.map((s) => (
                  <tr key={s.service}>
                    <td className="border-b border-[var(--filet)] px-3.5 py-2.5 font-semibold">{s.service}</td>
                    <td className={`chiffres border-b border-[var(--filet)] px-3.5 py-2.5 text-right font-semibold ${s.rendus >= s.attendus ? "text-valide-600" : "text-alerte-600"}`}>
                      {s.rendus} / {s.attendus}
                    </td>
                    <td className="chiffres border-b border-[var(--filet)] px-3.5 py-2.5 text-right">{s.valides}</td>
                    <td className="chiffres border-b border-[var(--filet)] px-3.5 py-2.5 text-right">{s.terminees}</td>
                    <td className={`chiffres border-b border-[var(--filet)] px-3.5 py-2.5 text-right ${s.bloquees ? "font-semibold text-danger-600" : ""}`}>{s.bloquees}</td>
                    <td className="chiffres border-b border-[var(--filet)] px-3.5 py-2.5 text-right">{formatDuree(s.minutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {rendus.length === 0 ? (
            <EtatVide titre="Aucun rapport rendu ce jour" message="Les rapports soumis par les collaborateurs apparaîtront ici, avec leur temps et leurs tâches terminées." />
          ) : (
            <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)]">
              {rendus.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <Link href={`/taches/rapports/${r.id}`} className="font-medium hover:underline">
                    {r.nom}
                    <span className="ml-2 font-normal text-[var(--encre-faible)]">{r.service ?? ""}</span>
                  </Link>
                  <span className="flex items-center gap-3">
                    <span className="chiffres text-[var(--encre-douce)]">
                      {r.lignes.filter((l) => l.statut === "terminee").length} terminée(s) · {formatDuree(totalMinutes(r.lignes))}
                    </span>
                    <PastilleRapport statut={r.statut} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-4">
          <section className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4">
            <h2 className="text-sm font-semibold">À valider</h2>
            {aValider.length === 0 ? (
              <p className="mt-1 text-sm text-[var(--encre-douce)]">Rien en attente.</p>
            ) : (
              <ul className="mt-1 divide-y divide-[var(--filet)] text-sm">
                {aValider.map((r) => (
                  <li key={r.id} className="py-2">
                    <Link href={`/taches/rapports/${r.id}`} className="font-medium hover:underline">
                      {r.nom}
                    </Link>
                    <span className="block text-xs text-[var(--encre-faible)]">{jourLisible(r.jour)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4">
            <h2 className="text-sm font-semibold">Sans rapport ({absents.length})</h2>
            <p className="mt-1 text-sm text-[var(--encre-douce)]">{absents.length ? absents.map((a) => a.nom).join(", ") : "Tout le monde a rendu son rapport."}</p>
          </section>
          <section className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4">
            <h2 className="text-sm font-semibold">Bloquées</h2>
            {bloquees.length === 0 ? (
              <p className="mt-1 text-sm text-[var(--encre-douce)]">Aucun blocage signalé.</p>
            ) : (
              <ul className="mt-1 divide-y divide-[var(--filet)] text-sm">
                {bloquees.map((b, i) => (
                  <li key={i} className="py-2">
                    <span className="font-medium">{b.libelle}</span>
                    <span className="block text-xs text-[var(--encre-faible)]">
                      {b.nom} · {b.service}
                      {b.commentaire ? ` · ${b.commentaire}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

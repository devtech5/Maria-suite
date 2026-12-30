import Link from "next/link";
import type { ReactNode } from "react";

import { Barre, Vide } from "@/components/tableaux/socle";
import { Courbes } from "@/components/ui/graphiques";
import { fmtCompact, fmtDateIso, fmtEntier } from "@/lib/format";
import { libelleMois } from "@/lib/series-mensuelles";
import type { BilanGeneral, LignePole } from "@/modules/bilan/bilan";
import { bulletin, definition, LIBELLE_TENDANCE, plusFortes, pourCent, type Comparaison, type Sens, type Tendance as CleTendance } from "@/modules/bilan/regles";
import { ecartBilan, evolution, valeurBilan } from "@/modules/bilan/texte";
import { SEUIL_ALERTE } from "@/modules/budgets/regles";
import { LISTE_POLES, POLES } from "@/modules/personnes/services";
import { symboleDevise } from "@/lib/reglages";

/** Pièces du bilan général, partagées par l'écran Bilan et le tableau de bord des associés. */

const FOND: Record<"bon" | "mauvais" | "neutre" | "attente", string> = {
  bon: "bg-valide-50 text-valide-600",
  mauvais: "bg-danger-50 text-danger-600",
  neutre: "bg-[var(--surface-creuse)] text-[var(--encre-douce)]",
  attente: "text-[var(--encre-faible)]",
};
const TON_SENS: Record<Sens, keyof typeof FOND> = { mieux: "bon", moins_bien: "mauvais", stable: "neutre", neutre: "neutre" };
const TON_TENDANCE: Record<CleTendance, keyof typeof FOND> = { progres: "bon", recul: "mauvais", contraste: "neutre", stable: "neutre", inconnue: "attente" };
const DIT_SENS: Record<Sens, string> = { mieux: "amélioration", moins_bien: "recul", stable: "", neutre: "" };

function Badge({ ton, children }: { ton: keyof typeof FOND; children: ReactNode }) {
  return <span className={`chiffres inline-block whitespace-nowrap rounded-full text-xs font-semibold ${ton === "attente" ? "font-normal" : "px-2.5 py-0.5"} ${FOND[ton]}`}>{children}</span>;
}

/** L'évolution d'un chiffre : flèche, valeur, et le sens dit aux lecteurs d'écran. */
export function Evolution({ c }: { c: Comparaison }) {
  return (
    <Badge ton={c.sens === null ? "attente" : TON_SENS[c.sens]}>
      {evolution(c)}
      {c.sens && DIT_SENS[c.sens] && <span className="sr-only"> ({DIT_SENS[c.sens]})</span>}
    </Badge>
  );
}

export function BadgeTendance({ tendance }: { tendance: CleTendance }) {
  return <Badge ton={TON_TENDANCE[tendance]}>{LIBELLE_TENDANCE[tendance]}</Badge>;
}

const COULEUR_TENDANCE: Record<CleTendance, string> = { progres: "text-valide-600", recul: "text-danger-600", contraste: "", stable: "", inconnue: "text-[var(--encre-douce)]" };

export function Tendance({ bilan, empile = false }: { bilan: BilanGeneral; empile?: boolean }) {
  const { mieux, stable, moins, tendance } = bilan.tendance;
  const segments = [
    { n: mieux, couleur: "bg-valide-500", texte: "en amélioration" },
    { n: stable, couleur: "bg-ardoise-300", texte: stable > 1 ? "stables" : "stable" },
    { n: moins, couleur: "bg-danger-500", texte: "en recul" },
  ];
  return (
    <div className={empile ? "space-y-4" : "flex flex-wrap items-center gap-x-8 gap-y-3"}>
      <p className={`text-2xl font-bold ${COULEUR_TENDANCE[tendance]}`}>{LIBELLE_TENDANCE[tendance]}</p>
      {tendance === "inconnue" ? (
        <p className="min-w-0 flex-1 text-sm text-[var(--encre-douce)]">Trop peu de chiffres se comparent au point précédent pour dégager une tendance.</p>
      ) : (
        <>
          <div aria-hidden className="flex h-3 min-w-40 flex-1 gap-0.5 overflow-hidden rounded-full">
            {segments.map((s) => s.n > 0 && <span key={s.texte} className={s.couleur} style={{ flex: s.n }} />)}
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {segments.map((s) => (
              <li key={s.texte}>
                <strong className="chiffres">{s.n}</strong> {s.texte}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function Evolutions({ chiffres, sens }: { chiffres: readonly Comparaison[]; sens: "mieux" | "moins_bien" }) {
  const liste = plusFortes(chiffres, sens);
  if (liste.length === 0) {
    const compare = chiffres.some((c) => c.sens !== null);
    return <Vide>{!compare ? "Pas encore de point de comparaison." : sens === "mieux" ? "Aucun chiffre en amélioration." : "Aucun chiffre en recul."}</Vide>;
  }
  return (
    <ul className="space-y-3">
      {liste.map((c) => (
        <li key={c.cle} className="flex items-center justify-between gap-3">
          <span className="min-w-0">
            <span className="block text-sm font-semibold">{definition(c.cle).libelle}</span>
            <span className="block text-xs text-[var(--encre-faible)]">
              de {valeurBilan(c.cle, c.avant)} à {valeurBilan(c.cle, c.valeur)}
            </span>
          </span>
          <Evolution c={c} />
        </li>
      ))}
    </ul>
  );
}

export function CourbeChiffreAffaires({ bilan: b }: { bilan: BilanGeneral }) {
  if (b.mois.length < 2) return <Vide>{b.chiffreAffaires[0] > 0 ? `${fmtCompact(b.chiffreAffaires[0])} ${symboleDevise()} facturés. ` : ""}La courbe commence au deuxième mois de la période.</Vide>;
  const n = b.mois.length;
  const avant = b.chiffreAffairesAvant && b.chiffreAffairesAvant.length === n ? b.chiffreAffairesAvant : null;
  // Deux périodes voisines n'ont pas les mêmes mois : l'axe compte alors les mois.
  const memesMois = b.precedent.decoupage === b.periode.decoupage;
  return (
    <Courbes
      titre="Chiffre d'affaires hors taxes par mois"
      etiquettes={b.mois.map((m, i) => (memesMois || !avant ? libelleMois(m) : `Mois ${i + 1}`))}
      series={[{ nom: b.periode.libelle, valeurs: b.chiffreAffaires }, ...(avant ? [{ nom: b.precedent.libelle, valeurs: avant }] : [])]}
    />
  );
}

export function TableSecteur({ titre, bilan, chiffres, panne }: { titre: string; bilan: BilanGeneral; chiffres: readonly Comparaison[]; panne: boolean }) {
  const cellule = "chiffres whitespace-nowrap py-2.5 pl-4 text-right";
  const saisi = chiffres.some((c) => c.saisi);
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{titre}</h2>
        <BadgeTendance tendance={bulletin(chiffres).tendance} />
      </div>
      {panne ? (
        <Vide>Ce secteur n&apos;a pas pu être lu. Rechargez la page.</Vide>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-xs text-[var(--encre-faible)]">
                <th className="pb-1.5 text-left font-medium">Indicateur</th>
                <th className="pb-1.5 pl-4 text-right font-medium">{bilan.periode.court}</th>
                <th className="hidden pb-1.5 pl-4 text-right font-medium sm:table-cell">{bilan.precedent.court}</th>
                <th className="hidden pb-1.5 pl-4 text-right font-medium sm:table-cell">Écart</th>
                <th className="pb-1.5 pl-4 text-right font-medium">Évolution</th>
              </tr>
            </thead>
            <tbody>
              {chiffres.map((c) => {
                const d = definition(c.cle);
                return (
                  <tr key={c.cle} className="border-t border-[var(--filet)]">
                    <th scope="row" className="py-2.5 text-left font-normal">
                      {d.libelle}
                      {d.detail && <span className="block text-xs text-[var(--encre-faible)]">{d.detail}</span>}
                    </th>
                    <td className={`${cellule} font-semibold`}>{valeurBilan(c.cle, c.valeur)}</td>
                    <td className={`${cellule} hidden text-[var(--encre-faible)] sm:table-cell`}>
                      {valeurBilan(c.cle, c.avant)}
                      {c.saisi && <abbr title="Chiffre saisi par la direction" className="no-underline"> *</abbr>}
                    </td>
                    <td className={`${cellule} hidden sm:table-cell`}>{ecartBilan(c)}</td>
                    <td className="py-2.5 pl-4 text-right">
                      <Evolution c={c} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {saisi && <p className="mt-2 text-xs text-[var(--encre-faible)]">* Chiffre {bilan.precedent.exercice} saisi par la direction, sur l&apos;année entière.</p>}
        </div>
      )}
    </>
  );
}

/** L'évolution des tâches d'un service, sans jugement sur un départ de zéro. */
function EvolutionTaches({ l }: { l: LignePole }) {
  if (l.tachesAvant === null || (l.tachesAvant === 0 && l.taches === 0)) return <Badge ton="attente">—</Badge>;
  const ecart = l.taches - l.tachesAvant;
  if (ecart === 0) return <Badge ton="neutre">Stable</Badge>;
  const p = pourCent(Math.abs(ecart), l.tachesAvant);
  return (
    <Badge ton={ecart > 0 ? "bon" : "mauvais"}>
      {ecart > 0 ? "▲" : "▼"} {p === null ? fmtEntier(Math.abs(ecart)) : `${p} %`}
    </Badge>
  );
}

export function TablePoles({ poles, exercice }: { poles: readonly LignePole[]; exercice: number }) {
  if (poles.length === 0) return <Vide>Aucun service n&apos;a encore de collaborateur, de tâche ou de dépense.</Vide>;
  const c = "chiffres whitespace-nowrap py-2.5 pl-4 text-right";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[620px] border-collapse text-sm">
        <thead>
          <tr className="text-xs text-[var(--encre-faible)]">
            <th className="pb-1.5 text-left font-medium">Service</th>
            <th className="pb-1.5 pl-4 text-right font-medium">Effectif</th>
            <th className="pb-1.5 pl-4 text-right font-medium">Tâches terminées</th>
            <th className="pb-1.5 pl-4 text-right font-medium">Évolution</th>
            <th className="pb-1.5 pl-4 text-right font-medium">Dépensé</th>
            <th className="pb-1.5 pl-4 text-right font-medium">Avant</th>
            <th className="pb-1.5 pl-4 text-right font-medium">Budget {exercice}</th>
          </tr>
        </thead>
        {LISTE_POLES.map((pole) => {
          const siens = poles.filter((l) => l.pole === pole);
          return (
            siens.length > 0 && (
              <tbody key={pole}>
                <tr>
                  <th colSpan={7} scope="rowgroup" className="border-t border-[var(--filet)] pb-1 pt-3 text-left text-xs font-bold text-or-700">
                    {POLES[pole].libelle}
                  </th>
                </tr>
                {siens.map((l) => (
                  <tr key={l.id} className="border-t border-[var(--filet)]">
                    <th scope="row" className="py-2.5 text-left font-normal">{l.service}</th>
                    <td className={c}>{fmtEntier(l.effectif)}</td>
                    <td className={`${c} font-semibold`}>{fmtEntier(l.taches)}</td>
                    <td className="py-2.5 pl-4 text-right"><EvolutionTaches l={l} /></td>
                    <td className={`${c} font-semibold`}>{fmtCompact(l.depense)}</td>
                    <td className={`${c} text-[var(--encre-faible)]`}>{l.depenseAvant === null ? "—" : fmtCompact(l.depenseAvant)}</td>
                    <td className="py-2.5 pl-4 text-right">
                      {l.consomme === null ? <Badge ton="attente">Sans budget</Badge> : <Badge ton={l.consomme > 100 ? "mauvais" : l.consomme >= SEUIL_ALERTE ? "neutre" : "bon"}>{l.consomme} % dépensé</Badge>}
                    </td>
                  </tr>
                ))}
              </tbody>
            )
          );
        })}
      </table>
    </div>
  );
}

export function ProjetsEnCours({ projets, max = 8, lien = false }: { projets: BilanGeneral["enCours"]; max?: number; lien?: boolean }) {
  if (projets.length === 0) return <Vide>Aucun projet en cours.</Vide>;
  return (
    <>
      <ul className="space-y-4">
        {projets.slice(0, max).map((p) => (
          <li key={p.id}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-semibold">{lien ? <Link href={`/projets/${p.id}`} className="hover:underline">{p.nom}</Link> : p.nom}</span>
              <span className="chiffres shrink-0 font-semibold">{p.avancement === null ? <span className="text-xs font-normal text-[var(--encre-faible)]">Avancement non renseigné</span> : `${p.avancement} %`}</span>
            </div>
            {p.avancement !== null && <Barre taux={p.avancement} libelle={`Avancement de ${p.nom}`} ton={p.enRetard ? "danger" : "neutre"} />}
            <p className={`mt-1 text-xs ${p.enRetard ? "text-danger-600" : "text-[var(--encre-faible)]"}`}>
              {[p.client, p.fin && `${p.enRetard ? "fin prévue dépassée :" : "fin prévue"} ${fmtDateIso(p.fin)}`].filter(Boolean).join(" · ") || "Sans date de fin"}
            </p>
          </li>
        ))}
      </ul>
      {projets.length > max && <p className="mt-3 text-xs text-[var(--encre-faible)]">et {projets.length - max} autre{projets.length - max > 1 ? "s" : ""}</p>}
    </>
  );
}

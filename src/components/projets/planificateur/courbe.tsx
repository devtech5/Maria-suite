"use client";

import { COULEURS_SERIES } from "@/components/ui/graphiques";
import { fmtDateIso, fmtTauxBp } from "@/lib/format";
import type { PointCourbe } from "@/modules/projets/planificateur-regles";
import { ecartJours } from "@/modules/taches/vues";

const L = 900;
const H = 300;
const M = { haut: 12, droite: 16, bas: 28, gauche: 48 };

/** Courbe en S : l'avancement prévu et le réel, cumulés semaine par semaine. */
export function CourbeAvancement({ points, reference }: { points: PointCourbe[]; reference: boolean }) {
  const premier = points[0].jour;
  const etendue = Math.max(1, ecartJours(premier, points.at(-1)!.jour));
  const x = (jour: string) => M.gauche + (ecartJours(premier, jour) * (L - M.gauche - M.droite)) / etendue;
  const y = (bp: number) => M.haut + ((10_000 - bp) * (H - M.haut - M.bas)) / 10_000;
  const reels = points.filter((p) => p.reel !== null);
  const pas = Math.ceil(points.length / 9);
  const trace = (liste: PointCourbe[], valeur: (p: PointCourbe) => number) => liste.map((p) => `${x(p.jour)},${y(valeur(p))}`).join(" ");
  return (
    <figure className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
      <figcaption className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--encre-douce)]">
        <strong className="text-sm text-[var(--encre)]">Avancement cumulé</strong>
        {[reference ? "Prévu (référence)" : "Prévu", "Réel relevé"].map((nom, i) => (
          <span key={nom} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-full" style={{ background: COULEURS_SERIES[i] }} />
            {nom}
          </span>
        ))}
      </figcaption>
      <svg viewBox={`0 0 ${L} ${H}`} className="h-auto w-full" role="img" aria-label="Courbe d'avancement prévu et réel">
        {[0, 2_500, 5_000, 7_500, 10_000].map((v) => (
          <g key={v}>
            <line x1={M.gauche} x2={L - M.droite} y1={y(v)} y2={y(v)} stroke="var(--filet)" strokeDasharray={v === 0 ? undefined : "3 4"} />
            <text x={M.gauche - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize="12" fill="var(--encre-faible)">
              {v / 100} %
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          i % pas === 0 ? (
            <text key={p.jour} x={x(p.jour)} y={H - 8} textAnchor="middle" fontSize="12" fill="var(--encre-faible)">
              {p.jour.slice(8)}/{p.jour.slice(5, 7)}
            </text>
          ) : null,
        )}
        <polyline points={trace(points, (p) => p.prevu)} fill="none" stroke={COULEURS_SERIES[0]} strokeWidth="2.5" strokeLinejoin="round" />
        {reels.length > 0 && <polyline points={trace(reels, (p) => p.reel!)} fill="none" stroke={COULEURS_SERIES[1]} strokeWidth="2.5" strokeLinejoin="round" />}
        {points.map((p) => (
          <g key={p.jour}>
            <circle cx={x(p.jour)} cy={y(p.prevu)} r="3.5" fill={COULEURS_SERIES[0]}>
              <title>{`Au ${fmtDateIso(p.jour)} : prévu ${fmtTauxBp(p.prevu)}`}</title>
            </circle>
            {p.reel !== null && (
              <circle cx={x(p.jour)} cy={y(p.reel)} r="3.5" fill={COULEURS_SERIES[1]}>
                <title>{`Au ${fmtDateIso(p.jour)} : réel ${fmtTauxBp(p.reel)}`}</title>
              </circle>
            )}
          </g>
        ))}
      </svg>
      <table className="sr-only">
        <caption>Avancement cumulé, prévu et réel</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.jour}>
              <th scope="row">{fmtDateIso(p.jour)}</th>
              <td>{fmtTauxBp(p.prevu)}</td>
              <td>{p.reel === null ? "—" : fmtTauxBp(p.reel)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

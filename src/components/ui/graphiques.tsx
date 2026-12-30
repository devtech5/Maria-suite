"use client";

import { useState } from "react";
import { fmt, fmtNombre } from "@/lib/format";
import { symboleDevise } from "@/lib/reglages";
import { enUnites, uniteDevise } from "@/lib/saisie-montant";

/**
 * Graphiques du tableau de bord et des validations, dessinés en SVG.
 *
 * Aucune bibliothèque : trois formes suffisent (courbe, barres, anneau), et
 * une dépendance de plus se paierait au chargement de chaque écran.
 *
 * Règles suivies : un seul axe, couleurs de série dans un ordre fixe
 * (jamais recyclées), traits fins, grille discrète, chiffres dans l'encre du
 * texte et jamais dans la couleur de la série, une légende dès deux séries,
 * une infobulle au survol et un tableau pour les lecteurs d'écran.
 */

/** Ordre fixe des séries, validé pour les daltonismes sur fond clair. */
export const COULEURS_SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2"] as const;

const NOMBRE = { format: (v: number) => fmtNombre(v) };

/**
 * Un graphique sans `unite` montre des montants, gardés dans la plus petite
 * unité de la devise ; avec une unité (« personnes »), des comptes de choses.
 */
function lecture(unite: string | undefined) {
  const argent = unite === undefined;
  return {
    nom: unite ?? symboleDevise(),
    court: (v: number) => compact(argent ? enUnites(v) : v),
    entier: (v: number) => (argent ? fmt(v) : NOMBRE.format(v)),
    /** Ce que vaut une unité lue sur l'axe. */
    echelle: argent ? uniteDevise() : 1,
  };
}

/** 1 250 000 devient « 1,3 M » : l'axe garde des libellés courts. */
export function compact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1_000_000_000) return `${NOMBRE.format(Math.round(v / 100_000_000) / 10)} Md`;
  if (a >= 1_000_000) return `${NOMBRE.format(Math.round(v / 100_000) / 10)} M`;
  if (a >= 1_000) return `${NOMBRE.format(Math.round(v / 100) / 10)} k`;
  return NOMBRE.format(v);
}

/** Un pas d'axe « rond » (1, 2, 5 × 10ⁿ) qui découpe le maximum en quatre graduations au plus. */
function graduations(max: number): number[] {
  if (max <= 0) return [0];
  const brut = max / 4;
  const puissance = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 5, 10].map((k) => k * puissance).find((p) => p >= brut) ?? brut;
  const liste: number[] = [];
  for (let v = 0; v <= max + pas / 2; v += pas) liste.push(v);
  if (liste[liste.length - 1] < max) liste.push(liste[liste.length - 1] + pas);
  return liste;
}

export interface Serie {
  nom: string;
  valeurs: number[];
}

function Legende({ series }: { series: { nom: string }[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--encre-douce)]">
      {series.map((s, i) => (
        <li key={s.nom} className="flex items-center gap-1.5">
          <span aria-hidden className="inline-block size-2.5 rounded-full" style={{ background: COULEURS_SERIES[i] }} />
          {s.nom}
        </li>
      ))}
    </ul>
  );
}

/** Tableau caché à l'œil, lu par les lecteurs d'écran : la donnée ne dépend jamais de la couleur seule. */
function TableauAccessible({ titre, etiquettes, series, unite }: { titre: string; etiquettes: string[]; series: Serie[]; unite?: string }) {
  const { nom, entier } = lecture(unite);
  return TableauLu({ titre, etiquettes, series, nom, entier });
}

function TableauLu({ titre, etiquettes, series, nom, entier }: { titre: string; etiquettes: string[]; series: Serie[]; nom: string; entier: (v: number) => string }) {
  return (
    // `sr-only` sur le bloc et non sur le tableau : un tableau ignore la largeur de 1 px et débordait la page.
    <div className="sr-only">
      <table>
        <caption>{titre}</caption>
        <thead>
          <tr>
            <th scope="col">Période</th>
            {series.map((s) => (
              <th key={s.nom} scope="col">
                {s.nom} ({nom})
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {etiquettes.map((e, i) => (
            <tr key={e}>
              <th scope="row">{e}</th>
              {series.map((s) => (
                <td key={s.nom}>{entier(s.valeurs[i] ?? 0)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const L = 640;
const H = 240;
const MARGE = { haut: 12, droite: 12, bas: 28, gauche: 52 };

/**
 * Courbes sur un même axe, la première série remplie en aire légère.
 * Au survol, un repère vertical et une infobulle donnent toutes les valeurs du mois.
 */
export function Courbes({ titre, etiquettes, series, unite }: { titre: string; etiquettes: string[]; series: Serie[]; unite?: string }) {
  const [survol, setSurvol] = useState<number | null>(null);
  const max = Math.max(0, ...series.flatMap((s) => s.valeurs));
  const { court, entier, echelle } = lecture(unite);
  const ticks = graduations(max / echelle).map((t) => t * echelle);
  const haut = ticks[ticks.length - 1] || 1;
  const largeur = L - MARGE.gauche - MARGE.droite;
  const hauteur = H - MARGE.haut - MARGE.bas;
  const n = etiquettes.length;
  const x = (i: number) => MARGE.gauche + (n <= 1 ? largeur / 2 : (i * largeur) / (n - 1));
  const y = (v: number) => MARGE.haut + hauteur - (v / haut) * hauteur;

  return (
    <figure className="relative">
      <svg viewBox={`0 0 ${L} ${H}`} className="h-auto w-full" role="img" aria-label={titre} onMouseLeave={() => setSurvol(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={MARGE.gauche} x2={L - MARGE.droite} y1={y(t)} y2={y(t)} stroke="var(--filet)" strokeDasharray={t === 0 ? undefined : "3 4"} />
            <text x={MARGE.gauche - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="11" fill="var(--encre-faible)">
              {court(t)}
            </text>
          </g>
        ))}
        {max === 0 && (
          <text x={MARGE.gauche + largeur / 2} y={MARGE.haut + hauteur / 2} textAnchor="middle" fontSize="13" fill="var(--encre-faible)">
            Aucun mouvement sur la période
          </text>
        )}
        {etiquettes.map((e, i) => (
          <text key={e} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--encre-faible)">
            {e}
          </text>
        ))}
        {series[0] && n > 1 && (
          <path
            d={`M${x(0)},${y(0)} ${series[0].valeurs.map((v, i) => `L${x(i)},${y(v)}`).join(" ")} L${x(n - 1)},${y(0)} Z`}
            fill={COULEURS_SERIES[0]}
            opacity="0.08"
          />
        )}
        {series.map((s, k) => (
          <polyline
            key={s.nom}
            points={s.valeurs.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
            fill="none"
            stroke={COULEURS_SERIES[k]}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {survol !== null && (
          <>
            <line x1={x(survol)} x2={x(survol)} y1={MARGE.haut} y2={MARGE.haut + hauteur} stroke="var(--encre-faible)" strokeWidth="1" />
            {series.map((s, k) => (
              <circle key={s.nom} cx={x(survol)} cy={y(s.valeurs[survol] ?? 0)} r="4.5" fill={COULEURS_SERIES[k]} stroke="var(--surface)" strokeWidth="2" />
            ))}
          </>
        )}
        {/* Zones de survol : une colonne entière par mois, bien plus large que le point. */}
        {etiquettes.map((e, i) => (
          <rect
            key={e}
            x={x(i) - largeur / Math.max(1, n - 1) / 2}
            y={MARGE.haut}
            width={largeur / Math.max(1, n - 1)}
            height={hauteur}
            fill="transparent"
            onMouseEnter={() => setSurvol(i)}
          />
        ))}
      </svg>
      {survol !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 py-2 text-xs shadow-md"
          style={{ left: `${(x(survol) / L) * 100}%`, transform: survol > n / 2 ? "translateX(calc(-100% - 12px))" : "translateX(12px)" }}
        >
          <p className="mb-1 font-semibold">{etiquettes[survol]}</p>
          {series.map((s, k) => (
            <p key={s.nom} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-[var(--encre-douce)]">
                <span aria-hidden className="inline-block size-2 rounded-full" style={{ background: COULEURS_SERIES[k] }} />
                {s.nom}
              </span>
              <span className="chiffres font-semibold">{entier(s.valeurs[survol] ?? 0)}</span>
            </p>
          ))}
        </div>
      )}
      <Legende series={series} />
      <TableauAccessible titre={titre} etiquettes={etiquettes} series={series} unite={unite} />
    </figure>
  );
}

/**
 * Barres verticales d'une seule série, sans axe : des barres grises aux
 * bouts arrondis, la barre survolée (la dernière sinon) en bleu nuit avec sa
 * valeur dans une bulle au-dessus. L'échelle se lit à la bulle, pas à une
 * grille : le graphique tient dans une petite carte.
 */
export function Barres({
  titre,
  etiquettes,
  valeurs,
  unite,
  couleur = "var(--color-nuit)",
  hauteur: hauteurTotale = 150,
}: {
  titre: string;
  etiquettes: string[];
  valeurs: number[];
  unite?: string;
  couleur?: string;
  hauteur?: number;
}) {
  const [survol, setSurvol] = useState<number | null>(null);
  const { court } = lecture(unite);
  const max = Math.max(0, ...valeurs);
  const largeur = 360;
  const bas = 20;
  const haut = 30;
  const hauteur = hauteurTotale - bas - haut;
  const n = Math.max(1, valeurs.length);
  const pas = largeur / n;
  const barre = Math.min(30, pas * 0.6);
  const affichee = survol ?? valeurs.length - 1;
  const h = (v: number) => (max === 0 ? 4 : Math.max(4, (v / max) * hauteur));

  return (
    <figure>
      <svg viewBox={`0 0 ${largeur} ${hauteurTotale}`} className="h-auto w-full" role="img" aria-label={titre} onMouseLeave={() => setSurvol(null)}>
        {valeurs.map((v, i) => {
          const cx = pas * i + pas / 2;
          const hb = h(v);
          const y = haut + hauteur - hb;
          const actif = i === affichee;
          const texte = court(v);
          const bulle = Math.max(34, texte.length * 7 + 14);
          return (
            <g key={etiquettes[i]} onMouseEnter={() => setSurvol(i)}>
              <rect x={cx - pas / 2} y={0} width={pas} height={hauteurTotale} fill="transparent" />
              <rect x={cx - barre / 2} y={y} width={barre} height={hb} rx={Math.min(8, barre / 2)} fill={actif ? couleur : "var(--color-ardoise-200)"} />
              {actif && max > 0 && (
                <g>
                  <rect x={Math.min(largeur - bulle, Math.max(0, cx - bulle / 2))} y={Math.max(0, y - 26)} width={bulle} height={20} rx={6} fill={couleur} />
                  <text x={Math.min(largeur - bulle / 2, Math.max(bulle / 2, cx))} y={Math.max(0, y - 26) + 14} textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">
                    {texte}
                  </text>
                </g>
              )}
              <text x={cx} y={hauteurTotale - 5} textAnchor="middle" fontSize="10" fill={actif ? "var(--encre)" : "var(--encre-faible)"}>
                {etiquettes[i]}
              </text>
            </g>
          );
        })}
      </svg>
      <TableauAccessible titre={titre} etiquettes={etiquettes} series={[{ nom: titre, valeurs }]} unite={unite} />
    </figure>
  );
}

/**
 * Anneau de répartition : les parts d'un total, total au centre, légende
 * chiffrée à côté. Au-delà de six parts, le reste se regroupe en « Autres ».
 */
export function Anneau({
  titre,
  parts,
  unite,
  couleurs,
}: {
  titre: string;
  parts: { libelle: string; valeur: number }[];
  unite?: string;
  /** Couleurs imposées, dans l'ordre des parts (statuts) ; sinon l'ordre des séries. */
  couleurs?: readonly string[];
}) {
  const [survol, setSurvol] = useState<number | null>(null);
  const { nom, court, entier } = lecture(unite);
  const triees = parts.filter((p) => p.valeur > 0);
  const visibles = triees.length > 6 ? [...triees.slice(0, 5), { libelle: "Autres", valeur: triees.slice(5).reduce((s, p) => s + p.valeur, 0) }] : triees;
  const total = visibles.reduce((s, p) => s + p.valeur, 0);
  const r = 52;
  const tour = 2 * Math.PI * r;
  // Un espace de 2 px sépare deux parts, sauf s'il n'y en a qu'une.
  const espace = visibles.length > 1 ? 2 : 0;
  let cumul = 0;
  const couleur = (i: number) => couleurs?.[i] ?? COULEURS_SERIES[i % COULEURS_SERIES.length];
  const centre = survol === null ? { valeur: total, libelle: "Total" } : { valeur: visibles[survol].valeur, libelle: visibles[survol].libelle };

  return (
    <figure className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 140 140" className="size-36 shrink-0" role="img" aria-label={titre} onMouseLeave={() => setSurvol(null)}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--surface-creuse)" strokeWidth="16" />
        {total > 0 &&
          visibles.map((p, i) => {
            const longueur = (p.valeur / total) * tour;
            const debut = cumul;
            cumul += longueur;
            return (
              <circle
                key={p.libelle}
                cx="70"
                cy="70"
                r={r}
                fill="none"
                stroke={couleur(i)}
                strokeWidth={survol === i ? 20 : 16}
                strokeDasharray={`${Math.max(0, longueur - espace)} ${tour}`}
                strokeDashoffset={-debut}
                transform="rotate(-90 70 70)"
                onMouseEnter={() => setSurvol(i)}
              />
            );
          })}
        <text x="70" y="66" textAnchor="middle" fontSize="17" fontWeight="700" fill="var(--encre)">
          {court(centre.valeur)}
        </text>
        <text x="70" y="84" textAnchor="middle" fontSize="10" fill="var(--encre-faible)">
          {centre.libelle.length > 16 ? `${centre.libelle.slice(0, 15)}…` : centre.libelle}
        </text>
      </svg>
      <ul className="min-w-40 flex-1 space-y-1.5 text-sm">
        {visibles.length === 0 && <li className="text-[var(--encre-faible)]">Rien sur la période.</li>}
        {visibles.map((p, i) => (
          <li key={p.libelle} className="flex items-center justify-between gap-3" onMouseEnter={() => setSurvol(i)} onMouseLeave={() => setSurvol(null)}>
            <span className="flex min-w-0 items-center gap-2 text-[var(--encre-douce)]">
              <span aria-hidden className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: couleur(i) }} />
              <span className="truncate">{p.libelle}</span>
            </span>
            <span className="chiffres shrink-0 font-semibold">
              {entier(p.valeur)}
              <span className="ml-1 text-xs font-normal text-[var(--encre-faible)]">{total > 0 ? `${Math.round((p.valeur * 100) / total)} %` : ""}</span>
            </span>
          </li>
        ))}
      </ul>
      <span className="sr-only">
        {titre}, en {nom} : {visibles.map((p) => `${p.libelle} ${entier(p.valeur)}`).join(", ")}.
      </span>
    </figure>
  );
}

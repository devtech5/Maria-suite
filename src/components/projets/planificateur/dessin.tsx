import { ajouterJours, ecartJours } from "@/modules/taches/vues";

import type { LienPlanning, LigneAffichee } from "./modele";

/**
 * Le dessin du Gantt, en SVG : barres, avancement, phases, jalons, référence
 * et flèches de dépendance. Sans état : l'écran et l'impression s'en servent
 * tous deux, chacun à son échelle.
 */

export interface Echelle {
  debut: string;
  /** Pixels par jour de calendrier. */
  px: number;
  hauteur: number;
}

export const COULEUR = {
  tache: "#5b8fc7",
  fait: "#24558c",
  critique: "#dd7468",
  critiqueFait: "#a83226",
  phase: "var(--encre-douce)",
  jalon: "var(--color-or)",
  reference: "var(--encre-faible)",
} as const;

const gauche = (e: Echelle, jour: string) => ecartJours(e.debut, jour) * e.px;
const droite = (e: Echelle, jour: string) => (ecartJours(e.debut, jour) + 1) * e.px;

export function BarresGantt({
  lignes,
  echelle: e,
  critique,
  reference,
  onOuvrir,
}: {
  lignes: readonly LigneAffichee[];
  echelle: Echelle;
  critique: boolean;
  reference: boolean;
  onOuvrir?: (id: string) => void;
}) {
  return lignes.map((l, i) => {
    const haut = i * e.hauteur;
    const milieu = haut + e.hauteur / 2;
    const x = gauche(e, l.debut);
    const w = Math.max(2, droite(e, l.fin) - x);
    const rouge = critique && l.critique;
    const epaisseur = Math.round(e.hauteur * 0.44);
    const y = milieu - epaisseur / 2 - (reference && l.refFin ? 2 : 0);
    const demi = e.hauteur * 0.24;
    const centre = droite(e, l.fin);
    return (
      <g key={l.id} onClick={onOuvrir ? () => onOuvrir(l.id) : undefined} className={onOuvrir ? "cursor-pointer" : undefined}>
        <title>{`${l.numero} ${l.titre} — ${l.avancement} %`}</title>
        {reference && l.refDebut && l.refFin && !l.jalon && (
          <rect x={gauche(e, l.refDebut)} y={y + epaisseur + 2} width={Math.max(2, droite(e, l.refFin) - gauche(e, l.refDebut))} height={3} rx={1.5} fill={COULEUR.reference} opacity={0.55} />
        )}
        {l.jalon ? (
          <path d={`M${centre},${milieu - demi} l${demi},${demi} l${-demi},${demi} l${-demi},${-demi} z`} fill={rouge ? COULEUR.critique : COULEUR.jalon} stroke={l.avancement === 100 ? "var(--encre)" : "none"} strokeWidth={1.5} />
        ) : l.phase ? (
          // Une phase : un trait plein aux deux pointes, comme dans MS Project.
          <path d={`M${x},${milieu - 5} h${w} v10 l-5,-5 h${-Math.max(0, w - 10)} l-5,5 z`} fill={COULEUR.phase} />
        ) : (
          <>
            <rect x={x} y={y} width={w} height={epaisseur} rx={3} fill={rouge ? COULEUR.critique : COULEUR.tache} />
            {l.avancement > 0 && <rect x={x} y={y} width={(w * l.avancement) / 100} height={epaisseur} rx={3} fill={rouge ? COULEUR.critiqueFait : COULEUR.fait} />}
          </>
        )}
      </g>
    );
  });
}

export function FlechesGantt({ lignes, liens, echelle: e, critique }: { lignes: readonly LigneAffichee[]; liens: readonly LienPlanning[]; echelle: Echelle; critique: boolean }) {
  const place = new Map(lignes.map((l, i) => [l.id, { l, i }]));
  return liens.map((k) => {
    const p = place.get(k.predecesseurId);
    const s = place.get(k.successeurId);
    if (!p || !s) return null;
    const depuisFin = k.type === "fd" || k.type === "ff";
    const versFin = k.type === "ff" || k.type === "df";
    const x1 = depuisFin || p.l.jalon ? droite(e, p.l.fin) : gauche(e, p.l.debut);
    const x2 = versFin || s.l.jalon ? droite(e, s.l.fin) : gauche(e, s.l.debut);
    const y1 = (p.i + 0.5) * e.hauteur;
    const y2 = (s.i + 0.5) * e.hauteur;
    const sens = y2 > y1 ? 1 : -1;
    const sortie = x1 + (depuisFin ? 6 : -6);
    const entree = x2 + (versFin ? 8 : -8);
    const couloir = y2 - sens * (e.hauteur / 2);
    const direct = versFin ? sortie >= entree : sortie <= entree;
    const chemin = direct ? `M${x1},${y1} H${sortie} V${y2} H${x2}` : `M${x1},${y1} H${sortie} V${couloir} H${entree} V${y2} H${x2}`;
    const rouge = critique && p.l.critique && s.l.critique;
    const couleur = rouge ? COULEUR.critique : "var(--encre-faible)";
    const pointe = versFin ? 5 : -5;
    return (
      <g key={`${k.predecesseurId}>${k.successeurId}`} pointerEvents="none">
        <path d={chemin} fill="none" stroke={couleur} strokeWidth={1.2} />
        <path d={`M${x2},${y2} l${pointe},-3.5 v7 z`} fill={couleur} />
      </g>
    );
  });
}

const MOIS = new Intl.DateTimeFormat("fr-FR", { month: "short", year: "2-digit", timeZone: "UTC" });
const MOIS_LONG = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

/** Bandeau des mois couverts : début (en jours), nombre de jours, libellé. */
export function moisCouverts(debut: string, jours: number): { cle: string; depuis: number; jours: number; libelle: string; court: string }[] {
  const liste: { cle: string; depuis: number; jours: number; libelle: string; court: string }[] = [];
  let depuis = 0;
  while (depuis < jours) {
    const jour = ajouterJours(debut, depuis);
    const cle = jour.slice(0, 7);
    const reste = new Date(Date.UTC(Number(cle.slice(0, 4)), Number(cle.slice(5)), 0)).getUTCDate() - Number(jour.slice(8)) + 1;
    const n = Math.min(reste, jours - depuis);
    const date = new Date(`${cle}-01T00:00:00Z`);
    liste.push({ cle, depuis, jours: n, libelle: MOIS_LONG.format(date), court: MOIS.format(date) });
    depuis += n;
  }
  return liste;
}

const LIGNES_PAR_BLOC = 26;

/** Le Gantt à imprimer : la liste et la frise ramenées à la largeur de la feuille, en blocs qui ne se coupent pas. */
export function GanttImprime({ lignes, liens, debut, jours, aujourdhui }: { lignes: readonly LigneAffichee[]; liens: readonly LienPlanning[]; debut: string; jours: number; aujourdhui: string }) {
  const LISTE = 330;
  const FRISE = 670;
  const hauteur = 18;
  const e: Echelle = { debut, px: FRISE / jours, hauteur };
  const mois = moisCouverts(debut, jours);
  // Un libellé sur n quand le projet dure des années.
  const pas = Math.ceil(mois.length / 14);
  const blocs = Array.from({ length: Math.ceil(lignes.length / LIGNES_PAR_BLOC) }, (_, i) => lignes.slice(i * LIGNES_PAR_BLOC, (i + 1) * LIGNES_PAR_BLOC));
  const court = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;
  const xJour = ecartJours(debut, aujourdhui) * e.px;
  return (
    <div className="hidden print:block">
      {blocs.map((bloc, n) => {
        const h = bloc.length * hauteur;
        return (
          <svg key={n} viewBox={`0 0 1000 ${h + 20}`} className="mb-2 block w-full break-inside-avoid [print-color-adjust:exact]" fontSize="8.5" fill="var(--encre)">
            <text x={4} y={13} fontWeight="700">
              Tâche
            </text>
            {["Durée", "Début", "Fin", "%"].map((t, i) => (
              <text key={t} x={[212, 258, 304, 328][i]} y={13} textAnchor="end" fontWeight="700">
                {t}
              </text>
            ))}
            {bloc.map((l, i) => {
              const y = 20 + i * hauteur;
              const place = Math.max(8, 38 - l.niveau * 3 - l.numero.length);
              return (
                <g key={l.id} fontWeight={l.phase ? 700 : 400}>
                  <line x1={0} x2={1000} y1={y} y2={y} stroke="var(--filet)" strokeWidth={0.6} />
                  <text x={4 + l.niveau * 7} y={y + 12}>
                    {l.numero} {l.titre.length > place ? `${l.titre.slice(0, place - 1)}…` : l.titre}
                  </text>
                  <text x={212} y={y + 12} textAnchor="end">
                    {l.jalon ? "jalon" : `${l.duree} j`}
                  </text>
                  <text x={258} y={y + 12} textAnchor="end">
                    {court(l.debut)}
                  </text>
                  <text x={304} y={y + 12} textAnchor="end">
                    {court(l.fin)}
                  </text>
                  <text x={328} y={y + 12} textAnchor="end">
                    {l.avancement}
                  </text>
                </g>
              );
            })}
            <svg x={LISTE} y={0} width={FRISE} height={h + 20}>
              {mois.map((m, i) => (
                <g key={m.cle}>
                  <line x1={m.depuis * e.px} x2={m.depuis * e.px} y1={0} y2={h + 20} stroke="var(--filet)" strokeWidth={0.6} />
                  {i % pas === 0 && (
                    <text x={m.depuis * e.px + 3} y={13}>
                      {m.court}
                    </text>
                  )}
                </g>
              ))}
              <g transform="translate(0 20)">
                {xJour >= 0 && xJour <= FRISE && <line x1={xJour} x2={xJour} y1={0} y2={h} stroke="#257de0" strokeWidth={1} strokeDasharray="3 2" />}
                <FlechesGantt lignes={bloc} liens={liens} echelle={e} critique />
                <BarresGantt lignes={bloc} echelle={e} critique reference />
              </g>
            </svg>
          </svg>
        );
      })}
    </div>
  );
}

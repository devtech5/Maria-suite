"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { fmtDateIso } from "@/lib/format";
import { ecrireLien } from "@/modules/projets/planificateur-regles";
import { ajouterJours, ecartJours } from "@/modules/taches/vues";

import { BarresGantt, COULEUR, FlechesGantt, moisCouverts, type Echelle } from "./dessin";
import { FicheLigne } from "./formulaires";
import { visibles, type Affectation, type LienPlanning, type LigneAffichee, type MembreChoix } from "./modele";

type Zoom = "jours" | "semaines" | "mois";
const PX: Record<Zoom, number> = { jours: 26, semaines: 9, mois: 3 };
const LIBELLE_ZOOM: Record<Zoom, string> = { jours: "Jours", semaines: "Semaines", mois: "Mois" };
const HAUTEUR = 38;
const INITIALES = ["D", "L", "M", "M", "J", "V", "S"];
const COLONNES = "grid-cols-[1fr] xl:grid-cols-[minmax(0,1fr)_3.25rem_4.5rem_4.5rem_2.75rem_5rem]";

const court = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(2, 4)}`;

/** Le Gantt interactif : la liste à gauche, la frise à droite, la fiche d'une ligne au clic. */
export function Gantt({
  projetId,
  lignes,
  liens,
  affectations,
  equipe,
  joursOuvres,
  feries,
  debut,
  jours,
  aujourdhui,
  planifier,
  avancer,
}: {
  projetId: string;
  lignes: LigneAffichee[];
  liens: LienPlanning[];
  affectations: Affectation[];
  equipe: MembreChoix[];
  joursOuvres: number[];
  feries: string[];
  debut: string;
  jours: number;
  aujourdhui: string;
  planifier: boolean;
  avancer: boolean;
}) {
  const [zoom, setZoom] = useState<Zoom>(jours > 400 ? "mois" : jours > 75 ? "semaines" : "jours");
  const [critique, setCritique] = useState(true);
  const [repliees, setRepliees] = useState<ReadonlySet<string>>(new Set());
  const [ouverte, setOuverte] = useState<string | null>(null);
  const zone = useRef<HTMLDivElement>(null);

  const px = PX[zoom];
  const largeur = jours * px;
  const e: Echelle = { debut, px, hauteur: HAUTEUR };
  const rang = ecartJours(debut, aujourdhui);
  const affichees = useMemo(() => visibles(lignes, repliees), [lignes, repliees]);
  const numeros = useMemo(() => new Map(lignes.map((l) => [l.id, l.numero])), [lignes]);
  const chomes = useMemo(() => {
    const f = new Set(feries);
    return Array.from({ length: jours }, (_, i) => ({ i, jour: ajouterJours(debut, i) })).filter(({ jour }) => f.has(jour) || !joursOuvres.includes(new Date(`${jour}T00:00:00Z`).getUTCDay() || 7));
  }, [debut, jours, feries, joursOuvres]);
  const fiche = lignes.find((l) => l.id === ouverte);
  const phases = lignes.filter((l) => l.phase);

  useEffect(() => {
    // Aujourd'hui au tiers de la frise : un peu de passé, surtout l'avenir.
    if (zone.current) zone.current.scrollLeft = Math.max(0, rang * px - zone.current.clientWidth / 3);
  }, [px, rang]);

  const basculer = (id: string) => {
    const s = new Set(repliees);
    if (!s.delete(id)) s.add(id);
    setRepliees(s);
  };

  return (
    <div className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm print:hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--filet)] px-3 py-2">
        <div className="flex rounded-lg bg-[var(--surface-creuse)] p-0.5 text-sm">
          {(Object.keys(PX) as Zoom[]).map((z) => (
            <button key={z} type="button" aria-pressed={zoom === z} onClick={() => setZoom(z)} className={`rounded-md px-3 py-1 font-medium ${zoom === z ? "bg-[var(--surface)] shadow-sm" : "text-[var(--encre-douce)]"}`}>
              {LIBELLE_ZOOM[z]}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => zone.current?.scrollTo({ left: Math.max(0, rang * px - zone.current.clientWidth / 3), behavior: "smooth" })} className="h-8 rounded-lg border border-[var(--filet)] px-3 text-sm font-medium hover:bg-[var(--surface-creuse)]">
          Aujourd&apos;hui
        </button>
        {phases.length > 0 && (
          <button type="button" onClick={() => setRepliees(repliees.size ? new Set() : new Set(phases.map((p) => p.id)))} className="h-8 rounded-lg border border-[var(--filet)] px-3 text-sm font-medium hover:bg-[var(--surface-creuse)]">
            {repliees.size ? "Tout déplier" : "Tout replier"}
          </button>
        )}
        <label className="flex h-8 items-center gap-2 text-sm">
          <input type="checkbox" checked={critique} onChange={(x) => setCritique(x.target.checked)} className="size-4 accent-marque-600" />
          Chemin critique
        </label>
        <ul className="ml-auto flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--encre-douce)]">
          {[
            ["Prévu", COULEUR.tache],
            ["Fait", COULEUR.fait],
            ...(critique ? [["Critique", COULEUR.critique]] : []),
            ["Jalon", COULEUR.jalon],
            ...(lignes.some((l) => l.refFin) ? [["Référence", COULEUR.reference]] : []),
          ].map(([nom, couleur]) => (
            <li key={nom} className="inline-flex items-center gap-1">
              <span aria-hidden className="size-2.5 rounded-sm" style={{ background: couleur }} />
              {nom}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex">
        <div className="w-40 shrink-0 border-r border-[var(--filet)] sm:w-64 xl:w-[36rem]">
          <div className={`grid h-[52px] items-end gap-2 border-b border-[var(--filet)] px-3 pb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--encre-faible)] ${COLONNES}`}>
            <span>Tâche</span>
            {["Durée", "Début", "Fin", "%", "Après"].map((t) => (
              <span key={t} className="hidden text-right xl:block">
                {t}
              </span>
            ))}
          </div>
          {affichees.map((l) => {
            const avant = liens.filter((k) => k.successeurId === l.id).map((k) => ecrireLien(numeros.get(k.predecesseurId) ?? "?", k.type, k.decalage));
            return (
              <div key={l.id} className={`grid items-center gap-2 border-b border-[var(--filet)] px-3 text-sm ${COLONNES} ${l.phase ? "bg-[var(--surface-creuse)]/60 font-semibold" : ""}`} style={{ height: HAUTEUR }}>
                <span className="flex min-w-0 items-center gap-1" style={{ paddingLeft: Math.min(l.niveau, 5) * 12 }}>
                  {l.phase ? (
                    <button type="button" onClick={() => basculer(l.id)} aria-expanded={!repliees.has(l.id)} aria-label={`${repliees.has(l.id) ? "Déplier" : "Replier"} ${l.titre}`} className="grid size-6 shrink-0 place-items-center rounded text-[10px] hover:bg-[var(--surface-creuse)]">
                      {repliees.has(l.id) ? "▶" : "▼"}
                    </button>
                  ) : (
                    <span aria-hidden className="w-1 shrink-0" />
                  )}
                  <button type="button" onClick={() => setOuverte(l.id)} title={l.titre} className="min-w-0 truncate text-left hover:text-marque-600">
                    <span className="chiffres mr-1.5 text-xs text-[var(--encre-faible)]">{l.numero}</span>
                    {l.titre}
                  </button>
                  {l.enRetard && !l.phase && <span title="En retard" className="ml-auto size-2 shrink-0 rounded-full bg-danger-500" />}
                </span>
                <span className="chiffres hidden text-right text-xs xl:block">{l.jalon ? "jalon" : `${l.duree} j`}</span>
                <span className="chiffres hidden text-right text-xs xl:block">{court(l.debut)}</span>
                <span className={`chiffres hidden text-right text-xs xl:block ${l.enRetard ? "text-danger-600" : ""}`}>{court(l.fin)}</span>
                <span className="chiffres hidden text-right text-xs xl:block">{l.avancement}</span>
                <span className="chiffres hidden truncate text-right text-xs text-[var(--encre-faible)] xl:block" title={avant.join(" ; ")}>
                  {avant.join(" ; ")}
                </span>
              </div>
            );
          })}
        </div>

        <div ref={zone} className="min-w-0 flex-1 overflow-x-auto" tabIndex={0} aria-label="Diagramme de Gantt">
          <div style={{ width: largeur }}>
            <div className="flex h-6 border-b border-[var(--filet)]">
              {moisCouverts(debut, jours).map((m) => (
                <div key={m.cle} className="shrink-0 overflow-hidden border-r border-[var(--filet)] text-xs font-semibold leading-6" style={{ width: m.jours * px }}>
                  <span className="sticky left-0 inline-block whitespace-nowrap px-2 first-letter:uppercase">{zoom === "mois" ? m.court : m.libelle}</span>
                </div>
              ))}
            </div>
            <div className="relative h-7 border-b border-[var(--filet)] text-center text-[10px] text-[var(--encre-faible)]">
              {Array.from({ length: jours }, (_, i) => {
                const jour = ajouterJours(debut, i);
                const js = new Date(`${jour}T00:00:00Z`).getUTCDay();
                if (zoom === "mois" || (zoom === "semaines" && js !== 1)) return null;
                return (
                  <span key={i} className={`chiffres absolute top-0 leading-[13px] ${jour === aujourdhui ? "font-bold text-[#257de0]" : ""}`} style={{ left: i * px, width: zoom === "jours" ? px : px * 7 }}>
                    {zoom === "jours" && <span className="block">{INITIALES[js]}</span>}
                    <span className={zoom === "jours" ? "block" : "block pt-1.5"}>{Number(jour.slice(8))}</span>
                  </span>
                );
              })}
            </div>
            <svg width={largeur} height={affichees.length * HAUTEUR} className="block" role="img" aria-label={`Planning du ${fmtDateIso(debut)}, ${lignes.length} lignes`}>
              {zoom !== "mois" && chomes.map(({ i }) => <rect key={i} x={i * px} y={0} width={px} height="100%" fill="var(--surface-creuse)" opacity={0.75} />)}
              {affichees.map((l, i) => (
                <line key={l.id} x1={0} x2={largeur} y1={(i + 1) * HAUTEUR - 0.5} y2={(i + 1) * HAUTEUR - 0.5} stroke="var(--filet)" />
              ))}
              {rang >= 0 && rang < jours && <line x1={(rang + 0.5) * px} x2={(rang + 0.5) * px} y1={0} y2="100%" stroke="#257de0" strokeWidth={1.5} strokeDasharray="4 3" />}
              <FlechesGantt lignes={affichees} liens={liens} echelle={e} critique={critique} />
              <BarresGantt lignes={affichees} echelle={e} critique={critique} reference onOuvrir={setOuverte} />
            </svg>
          </div>
        </div>
      </div>

      {fiche && <FicheLigne key={fiche.id} projetId={projetId} ligne={fiche} contexte={{ lignes, liens, affectations, equipe }} planifier={planifier} avancer={avancer} onFermer={() => setOuverte(null)} />}
    </div>
  );
}

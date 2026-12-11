"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { definitionDroit, type Droit } from "@/lib/droits/catalogue";
import { entreeCourante, groupesVisibles, raccourcisCompte, type CleIcone } from "@/lib/navigation";
import { categoriesVisibles } from "@/modules/validations/regles";

import { IconeModule } from "./icone-module";
import { MenuCompte } from "./menu-compte";
import { RechercheGlobale } from "./recherche-globale";

interface Entree {
  href: string;
  racine: string;
  libelle: string;
  icone: CleIcone;
}

interface Section {
  cle: string;
  titre: string;
  icone: CleIcone;
  entrees: Entree[];
}

/**
 * L'accueil, le tableau de bord et les validations ouvrent le Pilotage : ils
 * ne sont le module de personne. Les validations n'apparaissent qu'à qui a au
 * moins une décision à prendre.
 */
function entreesPilotage(droits: Droit[], modulesOuverts: string[]): Entree[] {
  const ouverts = new Set([...modulesOuverts, "organisation"]);
  const decide = categoriesVisibles(droits, (d) => ouverts.has(definitionDroit(d).moduleKey)).length > 0;
  return [
    { href: "/accueil", racine: "/accueil", libelle: "Accueil", icone: "maison" },
    { href: "/", racine: "/", libelle: "Tableau de bord", icone: "tableau-de-bord" },
    ...(decide ? [{ href: "/validations", racine: "/validations", libelle: "Validations", icone: "validations" } satisfies Entree] : []),
  ];
}

/**
 * Sections visibles par la session. Le Pilotage existe toujours ; un autre
 * domaine sans module ouvert disparaît : un intertitre seul n'informe de rien.
 */
function sectionsVisibles(droits: Droit[], modulesOuverts: string[], masquees: readonly string[]): Section[] {
  const groupes = groupesVisibles(droits, modulesOuverts, masquees);
  const pilotage = groupes.find((g) => g.cle === "pilotage");
  return [
    { cle: "pilotage", titre: "Pilotage", icone: "tableau-de-bord", entrees: [...entreesPilotage(droits, modulesOuverts), ...(pilotage?.modules ?? [])] },
    ...groupes.filter((g) => g.cle !== "pilotage").map((g) => ({ cle: g.cle, titre: g.titre, icone: g.icone, entrees: g.modules })),
  ];
}

/** La marque en tête de barre ; réduite à l'emblème quand la barre l'est. */
function Marque({ reduite = false }: { reduite?: boolean }) {
  return (
    <Link
      href="/accueil"
      aria-label="MARIA GROUP — accueil"
      // Carte blanche, comme sur le modèle : le logo garde ses couleurs sur le bleu nuit.
      className={`flex items-center gap-2.5 rounded-2xl bg-white shadow-[0_2px_10px_rgb(0_0_0/0.18)] outline-none focus-visible:ring-2 focus-visible:ring-or ${reduite ? "size-11 justify-center" : "px-3 py-2.5"}`}
    >
      <Image src="/marque/icone-couleur-detouree.png" alt="" width={230} height={237} unoptimized className={`${reduite ? "size-8" : "size-9"} shrink-0`} />
      {!reduite && (
        <span className="min-w-0 leading-tight">
          <span className="block whitespace-nowrap text-[13px] font-bold tracking-[0.12em] text-nuit">MARIA GROUP</span>
          <span className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-or-700">Maria Suite</span>
        </span>
      )}
    </Link>
  );
}

function Chevron({ ouvert }: { ouvert: boolean }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={`size-4 shrink-0 transition-transform duration-150 ${ouvert ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m7.5 5 5 5-5 5" />
    </svg>
  );
}

/**
 * Les sections et leurs entrées : le même contenu dans la barre fixe et dans
 * le tiroir du téléphone.
 *
 * Chaque domaine se replie : le Pilotage et le domaine de la page courante
 * sont déroulés d'office, les autres d'un clic sur leur titre. Ce qu'on a
 * ouvert ou fermé à la main le reste d'une page à l'autre.
 */
function ListeSections({ sections, ouvrir = null, onChoisir }: { sections: Section[]; ouvrir?: string | null; onChoisir?: () => void }) {
  const chemin = usePathname();
  const courante = entreeCourante(chemin, sections.flatMap((s) => s.entrees));
  const domaine = sections.find((s) => s.entrees.some((e) => e.href === courante))?.cle ?? null;
  const [bascules, setBascules] = useState<Record<string, boolean>>(() => (ouvrir ? { [ouvrir]: true } : {}));
  const estOuverte = (cle: string) => bascules[cle] ?? (cle === "pilotage" || cle === domaine);

  return (
    <nav aria-label="Modules" className="flex flex-col gap-1">
      {sections.map((s) => {
        const ouverte = estOuverte(s.cle);
        return (
          <div key={s.cle}>
            <button
              type="button"
              onClick={() => setBascules((b) => ({ ...b, [s.cle]: !ouverte }))}
              aria-expanded={ouverte}
              className={`flex w-full items-center gap-2 rounded-lg px-3 pb-1.5 pt-3 text-left text-[11px] font-bold uppercase tracking-[0.1em] transition-colors hover:text-white ${
                s.cle === domaine && !ouverte ? "text-white" : "text-or"
              }`}
            >
              <span className="min-w-0 flex-1 truncate">{s.titre}</span>
              {!ouverte && (
                <span className="chiffres rounded-full bg-white/10 px-1.5 text-[10px] font-semibold normal-case tracking-normal text-white/80">{s.entrees.length}</span>
              )}
              <Chevron ouvert={ouverte} />
            </button>
            {ouverte && (
              <ul className="mb-1 flex flex-col gap-0.5">
                {s.entrees.map((e) => {
                  const actif = e.href === courante;
                  return (
                    <li key={e.href}>
                      <Link
                        href={e.href}
                        onClick={onChoisir}
                        aria-current={actif ? "page" : undefined}
                        // L'entrée courante peut être loin dans la liste (Archives, Administration) : on l'amène à l'écran.
                        ref={actif ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-or ${
                          actif ? "bg-white font-semibold text-nuit shadow-[0_2px_8px_rgb(0_0_0/0.18)]" : "text-white/85 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <IconeModule cle={e.icone} className="size-[18px] shrink-0" />
                        <span className="min-w-0 truncate">{e.libelle}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}

/** La barre réduite : une icône par domaine. Un clic rouvre la barre sur ce domaine ; le survol en donne le nom. */
function Rail({ sections, deplier }: { sections: Section[]; deplier: (cle: string) => void }) {
  const chemin = usePathname();
  const courante = entreeCourante(chemin, sections.flatMap((s) => s.entrees));
  return (
    <nav aria-label="Domaines" className="flex flex-col items-center gap-1.5">
      {sections.map((s) => {
        const actif = s.entrees.some((e) => e.href === courante);
        return (
          <button
            key={s.cle}
            type="button"
            onClick={() => deplier(s.cle)}
            title={s.titre}
            aria-label={s.titre}
            className={`flex size-10 items-center justify-center rounded-xl transition-colors ${actif ? "bg-white text-nuit shadow-[0_2px_8px_rgb(0_0_0/0.18)]" : "text-white/85 hover:bg-white/10 hover:text-white"}`}
          >
            <IconeModule cle={s.icone} className="size-5" />
          </button>
        );
      })}
    </nav>
  );
}

/**
 * Barre latérale des écrans de gestion, sur grand écran.
 *
 * Bleu nuit de la charte, sur le modèle de Holy Suite : la marque dans une
 * carte blanche, les domaines en titres or repliables, l'entrée active en
 * pastille blanche. Un bouton la réduit à un rail d'icônes, une par domaine, pour
 * laisser la place au contenu.
 */
export function BarreLaterale({
  droits,
  modulesOuverts,
  masquees,
}: {
  droits: Droit[];
  modulesOuverts: string[];
  /** Entrées masquées au compte par l'administrateur. */
  masquees: readonly string[];
}) {
  const sections = sectionsVisibles(droits, modulesOuverts, masquees);
  const [reduite, setReduite] = useState(false);
  // Le domaine choisi depuis le rail : la liste remonte (clé) et l'ouvre.
  const [demande, setDemande] = useState<{ cle: string; n: number } | null>(null);

  return (
    <aside className={`nav-sombre barre-laterale hidden shrink-0 flex-col lg:flex ${reduite ? "w-[4.25rem]" : "w-64"}`}>
      <div className={`flex shrink-0 items-center gap-1 p-3 ${reduite ? "flex-col" : ""}`}>
        <div className="min-w-0 flex-1">
          <Marque reduite={reduite} />
        </div>
        <button
          type="button"
          onClick={() => setReduite((r) => !r)}
          aria-label={reduite ? "Déplier la barre latérale" : "Réduire la barre latérale"}
          title={reduite ? "Déplier" : "Réduire"}
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white"
        >
          <svg viewBox="0 0 20 20" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2.5" y="3.5" width="15" height="13" rx="2.5" />
            <path d="M7.5 3.5v13" />
            {reduite ? <path d="m11 8 2 2-2 2" /> : <path d="m13 8-2 2 2 2" />}
          </svg>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-1">
        {reduite ? (
          <Rail
            sections={sections}
            deplier={(cle) => {
              setDemande((d) => ({ cle, n: (d?.n ?? 0) + 1 }));
              setReduite(false);
            }}
          />
        ) : (
          <ListeSections key={demande?.n ?? 0} sections={sections} ouvrir={demande?.cle ?? null} />
        )}
      </div>
    </aside>
  );
}

/**
 * En-tête clair au-dessus du contenu : le contexte de travail à gauche, la
 * recherche au centre, les outils et le compte à droite.
 *
 * Sur téléphone, la barre latérale n'a pas la place : un bouton l'ouvre en
 * tiroir depuis le bord gauche, d'où elle vient sur grand écran.
 */
export function EnTete({
  droits,
  modulesOuverts,
  masquees,
  nomUtilisateur,
  entrepriseActive,
  contexte,
  outils,
}: {
  /** Droits de la session : la barre ne montre que ce qui s'ouvre. Du confort, pas une protection. */
  droits: Droit[];
  /** Modules ouverts sur l'instance : un droit accordé ne suffit pas à afficher un module coupé. */
  modulesOuverts: string[];
  /** Entrées masquées au compte par l'administrateur. */
  masquees: readonly string[];
  nomUtilisateur: string;
  entrepriseActive: string | null;
  /** Entreprise et exercice, à gauche. */
  contexte?: ReactNode;
  /** Calculette, cloche : rendus par la coque, posés à droite. */
  outils?: ReactNode;
}) {
  const chemin = usePathname();
  // Le tiroir retient la page sur laquelle il s'est ouvert : changer de page
  // le referme de lui-même, sans effet à synchroniser.
  const [ouvertSur, setOuvertSur] = useState<string | null>(null);
  const tiroirOuvert = ouvertSur === chemin;

  useEffect(() => {
    if (!tiroirOuvert) return;
    function auClavier(evenement: KeyboardEvent) {
      if (evenement.key === "Escape") setOuvertSur(null);
    }
    document.addEventListener("keydown", auClavier);
    return () => document.removeEventListener("keydown", auClavier);
  }, [tiroirOuvert]);

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--filet)] bg-[var(--surface)] px-2 sm:px-4 lg:px-6">
      <button
        type="button"
        onClick={() => setOuvertSur(chemin)}
        aria-label="Ouvrir le menu"
        aria-expanded={tiroirOuvert}
        className="flex size-10 shrink-0 items-center justify-center rounded-lg text-[var(--encre)] hover:bg-[var(--surface-creuse)] lg:hidden"
      >
        <svg viewBox="0 0 24 24" aria-hidden className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      <Link href="/accueil" aria-label="MARIA GROUP — accueil" className="shrink-0 lg:hidden">
        <Image src="/marque/icone-couleur-detouree.png" alt="" width={230} height={237} unoptimized className="size-8" />
      </Link>

      <div className="hidden min-w-0 shrink items-center md:flex">{contexte}</div>

      <div className="flex min-w-0 flex-1 justify-end xl:justify-center">
        <RechercheGlobale />
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {outils}
        <MenuCompte
          ouverture="bas"
          nomUtilisateur={nomUtilisateur}
          entrepriseActive={entrepriseActive}
          gereLesMembres={droits.includes("organisation.membre.gerer")}
          raccourcis={raccourcisCompte(modulesOuverts, masquees)}
        />
      </div>

      {tiroirOuvert && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Fermer le menu" onClick={() => setOuvertSur(null)} className="absolute inset-0 bg-black/50" />
          <div className="nav-sombre barre-laterale absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col shadow-xl">
            <div className="shrink-0 p-3">
              <Marque />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-1">
              <ListeSections sections={sectionsVisibles(droits, modulesOuverts, masquees)} onChoisir={() => setOuvertSur(null)} />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

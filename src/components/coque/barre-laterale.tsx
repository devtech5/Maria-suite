"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { definitionDroit, type Droit } from "@/lib/droits/catalogue";
import { entreeCourante, groupesVisibles, raccourcisCompte, type CleIcone } from "@/lib/navigation";
import { categoriesVisibles } from "@/modules/validations/regles";

import { IconeModule } from "./icone-module";
import { MenuCompte } from "./menu-compte";
import { RechercheGlobale } from "./recherche-globale";
import { imageMarque } from "@/lib/marque";
import { nomApplication, reglages } from "@/lib/reglages";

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
      aria-label={`${reglages().nomCourt} — accueil`}
      // Carte blanche, comme sur le modèle : le logo garde ses couleurs sur le bleu nuit.
      className={`group flex items-center gap-3 rounded-2xl bg-white shadow-[0_4px_14px_rgb(0_0_0/0.22)] ring-1 ring-or/30 outline-none transition-shadow hover:shadow-[0_6px_18px_rgb(0_0_0/0.28)] focus-visible:ring-2 focus-visible:ring-or ${
        reduite ? "size-11 justify-center" : "w-full px-3 py-2.5"
      }`}
    >
      <Image src={imageMarque("clair")} alt="" width={230} height={237} unoptimized className={`${reduite ? "size-8" : "size-9"} shrink-0 object-contain`} />
      {!reduite && (
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[13px] font-bold tracking-[0.12em] text-nuit">{reglages().nomCourt}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-or-700">
            <span aria-hidden className="h-px w-3 bg-or" />
            {nomApplication()}
          </span>
        </span>
      )}
    </Link>
  );
}

function Chevron({ ouvert }: { ouvert: boolean }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={`size-3.5 shrink-0 transition-transform duration-200 ${ouvert ? "rotate-90" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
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
 *
 * Un domaine fermé se lit comme une ligne : son icône dans un carré or, son
 * nom, le nombre de modules. Ouvert, ses entrées pendent à un filet vertical
 * qui les rattache au titre. Le domaine de la page courante garde un point or
 * quand on le ferme, pour qu'on sache toujours où l'on est.
 */
function ListeSections({ sections, ouvrir = null, onChoisir }: { sections: Section[]; ouvrir?: string | null; onChoisir?: () => void }) {
  const chemin = usePathname();
  const courante = entreeCourante(chemin, sections.flatMap((s) => s.entrees));
  const domaine = sections.find((s) => s.entrees.some((e) => e.href === courante))?.cle ?? null;
  const [bascules, setBascules] = useState<Record<string, boolean>>(() => (ouvrir ? { [ouvrir]: true } : {}));
  const estOuverte = (cle: string) => bascules[cle] ?? (cle === "pilotage" || cle === domaine);

  return (
    <nav aria-label="Modules" className="flex flex-col gap-0.5">
      {sections.map((s) => {
        const ouverte = estOuverte(s.cle);
        const ici = s.cle === domaine;
        return (
          <div key={s.cle}>
            <button
              type="button"
              onClick={() => setBascules((b) => ({ ...b, [s.cle]: !ouverte }))}
              aria-expanded={ouverte}
              className={`group flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left outline-none transition-colors hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-or ${
                ouverte ? "mt-2" : ""
              }`}
            >
              <span
                aria-hidden
                className={`flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                  ici ? "bg-or text-nuit-profond" : "bg-or/15 text-or group-hover:bg-or/25"
                }`}
              >
                <IconeModule cle={s.icone} className="size-4" />
              </span>
              <span
                className={`min-w-0 flex-1 truncate text-[10.5px] font-bold uppercase tracking-[0.05em] transition-colors ${
                  ici && !ouverte ? "text-white" : "text-or group-hover:text-white"
                }`}
              >
                {s.titre}
              </span>
              {!ouverte &&
                (ici ? (
                  <span aria-label="Page courante" className="size-1.5 shrink-0 rounded-full bg-or shadow-[0_0_0_3px_rgb(191_161_105/0.25)]" />
                ) : (
                  <span className="chiffres min-w-[1.375rem] shrink-0 rounded-md bg-white/[0.07] px-1.5 py-px text-center text-[10px] font-semibold text-white/65">{s.entrees.length}</span>
                ))}
              <span className={`shrink-0 transition-colors ${ouverte ? "text-or" : "text-white/40 group-hover:text-white/80"}`}>
                <Chevron ouvert={ouverte} />
              </span>
            </button>
            {ouverte && (
              <ul className="mb-2 ml-[1.375rem] mt-0.5 flex flex-col gap-0.5 border-l border-white/10 pl-1.5">
                {s.entrees.map((e) => {
                  const actif = e.href === courante;
                  return (
                    <li key={e.href} className="relative">
                      {actif && <span aria-hidden className="absolute -left-[7px] top-2 bottom-2 w-[2px] rounded-full bg-or" />}
                      <Link
                        href={e.href}
                        onClick={onChoisir}
                        aria-current={actif ? "page" : undefined}
                        // L'entrée courante peut être loin dans la liste (Archives, Administration) : on l'amène à l'écran.
                        ref={actif ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                        className={`group/entree flex items-center gap-2.5 rounded-xl px-2 py-2 text-[14px] outline-none transition-all focus-visible:ring-2 focus-visible:ring-or ${
                          actif
                            ? "bg-white font-semibold text-nuit shadow-[0_4px_12px_rgb(0_0_0/0.22)]"
                            : "text-white/80 hover:translate-x-0.5 hover:bg-white/[0.07] hover:text-white"
                        }`}
                      >
                        <IconeModule
                          cle={e.icone}
                          className={`size-[18px] shrink-0 transition-colors ${actif ? "text-or-700" : "text-white/55 group-hover/entree:text-or"}`}
                        />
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

/**
 * La barre réduite : une icône par domaine, dans le même carré que le titre
 * déplié. Un clic rouvre la barre sur ce domaine ; le survol en donne le nom.
 */
function Rail({ sections, deplier }: { sections: Section[]; deplier: (cle: string) => void }) {
  const chemin = usePathname();
  const courante = entreeCourante(chemin, sections.flatMap((s) => s.entrees));
  return (
    <nav aria-label="Domaines" className="flex flex-col items-center gap-1">
      {sections.map((s) => {
        const actif = s.entrees.some((e) => e.href === courante);
        return (
          <button
            key={s.cle}
            type="button"
            onClick={() => deplier(s.cle)}
            title={s.titre}
            aria-label={s.titre}
            className={`relative flex size-10 items-center justify-center rounded-xl outline-none transition-colors focus-visible:ring-2 focus-visible:ring-or ${
              actif ? "bg-white text-nuit shadow-[0_4px_12px_rgb(0_0_0/0.22)]" : "text-or hover:bg-white/[0.08] hover:text-white"
            }`}
          >
            {actif && <span aria-hidden className="absolute -left-3 top-2 bottom-2 w-[3px] rounded-r-full bg-or" />}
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
 * pastille blanche. Le bouton du pied la réduit à un rail d'icônes, une par
 * domaine, pour laisser la place au contenu.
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
    <aside className={`nav-sombre barre-laterale hidden shrink-0 flex-col transition-[width] duration-200 lg:flex ${reduite ? "w-[4.25rem]" : "w-[17.5rem]"}`}>
      <div className="flex shrink-0 justify-center p-3 pb-2">
        <Marque reduite={reduite} />
      </div>
      <div className="barre-laterale-defilement min-h-0 flex-1 overflow-y-auto px-3 pb-3 pt-2">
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
      <div className="shrink-0 border-t border-white/10 p-3">
        <button
          type="button"
          onClick={() => setReduite((r) => !r)}
          aria-label={reduite ? "Déplier la barre latérale" : "Réduire la barre latérale"}
          title={reduite ? "Déplier" : "Réduire"}
          className={`flex h-9 items-center gap-2.5 rounded-xl text-[13px] text-white/60 outline-none transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:ring-2 focus-visible:ring-or ${
            reduite ? "mx-auto w-10 justify-center" : "w-full px-2.5"
          }`}
        >
          <svg viewBox="0 0 20 20" aria-hidden className="size-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2.5" y="3.5" width="15" height="13" rx="2.5" />
            <path d="M7.5 3.5v13" />
            {reduite ? <path d="m11 8 2 2-2 2" /> : <path d="m13 8-2 2 2 2" />}
          </svg>
          {!reduite && <span>Réduire la barre</span>}
        </button>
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
  const tiroirOuvert = useTiroirOuvert();

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-[var(--filet)] bg-[var(--surface)] px-2 sm:px-4 lg:px-6">
      <button
        type="button"
        onClick={ouvrirTiroir}
        aria-label="Ouvrir le menu"
        aria-expanded={tiroirOuvert}
        className="flex size-10 shrink-0 items-center justify-center rounded-lg text-[var(--encre)] hover:bg-[var(--surface-creuse)] lg:hidden"
      >
        <svg viewBox="0 0 24 24" aria-hidden className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      <Link href="/accueil" aria-label={`${reglages().nomCourt} — accueil`} className="hidden shrink-0 sm:block lg:hidden">
        <Image src={imageMarque("clair")} alt="" width={230} height={237} unoptimized className="size-8" />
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

      <TiroirNavigation droits={droits} modulesOuverts={modulesOuverts} masquees={masquees} />
    </header>
  );
}

// Le tiroir de navigation des téléphones : ouvert par le bouton ☰ de l'en-tête
// ou par l'onglet « Menu » de la barre du bas. Il retient la page sur laquelle
// il s'est ouvert : changer de page le referme de lui-même.
let tiroirOuvertSur: string | null = null;
const abonnesTiroir = new Set<() => void>();
function publierTiroir(valeur: string | null) {
  tiroirOuvertSur = valeur;
  abonnesTiroir.forEach((a) => a());
}

/** Ouvre le tiroir de navigation (téléphone). */
export function ouvrirTiroir() {
  publierTiroir(window.location.pathname);
}

function useTiroirOuvert(): boolean {
  const chemin = usePathname();
  const ouvertSur = useSyncExternalStore(
    (rappel) => {
      abonnesTiroir.add(rappel);
      return () => abonnesTiroir.delete(rappel);
    },
    () => tiroirOuvertSur,
    () => null,
  );
  return ouvertSur === chemin;
}

/**
 * La barre latérale en tiroir, depuis le bord gauche, sous `lg`. Monté par
 * l'en-tête de gestion et par l'accueil, qui n'a pas d'en-tête.
 */
export function TiroirNavigation({ droits, modulesOuverts, masquees }: { droits: Droit[]; modulesOuverts: string[]; masquees: readonly string[] }) {
  const ouvert = useTiroirOuvert();

  useEffect(() => {
    if (!ouvert) return;
    function auClavier(evenement: KeyboardEvent) {
      if (evenement.key === "Escape") publierTiroir(null);
    }
    document.addEventListener("keydown", auClavier);
    return () => document.removeEventListener("keydown", auClavier);
  }, [ouvert]);

  if (!ouvert) return null;
  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <button type="button" aria-label="Fermer le menu" onClick={() => publierTiroir(null)} className="absolute inset-0 bg-black/50" />
      <div className="nav-sombre barre-laterale absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col shadow-xl">
        <div className="shrink-0 p-3">
          <Marque />
        </div>
        <div className="barre-laterale-defilement min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-2">
          <ListeSections sections={sectionsVisibles(droits, modulesOuverts, masquees)} onChoisir={() => publierTiroir(null)} />
        </div>
      </div>
    </div>
  );
}

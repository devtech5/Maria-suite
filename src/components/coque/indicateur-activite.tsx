"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

import { cibleCliquable, lienDeNavigation, requeteSuivie } from "@/lib/activite";

/**
 * Ce que voit l'utilisateur quand il clique : le clic est pris, l'application
 * travaille.
 *
 *   · une onde part du point touché, sur tout ce qui se clique (lien, bouton,
 *     onglet, case) : sur téléphone, sans elle, rien ne montrait qu'un doigt
 *     avait été pris en compte — le reflet natif du toucher est coupé ;
 *   · une barre fine, en haut de l'écran, avance tant que la page demandée ou
 *     l'action lancée n'a pas répondu, puis se remplit et s'efface.
 *
 * La barre suit les requêtes de Next (navigation, action serveur) parties
 * juste après un geste de l'utilisateur. Les interrogations de fond (cloche,
 * messagerie) partent seules : elles ne l'allument pas.
 */

/** Une requête partie plus tard qu'après ce délai ne vient pas d'un geste. */
const DELAI_GESTE_MS = 800;
/** Filet de sécurité : une navigation abandonnée n'allume pas la barre pour toujours. */
const DUREE_MAX_MS = 20_000;

type Etat = "repos" | "en-cours" | "fin";

type FenetreSuivie = typeof window & { __mariaFetchOriginal?: typeof fetch };

export function IndicateurActivite() {
  const chemin = usePathname();
  const recherche = useSearchParams().toString();
  const [etat, setEtat] = useState<Etat>("repos");
  const couche = useRef<HTMLDivElement>(null);
  const enVol = useRef(0);
  const navigation = useRef(false);
  const securite = useRef<number | undefined>(undefined);
  const extinction = useRef<number | undefined>(undefined);

  const eteindreSiFini = useCallback(() => {
    if (enVol.current > 0 || navigation.current) return;
    window.clearTimeout(securite.current);
    setEtat((e) => (e === "repos" ? e : "fin"));
    window.clearTimeout(extinction.current);
    extinction.current = window.setTimeout(() => setEtat("repos"), 400);
  }, []);

  const allumer = useCallback(() => {
    window.clearTimeout(extinction.current);
    window.clearTimeout(securite.current);
    securite.current = window.setTimeout(() => {
      enVol.current = 0;
      navigation.current = false;
      eteindreSiFini();
    }, DUREE_MAX_MS);
    setEtat("en-cours");
  }, [eteindreSiFini]);

  // L'écran affiché a changé : la navigation est arrivée.
  const premierRendu = useRef(true);
  useEffect(() => {
    if (premierRendu.current) {
      premierRendu.current = false;
      return;
    }
    navigation.current = false;
    // Hors du rendu de l'effet : l'extinction attend la peinture du nouvel écran.
    const minuterie = window.setTimeout(eteindreSiFini, 0);
    return () => window.clearTimeout(minuterie);
  }, [chemin, recherche, eteindreSiFini]);

  useEffect(() => {
    let dernierGeste = -Infinity;
    const reduit = window.matchMedia("(prefers-reduced-motion: reduce)");

    function onde(x: number, y: number) {
      const conteneur = couche.current;
      if (!conteneur) return;
      const point = document.createElement("span");
      point.className = reduit.matches ? "onde-clic onde-clic-fixe" : "onde-clic";
      point.style.left = `${x}px`;
      point.style.top = `${y}px`;
      conteneur.appendChild(point);
      window.setTimeout(() => point.remove(), reduit.matches ? 180 : 600);
    }

    function surPression(e: PointerEvent) {
      dernierGeste = performance.now();
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      if (cibleCliquable(e.target)) onde(e.clientX, e.clientY);
    }

    function surTouche(e: KeyboardEvent) {
      if (e.key === "Enter" || e.key === " ") dernierGeste = performance.now();
    }

    function surSoumission() {
      dernierGeste = performance.now();
    }

    // Un lien interne cliqué : la barre part tout de suite, sans attendre la
    // requête — l'écran demandé peut être déjà préchargé.
    function surClic(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!(e.target instanceof Element)) return;
      const lien = e.target.closest("a");
      if (!lien || !lienDeNavigation(lien, window.location)) return;
      navigation.current = true;
      allumer();
    }

    window.addEventListener("pointerdown", surPression, { capture: true, passive: true });
    window.addEventListener("keydown", surTouche, { capture: true, passive: true });
    window.addEventListener("submit", surSoumission, { capture: true });
    // Phase de bouillonnement : un gestionnaire qui annule le clic (bouton
    // retour, aperçu) passe avant, et la barre ne part pas pour rien.
    window.addEventListener("click", surClic);

    // Les requêtes de Next passent par `fetch` : on les compte, sans rien
    // changer à ce qu'elles envoient ni à ce qu'elles rendent.
    const fenetre = window as FenetreSuivie;
    const original = fenetre.__mariaFetchOriginal ?? window.fetch;
    fenetre.__mariaFetchOriginal = original;
    window.fetch = function fetchSuivi(entree: RequestInfo | URL, options?: RequestInit) {
      const reponse = original.call(window, entree, options);
      const enTetes = new Headers(options?.headers ?? (entree instanceof Request ? entree.headers : undefined));
      if (requeteSuivie(enTetes, performance.now() - dernierGeste, DELAI_GESTE_MS)) {
        enVol.current += 1;
        allumer();
        const fin = () => {
          enVol.current = Math.max(0, enVol.current - 1);
          eteindreSiFini();
        };
        reponse.then(fin, fin);
      }
      return reponse;
    };

    return () => {
      window.removeEventListener("pointerdown", surPression, { capture: true });
      window.removeEventListener("keydown", surTouche, { capture: true });
      window.removeEventListener("submit", surSoumission, { capture: true });
      window.removeEventListener("click", surClic);
      window.fetch = original;
      window.clearTimeout(securite.current);
      window.clearTimeout(extinction.current);
    };
  }, [allumer, eteindreSiFini]);

  return (
    <>
      <div
        aria-hidden
        className={`barre-activite print:hidden ${etat === "en-cours" ? "barre-activite-en-cours" : etat === "fin" ? "barre-activite-fin" : ""}`}
      />
      {etat === "en-cours" && (
        <span role="status" className="sr-only">
          Chargement…
        </span>
      )}
      <div ref={couche} aria-hidden className="pointer-events-none fixed inset-0 z-[200] overflow-hidden print:hidden" />
    </>
  );
}

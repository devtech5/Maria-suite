"use client";

import { useSyncExternalStore } from "react";

import { enregistrerTheme } from "@/lib/auth/actions-theme";
import { CLE_THEME_LOCALE, themeValide, type Theme } from "@/lib/theme";

/**
 * Thème côté navigateur : l'appliquer, le lire, s'y abonner.
 *
 * L'attribut `data-theme` de `<html>` est la seule vérité de la page : la
 * bascule de l'en-tête et le menu de compte le lisent tous deux, si bien que
 * l'un reflète aussitôt ce que l'autre a choisi.
 */
const EVENEMENT = "maria-theme";

function lireTheme(): Theme {
  return themeValide(document.documentElement.getAttribute("data-theme"));
}

function poser(theme: Theme) {
  const racine = document.documentElement;
  if (theme === "light") racine.removeAttribute("data-theme");
  else racine.setAttribute("data-theme", theme);
  try {
    if (theme === "light") localStorage.removeItem(CLE_THEME_LOCALE);
    else localStorage.setItem(CLE_THEME_LOCALE, theme);
  } catch {
    // Navigation privée stricte : le compte garde le choix, c'est l'essentiel.
  }
  window.dispatchEvent(new Event(EVENEMENT));
}

/** Le thème effectivement affiché : `auto` se résout selon l'appareil. */
export function themeAffiche(theme: Theme): "light" | "dark" {
  if (theme !== "auto") return theme;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * Applique un thème. Avec une origine — le bouton pressé — le nouveau thème
 * s'ouvre en cercle depuis ce bouton jusqu'à couvrir l'écran (View
 * Transitions). Sans origine, sans prise en charge, ou si la personne a
 * demandé moins d'animations : la page change d'un coup.
 */
export function appliquerTheme(theme: Theme, origine?: Element | null) {
  const avant = themeAffiche(lireTheme());
  const apres = themeAffiche(theme);
  const sansAnimation =
    !origine ||
    avant === apres ||
    typeof document.startViewTransition !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (sansAnimation) {
    poser(theme);
    return;
  }

  const cadre = origine.getBoundingClientRect();
  const x = cadre.left + cadre.width / 2;
  const y = cadre.top + cadre.height / 2;
  const rayon = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const transition = document.startViewTransition(() => poser(theme));
  transition.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${rayon}px at ${x}px ${y}px)`] },
        { duration: 620, easing: "cubic-bezier(.65,0,.35,1)", pseudoElement: "::view-transition-new(root)" },
      );
    })
    .catch(() => {
      // Transition annulée (onglet masqué…) : le thème est posé quand même.
    });
}

/** Choix de la personne : appliqué tout de suite, puis retenu sur son compte. */
export function choisirTheme(theme: Theme, origine?: Element | null) {
  appliquerTheme(theme, origine);
  void enregistrerTheme(theme).catch(() => {
    // Hors ligne : la copie locale tient jusqu'au prochain choix.
  });
}

function sAbonner(rappel: () => void) {
  const requete = window.matchMedia("(prefers-color-scheme: dark)");
  window.addEventListener(EVENEMENT, rappel);
  window.addEventListener("storage", rappel);
  requete.addEventListener("change", rappel);
  return () => {
    window.removeEventListener(EVENEMENT, rappel);
    window.removeEventListener("storage", rappel);
    requete.removeEventListener("change", rappel);
  };
}

/** Le thème choisi, tenu à jour. Clair au rendu serveur. */
export function useTheme(): Theme {
  return useSyncExternalStore(sAbonner, lireTheme, () => "light");
}

/** Le thème affiché (`auto` résolu), tenu à jour. Clair au rendu serveur. */
export function useThemeAffiche(): "light" | "dark" {
  return useSyncExternalStore(sAbonner, () => themeAffiche(lireTheme()), () => "light");
}

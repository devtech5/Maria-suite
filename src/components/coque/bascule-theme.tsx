"use client";

import { useEffect } from "react";

import { enregistrerTheme } from "@/lib/auth/actions-theme";
import { CLE_THEME_LOCALE, themeValide, type Theme } from "@/lib/theme";

import { appliquerTheme, choisirTheme, useThemeAffiche } from "./theme";

/**
 * Bascule clair / sombre de l'en-tête : un soleil, une lune, côte à côte.
 *
 * Le thème affiché est en relief. Presser l'autre l'ouvre en cercle depuis le
 * bouton, et le choix est retenu sur le compte. « Auto » (suivre l'appareil)
 * reste proposé dans le menu de compte : ici, on choisit.
 */
export function BasculeTheme() {
  const affiche = useThemeAffiche();

  return (
    <div
      role="group"
      aria-label="Thème"
      className="flex items-center gap-0.5 rounded-full border border-[var(--filet)] bg-[var(--surface-creuse)] p-0.5"
    >
      {(
        [
          ["light", "Thème clair", <IconeSoleil key="s" />],
          ["dark", "Thème sombre", <IconeLune key="l" />],
        ] as const
      ).map(([valeur, libelle, icone]) => {
        const actif = affiche === valeur;
        return (
          <button
            key={valeur}
            type="button"
            aria-label={libelle}
            title={libelle}
            aria-pressed={actif}
            onClick={(e) => {
              if (!actif) choisirTheme(valeur, e.currentTarget);
            }}
            className={`flex size-7 items-center justify-center rounded-full transition-colors ${
              actif
                ? "bg-[var(--surface)] text-or-700 shadow-sm"
                : "text-[var(--encre-faible)] hover:text-[var(--encre)]"
            }`}
          >
            {icone}
          </button>
        );
      })}
    </div>
  );
}

function IconeSoleil() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-4" aria-hidden>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

function IconeLune() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden>
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

/**
 * Aligne le navigateur sur le thème du compte.
 *
 * La page s'affiche d'abord avec la copie locale (script du `<head>`, sans
 * clignotement). Si le compte dit autre chose — choix fait sur un autre
 * appareil, ou autre personne sur ce poste — le thème du compte l'emporte.
 * Un choix fait dans un autre onglet est repris ici aussi.
 */
export function SynchroTheme({ theme }: { theme: Theme | null }) {
  useEffect(() => {
    let local: Theme = "light";
    try {
      local = themeValide(localStorage.getItem(CLE_THEME_LOCALE));
    } catch {}
    // Compte sans choix (antérieur à cette préférence) : le choix déjà fait
    // sur ce navigateur devient celui du compte, plutôt que d'être effacé.
    if (theme === null) {
      if (local !== "light") void enregistrerTheme(local).catch(() => {});
      return;
    }
    if (local !== theme) appliquerTheme(theme);
  }, [theme]);

  useEffect(() => {
    function auStockage(evenement: StorageEvent) {
      if (evenement.key === CLE_THEME_LOCALE) appliquerTheme(themeValide(evenement.newValue));
    }
    window.addEventListener("storage", auStockage);
    return () => window.removeEventListener("storage", auStockage);
  }, []);

  return null;
}

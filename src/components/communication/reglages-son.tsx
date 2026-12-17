"use client";

import { useEffect, useState } from "react";

import {
  CHOIX_SONS,
  PREFERENCES_PAR_DEFAUT,
  enregistrerPreferencesSon,
  jouerSon,
  preferencesSon,
  type PreferencesSon,
} from "@/lib/son-notification";

/**
 * Réglages du son, dans le panneau de la cloche : couper ou rétablir le son,
 * choisir l'un des trois sons, régler le volume. Le choix reste dans ce
 * navigateur, pour la personne qui l'utilise.
 */
export function ReglagesSon() {
  const [p, setP] = useState<PreferencesSon>(PREFERENCES_PAR_DEFAUT);

  useEffect(() => {
    const lire = () => setP(preferencesSon());
    lire();
    window.addEventListener("maria-son", lire);
    window.addEventListener("storage", lire);
    return () => {
      window.removeEventListener("maria-son", lire);
      window.removeEventListener("storage", lire);
    };
  }, []);

  function changer(suite: PreferencesSon, ecouter = false) {
    setP(suite);
    enregistrerPreferencesSon(suite);
    if (ecouter) jouerSon("notification", { essai: true, preferences: suite });
  }

  return (
    <div className="mx-3 mb-2 rounded-xl bg-[var(--surface-creuse)] px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-medium">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4 text-[var(--encre-douce)]" aria-hidden>
            <path d="M11 5 6 9H2v6h4l5 4V5z" />
            {p.actif ? <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /> : <path d="m22 9-6 6M16 9l6 6" />}
          </svg>
          Son des notifications
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={p.actif}
          aria-label="Son des notifications"
          onClick={() => changer({ ...p, actif: !p.actif }, !p.actif)}
          className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${p.actif ? "bg-marque-600" : "bg-[var(--filet)]"}`}
        >
          <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left] ${p.actif ? "left-[1.125rem]" : "left-0.5"}`} />
        </button>
      </div>
      {p.actif && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 pb-1">
          {CHOIX_SONS.map((c) => (
            <button
              key={c.cle}
              type="button"
              aria-pressed={p.son === c.cle}
              onClick={() => changer({ ...p, son: c.cle }, true)}
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                p.son === c.cle
                  ? "border-marque-600 bg-marque-600 text-white"
                  : "border-[var(--filet)] bg-[var(--surface)] text-[var(--encre-douce)] hover:text-[var(--encre)]"
              }`}
            >
              {c.libelle}
            </button>
          ))}
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(p.volume * 100)}
            aria-label="Volume"
            onChange={(e) => changer({ ...p, volume: Number(e.target.value) / 100 })}
            onPointerUp={() => jouerSon("notification", { essai: true, preferences: p })}
            onKeyUp={() => jouerSon("notification", { essai: true, preferences: p })}
            className="ml-auto h-1 w-24 accent-marque-600"
          />
        </div>
      )}
    </div>
  );
}

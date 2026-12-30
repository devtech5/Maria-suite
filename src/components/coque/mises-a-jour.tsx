"use client";

import { useEffect, useRef, useState } from "react";

import { retenirVersionVue } from "@/lib/auth/actions-version";
import { annoncerMiseAJour, ongletEnRetard, VERSION_APPLICATION, type ModeMiseAJour } from "@/lib/version";

const PAS_MS = 5 * 60_000;
/** « Plus tard » : le message ne revient qu'après une heure. */
const REPORT_MS = 60 * 60_000;
const CONFIRMATION_MS = 10_000;
/** Posé au clic sur « Mettre à jour » : la page rechargée confirme, même si le compte a déjà vu cette version ailleurs. */
const CLE_DEMANDEE = "maria-mise-a-jour";

/**
 * Mises à jour, vues de l'écran (`src/lib/version.ts`).
 *
 * « Mettre à jour » recharge la page : c'est tout ce qu'il faut, la nouvelle
 * version est déjà au serveur. On ne recharge jamais de soi-même, une saisie
 * en cours serait perdue.
 */
export function MisesAJour({ mode, versionVue }: { mode: ModeMiseAJour; versionVue: string | null }) {
  const [disponible, setDisponible] = useState(false);
  const [faite, setFaite] = useState(() => annoncerMiseAJour(mode, versionVue, VERSION_APPLICATION));
  const [enCours, setEnCours] = useState(false);
  const reporteJusqua = useRef(0);

  useEffect(() => {
    if (VERSION_APPLICATION && versionVue !== VERSION_APPLICATION) retenirVersionVue().catch(() => {});
  }, [versionVue]);

  useEffect(() => {
    try {
      if (!sessionStorage.getItem(CLE_DEMANDEE)) return;
      sessionStorage.removeItem(CLE_DEMANDEE);
    } catch {
      return;
    }
    const minuterie = window.setTimeout(() => setFaite(true), 0);
    return () => window.clearTimeout(minuterie);
  }, []);

  useEffect(() => {
    if (!faite) return;
    const minuterie = window.setTimeout(() => setFaite(false), CONFIRMATION_MS);
    return () => window.clearTimeout(minuterie);
  }, [faite]);

  useEffect(() => {
    if (mode !== "proposee" || !VERSION_APPLICATION) return;
    let dernier = 0;
    const verifier = async () => {
      if (document.visibilityState !== "visible" || Date.now() < reporteJusqua.current || Date.now() - dernier < 60_000) return;
      dernier = Date.now();
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        if (r.ok && ongletEnRetard(VERSION_APPLICATION, ((await r.json()) as { version?: unknown }).version)) setDisponible(true);
      } catch {
        // Sans réseau, ou serveur qui redémarre : on reverra au prochain passage.
      }
    };
    void verifier();
    const minuterie = window.setInterval(verifier, PAS_MS);
    document.addEventListener("visibilitychange", verifier);
    return () => {
      window.clearInterval(minuterie);
      document.removeEventListener("visibilitychange", verifier);
    };
  }, [mode]);

  if (!disponible && !faite) return null;
  return (
    <div role="status" className="notification-entree fixed inset-x-3 bottom-20 z-[60] rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-lg sm:left-auto sm:right-4 sm:w-96 lg:bottom-12 print:hidden">
      {disponible ? (
        <>
          <p className="font-semibold">Une mise à jour est disponible</p>
          <p className="mt-1 text-sm text-[var(--encre-douce)]">Enregistrez votre saisie en cours, puis installez-la : cela prend quelques secondes.</p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={enCours}
              onClick={() => {
                setEnCours(true);
                try {
                  sessionStorage.setItem(CLE_DEMANDEE, "1");
                } catch {
                  // Stockage refusé : la mise à jour se fait quand même, sans confirmation.
                }
                window.location.reload();
              }}
              className="h-cible flex-1 rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50"
            >
              {enCours ? "Mise à jour…" : "Mettre à jour"}
            </button>
            <button
              type="button"
              onClick={() => {
                reporteJusqua.current = Date.now() + REPORT_MS;
                setDisponible(false);
              }}
              className="h-cible rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)]"
            >
              Plus tard
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-semibold">Mise à jour effectuée</p>
            <p className="mt-1 text-sm text-[var(--encre-douce)]">Vous utilisez la dernière version de l&apos;application.</p>
          </div>
          <button type="button" onClick={() => setFaite(false)} className="text-sm font-semibold text-marque-600 hover:underline">
            Fermer
          </button>
        </div>
      )}
    </div>
  );
}

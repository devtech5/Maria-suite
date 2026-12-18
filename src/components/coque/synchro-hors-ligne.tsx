"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { compteursFile, etatCoffre, EVENEMENT, toucher, type EtatCoffre } from "@/lib/hors-ligne/base-locale";
import { heuresRestantes, INTERVALLE_SYNCHRO_MS, libelleEtat } from "@/lib/hors-ligne/regles";
import { synchroniser, type BilanSynchro } from "@/lib/hors-ligne/synchro";

const heure = (instant: number) => new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(instant);

/**
 * Synchronisation de l'en-tête : un nuage qui dit si l'appareil est en ligne
 * et combien de saisies faites hors ligne attendent de partir.
 *
 * Automatique à l'ouverture, au retour du réseau, au retour sur l'onglet et
 * toutes les dix minutes ; à la main par « Synchroniser les données ».
 */
export function SynchroHorsLigne() {
  const [enLigne, setEnLigne] = useState(true);
  const [file, setFile] = useState({ aEnvoyer: 0, aRevoir: 0 });
  const [coffre, setCoffre] = useState<EtatCoffre | null>(null);
  const [bilan, setBilan] = useState<BilanSynchro | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  /** Heure de la dernière synchronisation ; la ref sert aux minuteries, l'état à l'affichage. */
  const derniere = useRef(0);
  const [derniereAffichee, setDerniereAffichee] = useState(0);
  const [maintenant, setMaintenant] = useState(0);
  const panneau = useRef<HTMLDivElement>(null);
  const routeur = useRouter();

  const relire = useCallback(async () => {
    setEnLigne(navigator.onLine);
    setMaintenant(Date.now());
    try {
      setFile(await compteursFile());
      setCoffre(await etatCoffre());
    } catch {
      // IndexedDB indisponible (navigation privée) : le nuage reste neutre.
    }
  }, []);

  const lancer = useCallback(
    async (manuel: boolean) => {
      if (!navigator.onLine && !manuel) return relire();
      setEnCours(true);
      const b = await synchroniser();
      derniere.current = Date.now();
      setDerniereAffichee(derniere.current);
      setBilan(b);
      setEnCours(false);
      await relire();
      // Des saisies sont passées : l'écran affiché doit les montrer.
      if (b.envoyees > 0) routeur.refresh();
    },
    [relire, routeur],
  );

  useEffect(() => {
    const premier = window.setTimeout(() => {
      void relire();
      void lancer(false);
    }, 0);
    const auRetour = () => void lancer(false);
    const horsLigne = () => setEnLigne(false);
    const visible = () => {
      if (document.visibilityState === "visible" && Date.now() - derniere.current > INTERVALLE_SYNCHRO_MS) void lancer(false);
    };
    const minuterie = window.setInterval(visible, 60_000);
    const actif = () => void toucher();
    window.addEventListener("online", auRetour);
    window.addEventListener("offline", horsLigne);
    window.addEventListener(EVENEMENT, relire);
    document.addEventListener("visibilitychange", visible);
    // Toute activité garde le coffre ouvert, au plus une écriture par minute.
    let touche = 0;
    const activite = () => {
      if (Date.now() - touche > 60_000) {
        touche = Date.now();
        actif();
      }
    };
    window.addEventListener("pointerdown", activite);
    window.addEventListener("keydown", activite);
    return () => {
      window.clearTimeout(premier);
      window.clearInterval(minuterie);
      window.removeEventListener("online", auRetour);
      window.removeEventListener("offline", horsLigne);
      window.removeEventListener(EVENEMENT, relire);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("pointerdown", activite);
      window.removeEventListener("keydown", activite);
    };
  }, [lancer, relire]);

  useEffect(() => {
    if (!ouvert) return;
    const fermer = (e: PointerEvent) => {
      if (panneau.current && !panneau.current.contains(e.target as Node)) setOuvert(false);
    };
    document.addEventListener("pointerdown", fermer);
    return () => document.removeEventListener("pointerdown", fermer);
  }, [ouvert]);

  const attente = file.aEnvoyer + file.aRevoir;
  const libelle = libelleEtat(enLigne, file.aEnvoyer, file.aRevoir);

  return (
    <div ref={panneau} className="relative">
      <button
        type="button"
        onClick={() => setOuvert((o) => !o)}
        aria-label={`Synchronisation : ${libelle}`}
        title={libelle}
        aria-expanded={ouvert}
        className="relative flex size-9 items-center justify-center rounded-lg text-[var(--encre-douce)] hover:bg-[var(--surface-creuse)] hover:text-[var(--encre)]"
      >
        <IconeNuage horsLigne={!enLigne} tourne={enCours} />
        {attente > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-alerte-500 px-1 text-[10px] font-bold text-white">
            {attente > 99 ? "99+" : attente}
          </span>
        )}
        {!enLigne && attente === 0 && <span className="absolute right-1 top-1 size-2 rounded-full bg-danger-500 ring-2 ring-[var(--surface)]" />}
      </button>

      {ouvert && (
        <div
          role="dialog"
          aria-label="Synchronisation des données"
          className="fixed inset-x-2 top-16 z-50 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-[22rem]"
        >
          <p className="flex items-center gap-2 text-sm font-semibold">
            <span className={`size-2.5 rounded-full ${enLigne ? "bg-valide-500" : "bg-danger-500"}`} />
            {libelle}
          </p>

          <dl className="mt-3 space-y-1.5 text-sm text-[var(--encre-douce)]">
            {derniereAffichee > 0 && (
              <div className="flex justify-between gap-3">
                <dt>Dernière synchronisation</dt>
                <dd className="font-medium text-[var(--encre)]">{heure(derniereAffichee)}</dd>
              </div>
            )}
            {coffre && !coffre.echu && (
              <div className="flex justify-between gap-3">
                <dt>Hors ligne possible encore</dt>
                <dd className="font-medium text-[var(--encre)]">{heuresRestantes(coffre.derniereValidation, maintenant)} h</dd>
              </div>
            )}
          </dl>

          {bilan?.message && (
            <p
              role="status"
              className={`mt-3 rounded-lg px-3 py-2 text-sm ${bilan.etat === "ok" ? "bg-valide-50 text-valide-600" : "bg-alerte-50 text-alerte-600"}`}
            >
              {bilan.message}
            </p>
          )}

          <button
            type="button"
            disabled={enCours || !enLigne}
            onClick={() => void lancer(true)}
            className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-marque-600 text-sm font-bold text-white hover:bg-marque-700 disabled:opacity-50"
          >
            {enCours ? "Synchronisation…" : "Synchroniser les données"}
          </button>
          <Link
            href="/hors-ligne"
            onClick={() => setOuvert(false)}
            className="mt-2 flex h-10 w-full items-center justify-center rounded-xl border border-[var(--filet)] text-sm font-semibold hover:bg-[var(--surface-creuse)]"
          >
            {file.aRevoir > 0 ? "Revoir les saisies refusées" : "Ouvrir le mode hors ligne"}
          </Link>
          <p className="mt-3 text-xs leading-relaxed text-[var(--encre-faible)]">
            Sans réseau, l&apos;application ouvre le mode hors ligne : chantiers, journal, pointage, tâches, bons de caisse et annuaire.
            Les saisies partent toutes seules au retour du réseau.
          </p>
        </div>
      )}
    </div>
  );
}

function IconeNuage({ horsLigne, tourne }: { horsLigne: boolean; tourne: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`size-5 ${tourne ? "animate-pulse" : ""}`} aria-hidden>
      <path d="M17.5 19H8a5 5 0 1 1 1.6-9.74A6 6 0 0 1 21 11.5 3.75 3.75 0 0 1 17.5 19Z" />
      {horsLigne ? <path d="m3 3 18 18" /> : <path d="m9.5 14 2 2 3.5-3.5" />}
    </svg>
  );
}

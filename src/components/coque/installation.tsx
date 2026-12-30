"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { GUIDES_INSTALLATION, plateformeInstallation, type PlateformeInstallation } from "@/lib/installation";
import { nomApplication } from "@/lib/reglages";

/**
 * Installer Maria Suite sur l'appareil : entrée du menu de compte, bandeau
 * de l'accueil, fenêtre d'aide, badge sur l'icône.
 *
 * L'invite des navigateurs Chromium (`beforeinstallprompt`) part souvent
 * avant que React ne soit monté : le script `CAPTURER_INSTALLATION`, posé
 * dans le <head> par la mise en page racine, la garde dans
 * `window.__invitationInstallation` et annonce chaque changement par
 * l'événement `maria-installation`.
 */

/** Script en ligne du <head> : capture l'invite et l'installation. */
export const CAPTURER_INSTALLATION = `try{addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__invitationInstallation=e;dispatchEvent(new Event('maria-installation'))});addEventListener('appinstalled',function(){window.__invitationInstallation=null;window.__mariaInstallee=true;dispatchEvent(new Event('maria-installation'))})}catch(e){}`;

interface InvitationInstallation extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    __invitationInstallation?: InvitationInstallation | null;
    __mariaInstallee?: boolean;
  }
  interface Navigator {
    /** Safari iOS : vrai quand la page tourne depuis l'écran d'accueil. */
    standalone?: boolean;
  }
}

/** `installee` : déjà lancée comme application ; `invite` : un clic suffit ; `guide` : il faut montrer où cliquer. */
export type EtatInstallation = "installee" | "invite" | "guide";

const EVENEMENT = "maria-installation";
const MODES_APPLICATION = ["(display-mode: standalone)", "(display-mode: window-controls-overlay)", "(display-mode: fullscreen)"];

function lanceeCommeApplication(): boolean {
  return window.navigator.standalone === true || MODES_APPLICATION.some((m) => window.matchMedia(m).matches);
}

function etatActuel(): EtatInstallation {
  if (window.__mariaInstallee || lanceeCommeApplication()) return "installee";
  return window.__invitationInstallation ? "invite" : "guide";
}

function sAbonner(rappel: () => void) {
  window.addEventListener(EVENEMENT, rappel);
  const requetes = MODES_APPLICATION.map((m) => window.matchMedia(m));
  requetes.forEach((r) => r.addEventListener("change", rappel));
  return () => {
    window.removeEventListener(EVENEMENT, rappel);
    requetes.forEach((r) => r.removeEventListener("change", rappel));
  };
}

/** Côté serveur : « installée », pour ne rien afficher avant de savoir. */
export function useEtatInstallation(): EtatInstallation {
  return useSyncExternalStore(sAbonner, etatActuel, () => "installee");
}

function plateformeCourante(): PlateformeInstallation {
  return plateformeInstallation({ userAgent: navigator.userAgent, pointsTactiles: navigator.maxTouchPoints });
}

// Fenêtre d'aide : un seul exemplaire, monté par la mise en page racine, pour
// survivre à la fermeture du menu qui l'a demandée.
let guideOuvert = false;
const abonnesGuide = new Set<() => void>();
function publierGuide(valeur: boolean) {
  guideOuvert = valeur;
  abonnesGuide.forEach((a) => a());
}

/** Ouvre l'invite du navigateur si elle existe, sinon la fenêtre d'aide. */
export async function installerApplication() {
  const invitation = window.__invitationInstallation;
  if (!invitation) {
    publierGuide(true);
    return;
  }
  // Une invite ne sert qu'une fois : le navigateur en renverra une autre si on la refuse.
  window.__invitationInstallation = null;
  try {
    await invitation.prompt();
    await invitation.userChoice;
  } catch {
    publierGuide(true);
  }
  window.dispatchEvent(new Event(EVENEMENT));
}

/** Nombre sur l'icône de l'application installée ; sans effet dans un onglet ordinaire. */
export function afficherBadge(total: number) {
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  try {
    const promesse = total > 0 ? nav.setAppBadge?.(total) : nav.clearAppBadge?.();
    promesse?.catch(() => {});
  } catch {
    // Navigateur sans badge : rien à faire.
  }
}

function IconeInstaller({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <rect x="5" y="2.5" width="14" height="19" rx="2.5" />
      <path d="M12 7v7m-3-3 3 3 3-3M9.5 18h5" />
    </svg>
  );
}

/** Entrée « Installer l'application » du menu de compte ; absente une fois installée. */
export function EntreeInstallation({ avantOuverture }: { avantOuverture?: () => void }) {
  const etat = useEtatInstallation();
  if (etat === "installee") return null;
  return (
    <div className="border-t border-[var(--filet)] p-1">
      <button
        type="button"
        onClick={() => {
          avantOuverture?.();
          void installerApplication();
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-[var(--surface-creuse)]"
      >
        <IconeInstaller />
        Installer l&apos;application
      </button>
    </div>
  );
}

const CLE_BANDEAU = "maria-installation-masquee";

/**
 * Proposition discrète, sur l'accueil, d'installer l'application sur cet
 * appareil. « Plus tard » la cache sur cet appareil ; le menu de compte garde
 * l'entrée.
 */
export function BandeauInstallation() {
  const etat = useEtatInstallation();
  const [masque, setMasque] = useState(true);
  const [plateforme, setPlateforme] = useState<PlateformeInstallation>("inconnue");

  useEffect(() => {
    // Lu après le montage : localStorage et l'agent utilisateur n'existent pas côté serveur.
    const t = window.setTimeout(() => {
      try {
        setMasque(localStorage.getItem(CLE_BANDEAU) === "1");
      } catch {
        setMasque(false);
      }
      setPlateforme(plateformeCourante());
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  // Rien à proposer à qui ne pourra pas installer d'ici (Firefox ordinateur, navigateur inconnu).
  const proposable = etat === "invite" || (etat === "guide" && plateforme !== "firefox" && plateforme !== "inconnue");
  if (masque || !proposable) return null;

  function plusTard() {
    setMasque(true);
    try {
      localStorage.setItem(CLE_BANDEAU, "1");
    } catch {
      // Stockage refusé : le bandeau reviendra à la prochaine visite.
    }
  }

  return (
    <div role="region" aria-label="Installer l'application" className="mt-4 flex w-full max-w-md items-center gap-3 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] px-4 py-3 shadow-[0_1px_2px_rgb(15_34_54/0.04),0_8px_24px_rgb(15_34_54/0.05)]">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-marque-600 text-or">
        <IconeInstaller className="size-5" />
      </span>
      <p className="min-w-0 flex-1 text-sm">
        <span className="block font-semibold">Installer {nomApplication()}</span>
        <span className="hidden text-xs text-[var(--encre-douce)] min-[420px]:block">Une icône sur cet appareil, une fenêtre à part.</span>
      </p>
      <button type="button" onClick={plusTard} className="rounded-lg px-2 py-1.5 text-xs text-[var(--encre-douce)] hover:bg-[var(--surface-creuse)]">
        Plus tard
      </button>
      <button type="button" onClick={() => void installerApplication()} className="rounded-lg bg-marque-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-marque-700">
        Installer
      </button>
    </div>
  );
}

/** Fenêtre d'aide à l'installation, montée une fois dans la mise en page racine. */
export function FenetreInstallation() {
  const ouvert = useSyncExternalStore(
    (rappel) => {
      abonnesGuide.add(rappel);
      return () => abonnesGuide.delete(rappel);
    },
    () => guideOuvert,
    () => false,
  );
  const fenetre = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = fenetre.current;
    if (!d) return;
    if (ouvert && !d.open) d.showModal();
    if (!ouvert && d.open) d.close();
  }, [ouvert]);

  const guide = ouvert ? GUIDES_INSTALLATION[plateformeCourante()] : null;

  return (
    <dialog
      ref={fenetre}
      onClose={() => publierGuide(false)}
      onClick={(e) => e.target === e.currentTarget && publierGuide(false)}
      aria-labelledby="titre-installation"
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-0 text-[var(--encre)] shadow-xl backdrop:bg-black/40"
    >
      {guide && (
        <div className="p-5">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- icône statique de 192 px, déjà en cache */}
            <img src="/pwa/icone-192.png" alt="" className="size-11 rounded-xl" />
            <h2 id="titre-installation" className="text-base font-bold">
              {guide.titre}
            </h2>
          </div>
          <ol className="mt-4 space-y-2.5">
            {guide.etapes.map((etape, i) => (
              <li key={etape} className="flex gap-3 text-sm">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-marque-600 text-xs font-bold text-white">{i + 1}</span>
                <span className="pt-0.5">{etape}</span>
              </li>
            ))}
          </ol>
          {guide.note && <p className="mt-4 text-xs text-[var(--encre-douce)]">{guide.note}</p>}
          <div className="mt-5 flex justify-end">
            <button type="button" onClick={() => publierGuide(false)} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700">
              Compris
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}

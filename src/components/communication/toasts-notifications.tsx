"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { PastilleModule } from "@/components/coque/icone-module";
import { familleDe, heureRelative, type NotificationAffichee } from "@/modules/communication/presentation-notifications";

/** Durée d'affichage d'un toast, souris dessus exceptée. */
const DELAI_MS = 6_000;

interface Proprietes {
  toasts: readonly NotificationAffichee[];
  /** Plus de toasts qu'on n'en montre : un seul, qui les compte. 0 sinon. */
  resume: number;
  fuseau: string;
  maintenant: string;
  onOuvrir: (n: NotificationAffichee) => void;
  onFermer: (id: string) => void;
  onOuvrirResume: () => void;
  onFermerResume: () => void;
}

/**
 * Les notifications arrivées pendant que l'onglet est ouvert, en haut à
 * droite, sous la barre. Chacune s'efface au bout de six secondes ; la souris
 * dessus suspend le délai.
 */
export function ToastsNotifications({ toasts, resume, fuseau, maintenant, onOuvrir, onFermer, onOuvrirResume, onFermerResume }: Proprietes) {
  if (toasts.length === 0 && resume === 0) return null;
  // Rendus dans le corps de la page : la barre du haut peut porter un flou
  // d'arrière-plan, qui ferait de `fixed` une position relative à elle.
  return createPortal(
    <div aria-live="polite" className="pointer-events-none fixed right-3 top-16 z-[60] flex w-[min(23rem,calc(100vw-1.5rem))] flex-col gap-2 print:hidden">
      {resume > 0 ? (
        <Toast key="resume" onFermer={onFermerResume}>
          <button type="button" onClick={onOuvrirResume} className="flex w-full items-center gap-3 text-left">
            <PastilleModule cle="communication" className="size-9 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{resume} nouvelles notifications</span>
              <span className="block text-xs text-[var(--encre-douce)]">Ouvrir la cloche pour les voir</span>
            </span>
          </button>
        </Toast>
      ) : (
        toasts.map((n) => {
          const famille = familleDe(n.categorie);
          return (
            <Toast key={n.id} onFermer={() => onFermer(n.id)}>
              <button type="button" onClick={() => onOuvrir(n)} className="flex w-full items-start gap-3 text-left">
                <PastilleModule cle={famille.icone} className="size-9 shrink-0" />
                <span className="min-w-0 flex-1 pr-5">
                  <span className="chiffres block text-[11.5px] text-[var(--encre-faible)]">
                    {famille.libelle} · {heureRelative(new Date(n.le), new Date(maintenant), fuseau)}
                  </span>
                  <span className="mt-0.5 block text-sm font-semibold leading-snug">{n.titre}</span>
                  {n.corps && <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-[var(--encre-douce)]">{n.corps}</span>}
                </span>
              </button>
            </Toast>
          );
        })
      )}
    </div>,
    document.body,
  );
}

function Toast({ children, onFermer }: { children: ReactNode; onFermer: () => void }) {
  const [enPause, setEnPause] = useState(false);
  const reste = useRef(DELAI_MS);
  const depart = useRef(0);
  const fermer = useRef(onFermer);

  useEffect(() => {
    fermer.current = onFermer;
  }, [onFermer]);

  useEffect(() => {
    if (enPause) return;
    depart.current = Date.now();
    const minuterie = window.setTimeout(() => fermer.current(), reste.current);
    return () => {
      window.clearTimeout(minuterie);
      reste.current = Math.max(0, reste.current - (Date.now() - depart.current));
    };
  }, [enPause]);

  return (
    <div
      role="status"
      onMouseEnter={() => setEnPause(true)}
      onMouseLeave={() => setEnPause(false)}
      className="notification-entree pointer-events-auto relative overflow-hidden rounded-xl border border-[var(--filet)] bg-[var(--surface)] px-3.5 py-3 shadow-lg"
    >
      {children}
      <button
        type="button"
        onClick={onFermer}
        aria-label="Fermer"
        className="absolute right-2 top-2 flex size-6 items-center justify-center rounded-full text-[var(--encre-faible)] hover:bg-[var(--surface-creuse)] hover:text-[var(--encre)]"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="size-3" aria-hidden>
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
      <span aria-hidden className="absolute inset-x-3.5 bottom-0 h-0.5 overflow-hidden rounded-full bg-[var(--filet)]">
        <span
          className={`notification-delai block h-full bg-marque-500 ${enPause ? "notification-delai-pause" : ""}`}
          style={{ "--delai": `${DELAI_MS}ms` } as CSSProperties}
        />
      </span>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { ongletActif, pastille, type ActionRapide } from "@/lib/navigation-mobile";

import { ouvrirTiroir } from "./barre-laterale";
import { useCompteurs } from "./compteurs";

/**
 * Barre d'onglets du téléphone, en bas de l'écran, à portée du pouce :
 * Accueil, Validations, « + », Messagerie, Menu. Masquée dès `lg`, où la
 * barre latérale prend le relais.
 *
 * Un onglet dont la session n'ouvre pas le module ne s'affiche pas ; le « + »
 * n'apparaît que s'il a au moins une action à proposer. « Menu » ouvre le
 * tiroir de navigation, le même que le bouton ☰ de l'en-tête.
 *
 * Sous les onglets, tout en bas de l'écran, la signature de la plateforme sur
 * son bandeau bleu nuit : au-dessus, le « + » qui déborde la recouvrait. C'est
 * le bandeau, et non les onglets, qui absorbe la zone de gestes du téléphone.
 */
export function BarreOnglets({
  validations,
  messagerie,
  actions,
  signature,
  className = "",
}: {
  /** La session décide au moins une catégorie de validations. */
  validations: boolean;
  /** La session ouvre la messagerie. */
  messagerie: boolean;
  /** Les actions du « + », déjà filtrées (`actionsRapides`). */
  actions: ActionRapide[];
  /** `<SignatureMaria bandeau />`, rendue par le serveur : elle lit les réglages de l'installation. */
  signature: React.ReactNode;
  className?: string;
}) {
  const chemin = usePathname();
  const actif = ongletActif(chemin);
  const { messages } = useCompteurs();
  const [feuille, setFeuille] = useState(false);

  return (
    <>
      <nav
        aria-label="Navigation principale"
        className={`z-40 shrink-0 border-t border-[var(--filet)] bg-[var(--surface)] shadow-[0_-6px_20px_rgb(15_34_54/0.06)] lg:hidden print:hidden ${className}`}
      >
        <ul className="flex h-16 items-stretch justify-around px-1">
          <Onglet href="/accueil" libelle="Accueil" actif={actif === "accueil"} icone={<IconeAccueil />} />
          {validations && <Onglet href="/validations" libelle="Validations" actif={actif === "validations"} icone={<IconeValidations />} />}
          {actions.length > 0 && (
            <li className="flex flex-1 justify-center">
              <button
                type="button"
                onClick={() => setFeuille(true)}
                aria-label="Nouveau"
                aria-haspopup="dialog"
                className="-mt-4 flex size-14 items-center justify-center rounded-full border-4 border-[var(--fond)] bg-or text-marque-700 shadow-[0_6px_16px_rgb(15_34_54/0.18)] active:scale-95"
              >
                <svg viewBox="0 0 24 24" aria-hidden className="size-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
            </li>
          )}
          {messagerie && <Onglet href="/messagerie" libelle="Messagerie" actif={actif === "messagerie"} icone={<IconeMessagerie />} pastille={pastille(messages)} />}
          <li className="flex flex-1">
            <button type="button" onClick={ouvrirTiroir} className={CLASSE_ONGLET + " text-[var(--encre-douce)]"}>
              <IconeMenu />
              Menu
            </button>
          </li>
        </ul>
        <div className="bg-nuit pb-[calc(0.375rem+env(safe-area-inset-bottom))] pt-1.5">{signature}</div>
      </nav>
      {feuille && <FeuilleActions actions={actions} fermer={() => setFeuille(false)} />}
    </>
  );
}

const CLASSE_ONGLET = "flex w-full flex-col items-center justify-center gap-0.5 text-[11px] active:bg-[var(--surface-creuse)]";

function Onglet({ href, libelle, actif, icone, pastille }: { href: string; libelle: string; actif: boolean; icone: React.ReactNode; pastille?: string | null }) {
  return (
    <li className="flex flex-1">
      <Link
        href={href}
        aria-current={actif ? "page" : undefined}
        className={`${CLASSE_ONGLET} ${actif ? "font-semibold text-marque-600" : "text-[var(--encre-douce)]"}`}
      >
        <span className="relative">
          {icone}
          {pastille && (
            <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger-500 px-1 text-[10px] font-bold text-white">
              {pastille}
            </span>
          )}
        </span>
        {libelle}
      </Link>
    </li>
  );
}

/** La feuille du « + », montée du bas de l'écran. */
function FeuilleActions({ actions, fermer }: { actions: ActionRapide[]; fermer: () => void }) {
  const premier = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    premier.current?.focus();
    const echap = (e: KeyboardEvent) => e.key === "Escape" && fermer();
    document.addEventListener("keydown", echap);
    return () => document.removeEventListener("keydown", echap);
  }, [fermer]);

  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Nouveau">
      <button type="button" aria-label="Fermer" onClick={fermer} className="absolute inset-0 bg-black/40" />
      <div className="absolute inset-x-0 bottom-0 rounded-t-3xl bg-[var(--surface)] px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 shadow-xl">
        <span aria-hidden className="mx-auto mb-3 block h-1 w-10 rounded-full bg-[var(--filet)]" />
        <h2 className="px-1 pb-2 text-base font-bold">Nouveau</h2>
        <ul className="divide-y divide-[var(--filet)]">
          {actions.map((a, i) => (
            <li key={a.href + a.libelle}>
              <Link ref={i === 0 ? premier : undefined} href={a.href} onClick={fermer} className="flex min-h-14 items-center gap-3 rounded-xl px-1 py-2 active:bg-[var(--surface-creuse)]">
                <span aria-hidden className="size-2 shrink-0 rounded-full bg-or" />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{a.libelle}</span>
                  <span className="block text-xs text-[var(--encre-douce)]">{a.detail}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function IconeAccueil() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
    </svg>
  );
}
function IconeValidations() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 11l3 3 8-8" />
      <path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />
    </svg>
  );
}
function IconeMessagerie() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}
function IconeMenu() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-[22px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

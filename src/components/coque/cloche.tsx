"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { ListeNotifications } from "@/components/communication/liste-notifications";
import { ToastsNotifications } from "@/components/communication/toasts-notifications";
import { etatCloche, marquerNotificationsLues, type NotificationVue } from "@/modules/communication/actions";
import { nouvellesAnnoncees } from "@/modules/communication/presentation-notifications";
import { valeurBadge } from "@/lib/installation";
import { debloquerSon, jouerSon, sonDuReleve } from "@/lib/son-notification";
import { ReglagesSon } from "@/components/communication/reglages-son";
import { publierCompteurs } from "./compteurs";
import { afficherBadge } from "./installation";
import { fuseauEntreprise } from "@/lib/reglages";

/** Toutes les 30 secondes onglet visible ; rien quand il est caché ou l'écran verrouillé. */
const PAS_MS = 30_000;

function ecranVerrouille(): boolean {
  try {
    return localStorage.getItem("maria-verrou") === "1";
  } catch {
    return false;
  }
}

/** Au plus trois toasts à la fois ; au-delà, un seul les résume. */
const TOASTS_MAX = 3;

type Onglet = "non_lues" | "toutes";

/**
 * Cloche des notifications : ce qui attend la personne connectée — une tâche
 * attribuée, une dépense à approuver, un bon de caisse.
 *
 * Le panneau range par jour et empile par module ; une notification arrivée
 * pendant que l'onglet est ouvert s'annonce aussi par un toast.
 */
export function Cloche() {
  const [nonLues, setNonLues] = useState(0);
  const [dernieres, setDernieres] = useState<NotificationVue[]>([]);
  const [messages, setMessages] = useState<number | null>(null);
  const [fuseau, setFuseau] = useState(fuseauEntreprise());
  const [maintenant, setMaintenant] = useState(() => new Date().toISOString());
  const [ouvert, setOuvert] = useState(false);
  const [onglet, setOnglet] = useState<Onglet>("non_lues");
  const [toasts, setToasts] = useState<NotificationVue[]>([]);
  /** Les notifications déjà vues par cet onglet ; nul avant le premier relevé. */
  const connues = useRef<Set<string> | null>(null);
  /** Messages non lus au relevé précédent ; nul avant le premier. */
  const messagesConnus = useRef<number | null>(null);
  const panneau = useRef<HTMLDivElement>(null);
  const routeur = useRouter();

  const rafraichir = useCallback(async () => {
    if (document.visibilityState !== "visible" || ecranVerrouille()) return;
    try {
      const etat = await etatCloche();
      const nouvelles = nouvellesAnnoncees(etat.dernieres, connues.current);
      connues.current = new Set([...(connues.current ?? []), ...etat.dernieres.map((n) => n.id)]);
      const genre = sonDuReleve(
        nouvelles.map((n) => n.categorie),
        messagesConnus.current,
        etat.messages,
      );
      messagesConnus.current = etat.messages;
      if (genre) jouerSon(genre);
      setNonLues(etat.nonLues);
      setDernieres(etat.dernieres);
      setMessages(etat.messages);
      setFuseau(etat.fuseau);
      setMaintenant(new Date().toISOString());
      if (nouvelles.length > 0) setToasts((t) => [...nouvelles, ...t].slice(0, 20));
    } catch {
      // Réseau coupé : la cloche garde son dernier état, elle réessaiera.
    }
  }, []);

  // Application installée : le même compte sur son icône (barre des tâches,
  // Dock, écran d'accueil), suivi aussi quand on marque lu depuis le panneau.
  useEffect(() => {
    afficherBadge(valeurBadge(nonLues, messages));
    // La barre d'onglets du téléphone reprend le compte des messages.
    publierCompteurs({ nonLues, messages });
  }, [nonLues, messages]);

  // Les navigateurs ne jouent un son qu'après un premier clic ou une touche sur la page.
  useEffect(() => debloquerSon(), []);

  useEffect(() => {
    // Premier relevé au montage, puis à intervalle régulier et au retour sur l'onglet.
    const premier = window.setTimeout(() => void rafraichir(), 0);
    const minuterie = window.setInterval(() => void rafraichir(), PAS_MS);
    const surVisibilite = () => void rafraichir();
    document.addEventListener("visibilitychange", surVisibilite);
    return () => {
      window.clearTimeout(premier);
      window.clearInterval(minuterie);
      document.removeEventListener("visibilitychange", surVisibilite);
    };
  }, [rafraichir]);

  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e: MouseEvent) => {
      if (panneau.current && !panneau.current.contains(e.target as Node)) setOuvert(false);
    };
    const echap = (e: KeyboardEvent) => e.key === "Escape" && setOuvert(false);
    document.addEventListener("mousedown", dehors);
    document.addEventListener("keydown", echap);
    return () => {
      document.removeEventListener("mousedown", dehors);
      document.removeEventListener("keydown", echap);
    };
  }, [ouvert]);

  /** Marque lue côté écran tout de suite, en base sans attendre. */
  function marquerLue(n: NotificationVue) {
    setToasts((t) => t.filter((x) => x.id !== n.id));
    if (n.lue) return;
    setNonLues((v) => Math.max(0, v - 1));
    setDernieres((l) => l.map((x) => (x.id === n.id ? { ...x, lue: true } : x)));
    void marquerNotificationsLues([n.id]);
  }

  function ouvrir(n: NotificationVue) {
    setOuvert(false);
    marquerLue(n);
  }

  function ouvrirToast(n: NotificationVue) {
    marquerLue(n);
    if (n.lien) routeur.push(n.lien);
  }

  async function toutLire() {
    setNonLues(0);
    setToasts([]);
    setDernieres((l) => l.map((x) => ({ ...x, lue: true })));
    await marquerNotificationsLues();
  }

  const visibles = onglet === "non_lues" ? dernieres.filter((n) => !n.lue) : dernieres;
  const toastsAffiches = toasts.length > TOASTS_MAX ? [] : toasts;

  return (
    <div ref={panneau} className="relative flex items-center gap-1">
      {messages !== null && (
        <Link
          href="/messagerie"
          aria-label={messages > 0 ? `${messages} message${messages > 1 ? "s" : ""} non lu${messages > 1 ? "s" : ""}` : "Messagerie"}
          className="relative flex size-9 items-center justify-center rounded-lg text-[var(--encre-douce)] hover:bg-[var(--surface-creuse)] hover:text-[var(--encre)]"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden>
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          {messages > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-marque-500 px-1 text-[10px] font-bold text-white">
              {messages > 99 ? "99+" : messages}
            </span>
          )}
        </Link>
      )}
      <button
        type="button"
        onClick={() => {
          if (!ouvert) setOnglet(nonLues > 0 ? "non_lues" : "toutes");
          setOuvert(!ouvert);
          void rafraichir();
        }}
        aria-label={nonLues > 0 ? `${nonLues} notification${nonLues > 1 ? "s" : ""} non lue${nonLues > 1 ? "s" : ""}` : "Notifications"}
        aria-expanded={ouvert}
        className="relative flex size-9 items-center justify-center rounded-lg text-[var(--encre-douce)] hover:bg-[var(--surface-creuse)] hover:text-[var(--encre)]"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden>
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {nonLues > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger-500 px-1 text-[10px] font-bold text-white">
            {nonLues > 99 ? "99+" : nonLues}
          </span>
        )}
      </button>

      {/*
        Sur téléphone, le panneau est fixé à la fenêtre, d'un bord à l'autre
        sous la barre : accroché à la cloche, qui n'est pas au bord droit
        (l'avatar la suit), il débordait de l'écran par la gauche.
        À partir de `sm`, il redevient un menu déroulant sous la cloche.
      */}
      {ouvert && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-2 top-16 z-50 flex max-h-[calc(100dvh-5rem)] flex-col sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:max-h-[min(40rem,calc(100dvh-5rem))] sm:w-[25rem] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-xl"
        >
          <div className="flex items-center justify-between px-4 pb-2 pt-4">
            <span className="text-lg font-semibold">Notifications</span>
            <button
              type="button"
              onClick={() => setOuvert(false)}
              aria-label="Fermer"
              className="flex size-8 items-center justify-center rounded-full border border-[var(--filet)] text-[var(--encre-douce)] hover:bg-[var(--surface-creuse)] hover:text-[var(--encre)]"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="size-3.5" aria-hidden>
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3">
            {(
              [
                ["non_lues", nonLues > 0 ? `Non lues · ${nonLues > 99 ? "99+" : nonLues}` : "Non lues"],
                ["toutes", "Toutes"],
              ] as const
            ).map(([cle, libelle]) => (
              <button
                key={cle}
                type="button"
                onClick={() => setOnglet(cle)}
                aria-pressed={onglet === cle}
                className={`chiffres whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium ${
                  onglet === cle
                    ? "border-marque-600 bg-marque-600 text-white"
                    : "border-[var(--filet)] text-[var(--encre-douce)] hover:bg-[var(--surface-creuse)]"
                }`}
              >
                {libelle}
              </button>
            ))}
            {nonLues > 0 && (
              <button type="button" onClick={() => void toutLire()} className="ml-auto whitespace-nowrap text-xs font-medium text-marque-600 hover:underline">
                Tout marquer comme lu
              </button>
            )}
          </div>
          <ReglagesSon />
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
            {visibles.length === 0 ? (
              <p className="px-3 py-8 text-center text-sm text-[var(--encre-faible)]">
                {onglet === "non_lues" && dernieres.length > 0 ? "Tout est lu." : "Rien de nouveau."}
              </p>
            ) : (
              <ListeNotifications notifications={visibles} fuseau={fuseau} maintenant={maintenant} onOuvrir={ouvrir} compact />
            )}
          </div>
          <Link
            href="/notifications"
            onClick={() => setOuvert(false)}
            className="block border-t border-[var(--filet)] px-3 py-2.5 text-center text-xs font-medium text-[var(--encre-douce)] hover:bg-[var(--surface-creuse)]"
          >
            Toutes les notifications
          </Link>
        </div>
      )}

      <ToastsNotifications
        toasts={toastsAffiches}
        resume={toasts.length > TOASTS_MAX ? toasts.length : 0}
        fuseau={fuseau}
        maintenant={maintenant}
        onOuvrir={ouvrirToast}
        onFermer={(id) => setToasts((t) => t.filter((x) => x.id !== id))}
        onOuvrirResume={() => {
          setToasts([]);
          setOnglet("non_lues");
          setOuvert(true);
        }}
        onFermerResume={() => setToasts([])}
      />
    </div>
  );
}

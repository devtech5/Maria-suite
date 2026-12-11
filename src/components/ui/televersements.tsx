"use client";

import { useEffect, useSyncExternalStore } from "react";

import { enMo, refusTailleFichier, TAILLE_MAX_FICHIER } from "@/lib/taille-fichiers";
import { EN_TETE_NOM, empreinteFichier, PREFIXE_JETON, ROUTE_TELEVERSEMENTS, substituerJetons } from "@/lib/televersements-commun";

/**
 * Envoi des fichiers AVANT leur formulaire, avec une barre de progression
 * (`src/lib/televersements-commun.ts` pour le principe).
 *
 * Trois façons d'en profiter :
 *   · `ChoixFichiers` le fait de lui-même ;
 *   · un `<input type="file">` ordinaire porte `data-televersement` : ses
 *     fichiers partent dès qu'ils sont choisis, et le formulaire envoie
 *     leurs jetons à leur place ;
 *   · un formulaire construit à la main appelle `versJeton(fichier)`.
 * Dans les trois cas, l'action serveur commence par `resoudreTeleversements`.
 *
 * Un envoi qui échoue ne bloque rien : le fichier repart avec le formulaire,
 * comme avant, sans progression.
 */

export type EtatEnvoi = {
  cle: string;
  nom: string;
  taille: number;
  envoye: number;
  /** « attente » : derrière un autre fichier, les envois partent un par un. */
  etat: "attente" | "envoi" | "fini" | "echec";
  message?: string;
};

const envois = new Map<string, EtatEnvoi>();
const promesses = new Map<string, Promise<string | null>>();
const jetons = new Map<string, string>();
const abonnes = new Set<() => void>();
let instantane: EtatEnvoi[] = [];
const VIDE: EtatEnvoi[] = [];

function publier() {
  instantane = [...envois.values()];
  abonnes.forEach((a) => a());
}

function mettreAJour(cle: string, changement: Partial<EtatEnvoi>) {
  const avant = envois.get(cle);
  if (!avant) return;
  envois.set(cle, { ...avant, ...changement });
  publier();
}

function oublier(cle: string) {
  if (envois.delete(cle)) publier();
}

/** Signale dans le panneau un fichier refusé avant tout envoi. */
function signalerRefus(fichier: File, message: string) {
  const cle = empreinteFichier(fichier);
  envois.set(cle, { cle, nom: fichier.name, taille: fichier.size, envoye: 0, etat: "echec", message });
  publier();
}

function lireMessage(xhr: XMLHttpRequest): string | null {
  try {
    const corps = JSON.parse(xhr.responseText) as { message?: unknown };
    return typeof corps.message === "string" ? corps.message : null;
  } catch {
    return null;
  }
}

/**
 * Plafond d'un envoi. Aucun délai « sans progression » : sur iPad, WebKit
 * signale mal la progression et suspend la page quand on change
 * d'application ; une telle veille coupait des envois qui avançaient, et le
 * fichier repartait en entier avec le formulaire.
 */
const DUREE_MAX_ENVOI_MS = 15 * 60_000;

/**
 * Les fichiers partent un par un, dans l'ordre du choix : sur une connexion
 * lente, cinq envois simultanés avancent chacun au cinquième de la vitesse,
 * et le premier fichier n'est prêt qu'avec le dernier.
 */
let file: Promise<unknown> = Promise.resolve();

/**
 * Envoie le fichier et rend son jeton, ou `null` si l'envoi a échoué (le
 * fichier partira alors avec son formulaire). Un même fichier ne part qu'une fois.
 */
export function televerser(fichier: File, max: number = TAILLE_MAX_FICHIER): Promise<string | null> {
  const cle = empreinteFichier(fichier);
  const deja = promesses.get(cle);
  if (deja) return deja;

  const tropLourd = refusTailleFichier(fichier.name, fichier.size, max);
  if (tropLourd) {
    // Le serveur le refuserait : inutile de l'envoyer, l'action dira pourquoi.
    signalerRefus(fichier, tropLourd);
    return Promise.resolve(null);
  }

  envois.set(cle, { cle, nom: fichier.name, taille: fichier.size, envoye: 0, etat: "attente" });
  publier();

  const promesse = file.then(() => envoyer(fichier, cle));
  file = promesse;
  promesses.set(cle, promesse);
  return promesse;
}

function envoyer(fichier: File, cle: string): Promise<string | null> {
  return new Promise<string | null>((resoudre) => {
    const echec = (message: string) => {
      promesses.delete(cle);
      mettreAJour(cle, { etat: "echec", message });
      resoudre(null);
    };
    mettreAJour(cle, { etat: "envoi" });
    const xhr = new XMLHttpRequest();
    xhr.open("POST", ROUTE_TELEVERSEMENTS);
    xhr.timeout = DUREE_MAX_ENVOI_MS;
    xhr.setRequestHeader(EN_TETE_NOM, encodeURIComponent(fichier.name));
    xhr.setRequestHeader("Content-Type", fichier.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => mettreAJour(cle, { envoye: e.loaded });
    xhr.onload = () => {
      let jeton: string | null = null;
      if (xhr.status === 200) {
        try {
          const corps = JSON.parse(xhr.responseText) as { jeton?: unknown };
          if (typeof corps.jeton === "string") jeton = corps.jeton;
        } catch {
          jeton = null;
        }
      }
      if (!jeton) return echec(lireMessage(xhr) ?? "Envoi refusé : le fichier partira avec le formulaire.");
      jetons.set(cle, jeton);
      mettreAJour(cle, { etat: "fini", envoye: fichier.size });
      window.setTimeout(() => oublier(cle), 2500);
      resoudre(jeton);
    };
    xhr.onerror = () => echec("Connexion interrompue : le fichier partira avec le formulaire.");
    xhr.onabort = () => echec("Envoi interrompu : le fichier partira avec le formulaire.");
    xhr.ontimeout = () => echec("Envoi trop long : le fichier partira avec le formulaire.");
    xhr.send(fichier);
  });
}

/**
 * Pour un formulaire construit à la main : la valeur à poser dans le champ —
 * le jeton une fois le fichier envoyé, le fichier lui-même si l'envoi a échoué.
 */
export async function versJeton(fichier: File): Promise<string | File> {
  const jeton = await televerser(fichier);
  return jeton ? `${PREFIXE_JETON}${jeton}` : fichier;
}

/** Les envois en cours, pour un écran qui affiche sa propre progression. */
export function useEnvois(): EtatEnvoi[] {
  return useSyncExternalStore(
    (rappel) => {
      abonnes.add(rappel);
      return () => abonnes.delete(rappel);
    },
    () => instantane,
    () => VIDE,
  );
}

/** Où en est l'envoi de ce fichier : de 0 à 100, ou `null` s'il ne part pas. */
export function pourcentage(e: EtatEnvoi | undefined): number | null {
  if (!e) return null;
  if (e.etat === "fini") return 100;
  return e.taille > 0 ? Math.min(99, Math.floor((e.envoye * 100) / e.taille)) : 0;
}

const SELECTEUR = 'input[type="file"][data-televersement]';

/**
 * Le panneau des envois, et les écouteurs qui branchent les champs
 * `data-televersement` de toute l'application. Monté une fois, à la racine.
 */
export function PanneauTeleversements() {
  const liste = useEnvois();

  useEffect(() => {
    // Un fichier choisi part aussitôt. `ChoixFichiers` (« gere ») réduit
    // d'abord ses photos : il envoie lui-même la version réduite.
    function surChoix(e: Event) {
      const champ = e.target;
      if (!(champ instanceof HTMLInputElement) || !champ.matches(SELECTEUR)) return;
      if (champ.dataset.televersement === "gere") return;
      for (const f of Array.from(champ.files ?? [])) void televerser(f);
    }

    // Tant qu'un fichier du formulaire est en route, le formulaire attend ;
    // il repart seul une fois tous les envois terminés.
    function surSoumission(e: SubmitEvent) {
      const formulaire = e.target;
      if (!(formulaire instanceof HTMLFormElement)) return;
      const enRoute = Array.from(formulaire.querySelectorAll<HTMLInputElement>(SELECTEUR))
        .flatMap((champ) => Array.from(champ.files ?? []))
        .map((f) => empreinteFichier(f))
        .filter((cle) => promesses.has(cle) && !jetons.has(cle))
        .map((cle) => promesses.get(cle)!);
      if (enRoute.length === 0) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const bouton = e.submitter instanceof HTMLElement ? e.submitter : null;
      void Promise.all(enRoute).then(() => {
        if (!formulaire.isConnected) return;
        if (bouton && bouton.isConnected) formulaire.requestSubmit(bouton);
        else formulaire.requestSubmit();
      });
    }

    // Au moment où le formulaire est lu, chaque fichier déjà envoyé est
    // remplacé par son jeton : la requête ne porte plus que des jetons.
    function surLecture(e: Event) {
      const formulaire = e.target;
      const donnees = (e as FormDataEvent).formData;
      if (!(formulaire instanceof HTMLFormElement) || !donnees) return;
      const champs = new Set(
        Array.from(formulaire.querySelectorAll<HTMLInputElement>(SELECTEUR))
          .map((c) => c.name)
          .filter(Boolean),
      );
      if (champs.size === 0) return;
      const entrees = substituerJetons([...donnees.entries()], champs, (v) =>
        v instanceof File && v.size > 0 ? (jetons.get(empreinteFichier(v)) ?? null) : null,
      );
      for (const champ of champs) donnees.delete(champ);
      for (const [cle, valeur] of entrees) if (champs.has(cle)) donnees.append(cle, valeur);
    }

    window.addEventListener("change", surChoix, { capture: true });
    // Fenêtre, phase de capture : avant React, qui écoute sur le document.
    window.addEventListener("submit", surSoumission, { capture: true });
    window.addEventListener("formdata", surLecture, { capture: true });
    return () => {
      window.removeEventListener("change", surChoix, { capture: true });
      window.removeEventListener("submit", surSoumission, { capture: true });
      window.removeEventListener("formdata", surLecture, { capture: true });
    };
  }, []);

  if (liste.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[150] w-[min(22rem,calc(100vw-2rem))] space-y-2 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-3 shadow-xl print:hidden"
    >
      <p className="text-xs font-semibold text-[var(--encre-douce)]">
        {liste.some((e) => e.etat === "envoi" || e.etat === "attente") ? "Envoi des fichiers…" : "Envoi des fichiers"}
      </p>
      <ul className="space-y-2">
        {liste.map((e) => (
          <LigneEnvoi key={e.cle} envoi={e} />
        ))}
      </ul>
    </div>
  );
}

function LigneEnvoi({ envoi }: { envoi: EtatEnvoi }) {
  const pc = pourcentage(envoi) ?? 0;
  return (
    <li className="text-xs">
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 truncate font-medium" title={envoi.nom}>
          {envoi.nom}
        </span>
        {envoi.etat === "echec" ? (
          <button type="button" onClick={() => oublier(envoi.cle)} className="shrink-0 text-[var(--encre-faible)] hover:underline">
            Fermer
          </button>
        ) : (
          <span className="chiffres shrink-0 text-[var(--encre-faible)]">
            {envoi.etat === "fini" ? "Envoyé" : envoi.etat === "attente" ? "En attente" : `${pc} %`}
          </span>
        )}
      </div>
      {envoi.etat === "echec" ? (
        <p className="mt-0.5 text-danger-600">{envoi.message}</p>
      ) : (
        <>
          <BarreProgression pourcentage={pc} fini={envoi.etat === "fini"} libelle={`Envoi de ${envoi.nom}`} />
          <p className="chiffres mt-0.5 text-[10px] text-[var(--encre-faible)]">
            {enMo(envoi.envoye)} sur {enMo(envoi.taille)}
          </p>
        </>
      )}
    </li>
  );
}

/** Barre de progression d'un envoi, de 0 à 100. */
export function BarreProgression({ pourcentage, fini = false, libelle }: { pourcentage: number; fini?: boolean; libelle: string }) {
  return (
    <div
      role="progressbar"
      aria-label={libelle}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pourcentage}
      className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--surface-creuse)]"
    >
      <div
        className={`h-full rounded-full transition-[width] duration-200 ${fini ? "bg-valide-500" : "bg-marque-500"}`}
        style={{ width: `${pourcentage}%` }}
      />
    </div>
  );
}

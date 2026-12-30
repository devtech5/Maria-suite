"use client";

import { useActionState, useState } from "react";

import { seConnecter, validerCode, type EtatConnexion } from "@/lib/auth/actions";
import { ChampMotDePasse } from "@/components/ui/mot-de-passe";
import { preparerConnexion } from "@/lib/hors-ligne/base-locale";
import { domainePrincipal } from "@/lib/reglages";

/** Saisie des écrans d'accès, aux couleurs de MARIA GROUP : l'or entoure, le bleu nuit trace. */
export const CLASSE_SAISIE =
  "h-touche w-full rounded-xl border border-[var(--filet)] bg-[var(--surface)] px-4 text-base outline-none transition-shadow focus:border-marque-600 focus:ring-4 focus:ring-or/30";

/**
 * Connexion par adresse e-mail et mot de passe.
 *
 * Deux champs sur un seul écran, et les attributs `autocomplete` qui laissent
 * le gestionnaire de mots de passe du téléphone faire son travail : un mot de
 * passe qu'on peut enregistrer est un mot de passe qu'on n'écrit pas sur un
 * papier collé à la caisse.
 */
export function FormulaireConnexion({ suite }: { suite?: string }) {
  // Une étape du code expirée ramène au mot de passe : le formulaire repart de zéro.
  const [essai, setEssai] = useState(0);
  return <Saisie key={essai} suite={suite} onRetour={() => setEssai((n) => n + 1)} />;
}

function Saisie({ suite, onRetour }: { suite?: string; onRetour: () => void }) {
  const [etat, action, enCours] = useActionState<EtatConnexion, FormData>(
    seConnecter,
    {},
  );

  if (etat.etape === "code") return <FormulaireCode suite={suite} onRetour={onRetour} />;

  return (
    <form
      action={action}
      // Le hors ligne se prépare avec le mot de passe tapé, sans jamais le
      // garder : il ouvre (ou crée) la clé des données de l'appareil, que la
      // coque confirmera une fois la session reconnue par le serveur.
      onSubmit={(e) => {
        const d = new FormData(e.currentTarget);
        void preparerConnexion(String(d.get("email") ?? ""), String(d.get("motDePasse") ?? ""));
      }}
      className="flex flex-col gap-4"
    >
      {/* La page demandée avant la connexion ; l'action ne suit qu'un chemin interne. */}
      {suite && <input type="hidden" name="suite" value={suite} />}
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Adresse e-mail</span>
        <input
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          required
          defaultValue={etat.email}
          placeholder={`prenom.nom@${domainePrincipal()}`}
          className={CLASSE_SAISIE}
        />
      </label>

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Mot de passe</span>
        <ChampMotDePasse
          name="motDePasse"
          autoComplete="current-password"
          required
          className={CLASSE_SAISIE}
        />
      </label>

      {etat.erreur && (
        <p
          role="alert"
          className="rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-600"
        >
          {etat.erreur}
        </p>
      )}

      <button
        type="submit"
        disabled={enCours}
        className="sans-selection mt-2 h-touche w-full rounded-xl bg-marque-600 text-base font-bold text-white ring-1 ring-or/40 transition-colors hover:bg-marque-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-or/50 disabled:opacity-50"
      >
        {enCours ? "Un instant…" : "Se connecter"}
      </button>
    </form>
  );
}

/** Seconde étape, pour qui a choisi la double vérification. */
function FormulaireCode({ suite, onRetour }: { suite?: string; onRetour: () => void }) {
  const [etat, action, enCours] = useActionState<EtatConnexion, FormData>(validerCode, { etape: "code" });
  if (etat.etape !== "code") {
    return (
      <div className="flex flex-col gap-4">
        <p role="alert" className="rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-600">
          {etat.erreur}
        </p>
        <button type="button" onClick={onRetour} className="h-touche w-full rounded-xl bg-marque-600 text-base font-bold text-white">
          Revenir à la connexion
        </button>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      {suite && <input type="hidden" name="suite" value={suite} />}
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Code de vérification</span>
        <input name="code" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} autoFocus required maxLength={16} className={`${CLASSE_SAISIE} chiffres tracking-widest`} />
        <span className="mt-1.5 block text-sm text-[var(--encre-douce)]">Les six chiffres affichés par l&apos;application de votre téléphone. Sans téléphone, tapez un code de secours.</span>
      </label>
      {etat.erreur && (
        <p role="alert" className="rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-600">
          {etat.erreur}
        </p>
      )}
      <button type="submit" disabled={enCours} className="sans-selection h-touche w-full rounded-xl bg-marque-600 text-base font-bold text-white hover:bg-marque-700 disabled:opacity-50">
        {enCours ? "Un instant…" : "Valider"}
      </button>
    </form>
  );
}

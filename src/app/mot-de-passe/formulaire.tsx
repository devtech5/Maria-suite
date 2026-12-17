"use client";

import { useActionState, useEffect } from "react";

import { changerMotDePasse, type EtatMotDePasse } from "@/lib/auth/actions";
import { LONGUEUR_MIN_MOT_DE_PASSE } from "@/lib/auth/identifiants";

import { CLASSE_SAISIE } from "../connexion/formulaire";
import { ChampMotDePasse } from "@/components/ui/mot-de-passe";
import { appliquerChangement, preparerChangement, preparerConnexion } from "@/lib/hors-ligne/base-locale";

export function FormulaireMotDePasse({ provisoire, email }: { provisoire: boolean; email: string | null }) {
  const [etat, action, enCours] = useActionState<EtatMotDePasse, FormData>(
    changerMotDePasse,
    {},
  );

  // Changement accepté : la clé des données hors ligne suit le nouveau mot de passe.
  useEffect(() => {
    if (etat.change) void appliquerChangement();
  }, [etat]);

  return (
    <form
      action={action}
      onSubmit={(e) => {
        const d = new FormData(e.currentTarget);
        const nouveau = String(d.get("nouveau") ?? "");
        // Provisoire : rien n'est encore installé, le coffre naît du mot de
        // passe définitif (confirmé à l'arrivée dans l'application). Sinon,
        // la clé existante est ré-enveloppée.
        if (provisoire) void preparerConnexion(email ?? "", nouveau);
        else void preparerChangement(String(d.get("actuel") ?? ""), nouveau);
      }}
      className="flex flex-col gap-4"
    >
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">
          {provisoire ? "Mot de passe provisoire" : "Mot de passe actuel"}
        </span>
        <ChampMotDePasse
          name="actuel"
          autoComplete="current-password"
          autoFocus
          required
          className={CLASSE_SAISIE}
        />
      </label>

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Nouveau mot de passe</span>
        <ChampMotDePasse
          name="nouveau"
          autoComplete="new-password"
          required
          minLength={LONGUEUR_MIN_MOT_DE_PASSE}
          className={CLASSE_SAISIE}
        />
        <span className="mt-1.5 block text-xs text-[var(--encre-faible)]">
          Au moins {LONGUEUR_MIN_MOT_DE_PASSE} caractères.
        </span>
      </label>

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Confirmez</span>
        <ChampMotDePasse
          name="confirmation"
          autoComplete="new-password"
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

      {etat.change && (
        <p role="status" className="rounded-lg bg-valide-50 px-3 py-2.5 text-sm font-medium text-valide-600">
          Mot de passe changé.
        </p>
      )}

      <button
        type="submit"
        disabled={enCours}
        className="sans-selection h-touche w-full rounded-xl bg-marque-600 text-base font-bold text-white hover:bg-marque-700 disabled:opacity-50"
      >
        {enCours ? "Un instant…" : "Enregistrer"}
      </button>
    </form>
  );
}

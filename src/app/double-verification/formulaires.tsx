"use client";

import { useActionState, type ReactNode } from "react";

import { ChampMotDePasse } from "@/components/ui/mot-de-passe";
import { activerDouble, commencerDouble, retirerDouble, type EtatDouble } from "@/lib/auth/actions";

import { CLASSE_SAISIE } from "../connexion/formulaire";

const BOUTON = "sans-selection h-touche w-full rounded-xl bg-marque-600 text-base font-bold text-white hover:bg-marque-700 disabled:opacity-50";

function Erreur({ texte }: { texte?: string }) {
  if (!texte) return null;
  return (
    <p role="alert" className="rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-600">
      {texte}
    </p>
  );
}

const MotDePasse = () => (
  <label className="block">
    <span className="mb-1.5 block text-sm font-medium">Votre mot de passe</span>
    <ChampMotDePasse name="motDePasse" autoComplete="current-password" required className={CLASSE_SAISIE} />
  </label>
);

const Code = ({ libelle }: { libelle: string }) => (
  <label className="block">
    <span className="mb-1.5 block text-sm font-medium">{libelle}</span>
    <input name="code" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} required maxLength={16} className={`${CLASSE_SAISIE} chiffres tracking-widest`} />
  </label>
);

export function Demarrage() {
  const [etat, action, enCours] = useActionState<EtatDouble, FormData>(commencerDouble, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <MotDePasse />
      <Erreur texte={etat.erreur} />
      <button type="submit" disabled={enCours} className={BOUTON}>
        Commencer
      </button>
    </form>
  );
}

export function Activation({ children }: { children: ReactNode }) {
  const [etat, action, enCours] = useActionState<EtatDouble, FormData>(activerDouble, {});
  if (etat.codes) {
    return (
      <div className="space-y-4">
        <p role="status" className="rounded-lg bg-valide-50 px-3 py-2.5 text-sm font-medium text-valide-600">
          Double vérification active. Vos autres appareils devront se reconnecter.
        </p>
        <p className="text-sm">Gardez ces codes de secours hors du téléphone. Chacun ouvre votre compte une seule fois si vous le perdez. Ils ne se réaffichent plus.</p>
        <ul className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--filet)] p-4 font-mono text-sm">
          {etat.codes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <button type="button" onClick={() => window.print()} className="h-touche w-full rounded-xl border border-[var(--filet)] text-base font-semibold hover:bg-[var(--surface-creuse)]">
          Imprimer
        </button>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      {children}
      <Code libelle="Code affiché par le téléphone" />
      <Erreur texte={etat.erreur} />
      <button type="submit" disabled={enCours} className={BOUTON}>
        Activer
      </button>
    </form>
  );
}

export function Retrait() {
  const [etat, action, enCours] = useActionState<EtatDouble, FormData>(retirerDouble, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-sm">Pour changer de téléphone, retirez-la ici, puis recommencez avec le nouveau.</p>
      <MotDePasse />
      <Code libelle="Code du téléphone, ou code de secours" />
      <Erreur texte={etat.erreur} />
      <button type="submit" disabled={enCours} className="sans-selection h-touche w-full rounded-xl border border-[var(--filet)] text-base font-bold text-danger-600 hover:bg-danger-50 disabled:opacity-50">
        Retirer la double vérification
      </button>
    </form>
  );
}

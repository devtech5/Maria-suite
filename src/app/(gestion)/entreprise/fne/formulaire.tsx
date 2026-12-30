"use client";

import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP, Pastille } from "@/components/ui/primitives";
import { reglerFne } from "@/modules/fne/actions";
import { REGIMES, type RegimeFne } from "@/modules/fne/regles";

interface Saisie {
  actif: boolean;
  environnement: "test" | "production";
  adresseProduction: string;
  cleTest: string;
  cleProduction: string;
  etablissement: string;
  pointDeVente: string;
  regime: RegimeFne;
}

const ETAPES = [
  "Inscrire l'entreprise sur la plateforme d'essai de la DGI.",
  "Copier la clé depuis « Paramétrage » de l'espace FNE, et la coller ici.",
  "Certifier quelques factures d'essai, puis envoyer les spécimens à la DGI.",
  "Après validation, la DGI remet l'adresse et la clé de production.",
];

export function FormulaireFne({ initial, cles }: { initial: Saisie; cles: { test: boolean; production: boolean } }) {
  const op = useOperation();
  const [v, setV] = useState(initial);
  const production = v.environnement === "production";
  const cleEnPlace = production ? cles.production : cles.test;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          op.lancer(async () => {
            const r = await reglerFne(v);
            if (r.ok) setV((x) => ({ ...x, cleTest: "", cleProduction: "" }));
            return r;
          });
        }}
        className="space-y-5 self-start rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 sm:p-6"
      >
        <label className="flex min-h-11 items-start gap-3">
          <input type="checkbox" checked={v.actif} onChange={(e) => setV({ ...v, actif: e.target.checked })} className="mt-0.5 size-5 accent-[var(--color-marque-600)]" />
          <span>
            <span className="block text-sm font-medium">Proposer la certification des factures</span>
            <span className="block text-sm text-[var(--encre-douce)]">Un bouton apparaît sur chaque facture émise. Rien ne part sans un clic, et une facture s&apos;émet toujours sans certification.</span>
          </span>
        </label>
        <Champ libelle="Plateforme de la DGI" precision={production ? "Les factures certifiées ici ont une valeur fiscale." : "Sans valeur fiscale. Cette plateforme n'est pas chiffrée : n'y envoyez que des factures d'essai, jamais un vrai client."}>
          <select value={v.environnement} onChange={(e) => setV({ ...v, environnement: e.target.value === "production" ? "production" : "test" })} className={CLASSE_CHAMP}>
            <option value="test">Essai</option>
            <option value="production">Production</option>
          </select>
        </Champ>
        {production && (
          <Champ libelle="Adresse de production" precision="Remise par la DGI après validation.">
            <input type="url" required={v.actif} value={v.adresseProduction} onChange={(e) => setV({ ...v, adresseProduction: e.target.value })} placeholder="https://" className={CLASSE_CHAMP} />
          </Champ>
        )}
        <Champ libelle={production ? "Clé de production" : "Clé d'essai"} precision={cleEnPlace ? "Une clé est enregistrée. Laissez vide pour la garder." : "Elle est chiffrée à l'enregistrement et ne se réaffiche plus."}>
          <input
            type="password"
            autoComplete="off"
            required={v.actif && !cleEnPlace}
            value={production ? v.cleProduction : v.cleTest}
            onChange={(e) => setV(production ? { ...v, cleProduction: e.target.value } : { ...v, cleTest: e.target.value })}
            className={CLASSE_CHAMP}
          />
        </Champ>
        <Champ libelle="Établissement" precision="Écrit exactement comme dans l'espace FNE.">
          <input required={v.actif} maxLength={120} value={v.etablissement} onChange={(e) => setV({ ...v, etablissement: e.target.value })} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Point de vente" precision="Écrit exactement comme dans l'espace FNE.">
          <input required={v.actif} maxLength={120} value={v.pointDeVente} onChange={(e) => setV({ ...v, pointDeVente: e.target.value })} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Régime d'imposition" precision="Seuls les régimes réels facturent la TVA.">
          <select value={v.regime} onChange={(e) => setV({ ...v, regime: e.target.value as RegimeFne })} className={CLASSE_CHAMP}>
            {Object.entries(REGIMES).map(([code, nom]) => (
              <option key={code} value={code}>
                {nom}
              </option>
            ))}
          </select>
        </Champ>
        <Retour resultat={op.resultat} />
        <button type="submit" disabled={op.enCours} className="h-cible w-full rounded-lg bg-marque-600 px-5 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto">
          {op.enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
      </form>

      <section aria-labelledby="etapes-fne" className="self-start rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id="etapes-fne" className="text-base font-semibold">
            Obtenir l&apos;accord de la DGI
          </h2>
          <Pastille ton={initial.actif ? (initial.environnement === "production" ? "valide" : "alerte") : "neutre"}>
            {initial.actif ? (initial.environnement === "production" ? "En production" : "En essai") : "Éteinte"}
          </Pastille>
        </div>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
          {ETAPES.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-[var(--encre-douce)]">Contact de la DGI : support.fne@dgi.gouv.ci. Chaque certification consomme un sticker acheté auprès de la DGI.</p>
        <p className="mt-3 text-sm text-[var(--encre-douce)]">Une facture certifiée ne se supprime plus : elle se corrige par un avoir, certifié à son tour.</p>
      </section>
    </div>
  );
}

"use client";

import { useState } from "react";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { Pastille } from "@/components/ui/primitives";
import { dateLocale } from "@/lib/reglages";
import { dateDeVersion, versionPlusRecente } from "@/lib/version";
import { ajouterClient, basculerClient } from "@/modules/support/actions";
import type { ClientVue } from "@/modules/support/donnees";

const QUAND = dateLocale({ dateStyle: "medium", timeStyle: "short" });
const quandVersion = (v: string | null) => {
  const d = dateDeVersion(v);
  return d ? QUAND.format(d) : "inconnue";
};

export function ClientsRelies({ clients, version, adresse, relier }: { clients: ClientVue[]; version: string; adresse: string; relier: boolean }) {
  const op = useOperation();
  const [nouvelle, setNouvelle] = useState<{ nom: string; cle: string } | null>(null);
  const ajouter = async () => {
    const nom = await saisir({ titre: "Relier un client", libelle: "Nom du client", minimum: 2, maximum: 80, action: "Créer sa clé" });
    if (nom) op.lancer(() => ajouterClient(nom), (r) => "cle" in r && r.cle && setNouvelle({ nom, cle: r.cle }));
  };
  return (
    <section className="mb-6 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--filet)] px-4 py-3">
        <h2 className="font-semibold">Clients reliés</h2>
        {relier && (
          <button type="button" onClick={ajouter} disabled={op.enCours} className="h-cible rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
            Relier un client
          </button>
        )}
      </header>
      {nouvelle && (
        <div className="border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-4 py-3 text-sm">
          <p className="font-semibold">Clé de {nouvelle.nom}, affichée une seule fois</p>
          <p className="mt-1">Dans Dokploy, ajoutez ces deux lignes aux variables de son installation, puis redéployez-la.</p>
          <pre className="mt-2 overflow-x-auto rounded-lg border border-[var(--filet)] bg-[var(--surface)] p-3 text-xs" translate="no">{`SUPPORT_URL=${adresse}\nSUPPORT_CLE=${nouvelle.cle}`}</pre>
        </div>
      )}
      {!nouvelle && op.resultat && (
        <div className="px-4 pb-3">
          <Retour resultat={op.resultat} />
        </div>
      )}
      {clients.length === 0 ? (
        <p className="px-4 py-4 text-sm text-[var(--encre-douce)]">Aucun client relié. Une fois relié, un client vous envoie ses retours et la version qu&apos;il utilise, et reçoit vos réponses.</p>
      ) : (
        <ul className="divide-y divide-[var(--filet)]">
          {clients.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1 basis-60">
                <p className="font-medium" translate="no">
                  {c.nom}
                </p>
                <p className="text-sm text-[var(--encre-douce)]">{c.vueLe ? `Version du ${quandVersion(c.version)} · dernier contact le ${QUAND.format(c.vueLe)}` : "Pas encore connecté"}</p>
              </div>
              {c.miseAJourDemandeeLe ? (
                <Pastille ton="alerte">Mise à jour demandée</Pastille>
              ) : c.version && versionPlusRecente(version, c.version) ? (
                <Pastille ton="marque">Version plus ancienne</Pastille>
              ) : null}
              {!c.actif && <Pastille ton="danger">Liaison coupée</Pastille>}
              {relier && (
                <div className="actions-ligne flex">
                  <button
                    type="button"
                    disabled={op.enCours}
                    onClick={async () => {
                      setNouvelle(null);
                      if (!c.actif || (await confirmer(`Couper la liaison avec ${c.nom} ? Ses retours n'arriveront plus.`, { action: "Couper", danger: true }))) op.lancer(() => basculerClient(c.id, !c.actif));
                    }}
                    className="h-9 rounded-lg border border-[var(--filet)] px-3 text-sm font-semibold hover:bg-[var(--surface-creuse)]"
                  >
                    {c.actif ? "Couper" : "Rétablir"}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

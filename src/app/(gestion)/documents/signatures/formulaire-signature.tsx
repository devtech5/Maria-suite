"use client";

import { useActionState, useState } from "react";

import { Fenetre } from "@/components/ui/fenetre";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { preparerDemande } from "@/modules/documents/signatures/actions";

export interface OptionDocument {
  id: string;
  nom: string;
}

/** Première étape : le document. Les signataires et leurs zones se posent ensuite, dans l'éditeur. */
export function FormulaireSignature({ documents }: { documents: OptionDocument[] }) {
  const [ouvert, setOuvert] = useState(false);
  const [source, setSource] = useState<"fichier" | "bibliotheque">("fichier");
  const [etat, action, enCours] = useActionState<{ erreur?: string }, FormData>(preparerDemande, {});

  return (
    <>
      <button type="button" onClick={() => setOuvert(true)} className="h-cible rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white hover:bg-marque-700">
        Faire signer un document
      </button>
      <Fenetre ouverte={ouvert} titre="Quel document faire signer ?" sousTitre="Vous choisirez ensuite qui signe, dans quel ordre et à quel endroit." onFermer={() => setOuvert(false)}>
        <form action={action} className="space-y-4 px-5 py-4">
          {documents.length > 0 && (
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-creuse)] p-1">
              {(["fichier", "bibliotheque"] as const).map((s) => (
                <label key={s} className={`cursor-pointer rounded-md px-3 py-2 text-center text-sm font-semibold has-focus-visible:outline-2 ${source === s ? "bg-[var(--surface)] shadow-sm" : "text-[var(--encre-douce)]"}`}>
                  <input type="radio" name="source" value={s} checked={source === s} onChange={() => setSource(s)} className="sr-only" />
                  {s === "fichier" ? "Joindre un fichier" : "Dans la bibliothèque"}
                </label>
              ))}
            </div>
          )}
          {source === "fichier" ? (
            <>
              <Champ libelle="Fichier" precision="PDF, ou photo d'un document (JPEG, PNG). 15 Mo au plus. Depuis Word : « Enregistrer sous », PDF.">
                <input name="fichier" type="file" required data-televersement accept=".pdf,.jpg,.jpeg,.png" className="w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--surface-creuse)] file:px-3 file:py-2 file:text-sm file:font-semibold" />
              </Champ>
              <Champ libelle="Nom du document (facultatif)" precision="À défaut, le nom du fichier. Les signataires le lisent.">
                <input name="nom" maxLength={200} placeholder="Contrat de prestation, chantier de Bingerville" className={CLASSE_CHAMP} />
              </Champ>
            </>
          ) : (
            <Champ libelle="Document" precision="Seuls les PDF et les images de la bibliothèque se signent.">
              <select name="documentId" className={CLASSE_CHAMP}>
                {documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nom}
                  </option>
                ))}
              </select>
            </Champ>
          )}
          {etat.erreur && (
            <p role="alert" className="rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-600">
              {etat.erreur}
            </p>
          )}
          <div className="flex justify-end">
            <button type="submit" disabled={enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
              {enCours ? "Ouverture…" : "Continuer"}
            </button>
          </div>
        </form>
      </Fenetre>
    </>
  );
}

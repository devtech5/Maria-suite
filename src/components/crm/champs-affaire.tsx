"use client";

import { useState } from "react";

import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { nomDevise, symboleCourt } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie } from "@/lib/saisie-montant";
import { ETAPES_OUVERTES, LIBELLE_ETAPE, PROBABILITE_ETAPE, type Etape } from "@/modules/crm/regles";

export interface OptionsAffaire {
  clients: { id: string; code: string; nom: string }[];
  prospects: { id: string; nom: string }[];
  /** Nul : la session n'attribue pas les affaires, elles sont à elle. */
  commerciaux: { id: string; nom: string }[] | null;
  devis: { id: string; numero: string | null; clientId: string; clientNom: string; totalTtc: number }[];
}

export interface ValeursAffaire {
  titre: string;
  tiersId: string | null;
  prospectId: string | null;
  commercialId: string | null;
  montant: number;
  etape: Etape;
  probabilite: number;
  dateCloturePrevue: string | null;
  devisId: string | null;
  notes: string | null;
}

/**
 * Champs d'une affaire. Le client, ou à défaut le prospect pas encore
 * client ; le devis se choisit parmi ceux du client retenu.
 */
export function ChampsAffaire({ options, valeurs, aujourdhui }: { options: OptionsAffaire; valeurs?: ValeursAffaire; aujourdhui: string }) {
  const [pour, setPour] = useState<"client" | "prospect">(valeurs?.prospectId && !valeurs.tiersId ? "prospect" : "client");
  const [client, setClient] = useState(valeurs?.tiersId ?? "");
  const [etape, setEtape] = useState<Etape>(valeurs?.etape ?? "decouverte");
  const devis = options.devis.filter((d) => d.clientId === client);
  const modification = Boolean(valeurs);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Champ libelle="Titre">
          <input name="titre" required minLength={3} defaultValue={valeurs?.titre} placeholder="Équipement informatique du siège" className={CLASSE_CHAMP} />
        </Champ>
      </div>

      {options.prospects.length > 0 && !modification && (
        <div className="sm:col-span-2 flex gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" checked={pour === "client"} onChange={() => setPour("client")} className="accent-marque-600" />
            Un client
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={pour === "prospect"} onChange={() => setPour("prospect")} className="accent-marque-600" />
            Un prospect, pas encore client
          </label>
        </div>
      )}

      {pour === "client" ? (
        <Champ libelle="Client">
          <select name="tiersId" required value={client} onChange={(e) => setClient(e.target.value)} className={CLASSE_CHAMP}>
            <option value="">Choisir…</option>
            {options.clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.nom}
              </option>
            ))}
          </select>
        </Champ>
      ) : (
        <Champ libelle="Prospect" precision="À sa conversion, l'affaire passe sur sa fiche client.">
          <select name="prospectId" required defaultValue={valeurs?.prospectId ?? ""} className={CLASSE_CHAMP}>
            <option value="">Choisir…</option>
            {options.prospects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom}
              </option>
            ))}
          </select>
        </Champ>
      )}

      {options.commerciaux && (
        <Champ libelle="Commercial">
          <select name="commercialId" defaultValue={valeurs?.commercialId ?? ""} className={CLASSE_CHAMP}>
            <option value="">Non attribuée</option>
            {options.commerciaux.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </Champ>
      )}

      <Champ libelle="Montant espéré" precision={`En ${nomDevise()}.`}>
        <input name="montant" inputMode={clavierMontant()} required defaultValue={valeurs ? montantEnSaisie(valeurs.montant) : ""} placeholder="2 500 000" className={`${CLASSE_CHAMP} chiffres`} />
      </Champ>

      {!modification && (
        <Champ libelle="Étape">
          <select name="etape" value={etape} onChange={(e) => setEtape(e.target.value as Etape)} className={CLASSE_CHAMP}>
            {ETAPES_OUVERTES.map((e) => (
              <option key={e} value={e}>
                {LIBELLE_ETAPE[e]}
              </option>
            ))}
          </select>
        </Champ>
      )}

      <Champ libelle="Probabilité (%)" precision={`Vide : ${PROBABILITE_ETAPE[etape]} %, celle de l'étape.`}>
        <input
          key={etape}
          name="probabilite"
          inputMode="numeric"
          defaultValue={valeurs ? String(valeurs.probabilite) : ""}
          placeholder={String(PROBABILITE_ETAPE[etape])}
          className={`${CLASSE_CHAMP} chiffres`}
        />
      </Champ>

      <Champ libelle="Signature prévue le">
        <input name="dateCloturePrevue" type="date" defaultValue={valeurs?.dateCloturePrevue ?? ""} min={modification ? undefined : aujourdhui} className={CLASSE_CHAMP} />
      </Champ>

      {pour === "client" && (
        <Champ libelle="Devis remis" precision={client ? (devis.length ? "Facultatif." : "Aucun devis émis pour ce client.") : "Choisissez d'abord le client."}>
          <select name="devisId" defaultValue={valeurs?.devisId ?? ""} disabled={devis.length === 0} className={CLASSE_CHAMP}>
            <option value="">Aucun</option>
            {devis.map((d) => (
              <option key={d.id} value={d.id}>
                {d.numero} · {fmt(d.totalTtc)} {symboleCourt()}
              </option>
            ))}
          </select>
        </Champ>
      )}

      <div className="sm:col-span-2">
        <Champ libelle="Notes">
          <textarea name="notes" rows={2} defaultValue={valeurs?.notes ?? ""} className={`${CLASSE_CHAMP} h-auto py-2`} />
        </Champ>
      </div>
    </div>
  );
}

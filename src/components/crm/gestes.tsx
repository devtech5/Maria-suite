"use client";

import { useState, type ReactNode } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { Retour, useOperation, type Resultat } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { ChampsAction } from "@/components/prospection/champs";
import { annulerSuivi, noterEchange, planifierSuivi, poserEtiquettes, realiserSuivi } from "@/modules/crm/actions";
import { CANAUX, LIBELLE_CANAL } from "@/modules/prospection/regles";

export const SECONDAIRE =
  "h-9 rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 text-xs font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";
const PRINCIPAL = "h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50";

/** Un geste de la relation client, saisi dans une modale centrée comme tout formulaire. */
export function Geste({
  libelle,
  titre,
  bouton,
  action,
  classe = SECONDAIRE,
  children,
}: {
  libelle: string;
  titre?: string;
  bouton: string;
  action: (d: FormData) => Promise<Resultat>;
  classe?: string;
  children: ReactNode;
}) {
  const [ouvert, setOuvert] = useState(false);
  const op = useOperation();
  return (
    <>
      <span className="inline-flex items-center gap-2">
        <button type="button" onClick={() => setOuvert(true)} className={classe}>
          {libelle}
        </button>
        {op.resultat?.ok && <span className="text-xs text-valide-600">{op.resultat.message}</span>}
      </span>
      <Fenetre ouverte={ouvert} titre={titre ?? libelle} onFermer={() => setOuvert(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            op.lancer(() => action(d), () => setOuvert(false));
          }}
          className="space-y-3 px-5 py-4"
        >
          {children}
          {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOuvert(false)} className={SECONDAIRE}>
              Fermer
            </button>
            <button type="submit" disabled={op.enCours} className={PRINCIPAL}>
              {op.enCours ? "Enregistrement…" : bouton}
            </button>
          </div>
        </form>
      </Fenetre>
    </>
  );
}

interface AffaireOption {
  id: string;
  numero: string;
  titre: string;
}

function ChoixAffaire({ affaires }: { affaires: AffaireOption[] }) {
  if (affaires.length === 0) return null;
  return (
    <Champ libelle="Affaire concernée" precision="Facultatif.">
      <select name="affaireId" defaultValue="" className={CLASSE_CHAMP}>
        <option value="">Aucune en particulier</option>
        {affaires.map((a) => (
          <option key={a.id} value={a.id}>
            {a.numero} · {a.titre}
          </option>
        ))}
      </select>
    </Champ>
  );
}

/** Un échange qui a eu lieu : visite, appel… avec ce qui s'est dit. */
export function NoterEchange({ tiersId, nom, aujourdhui, affaires }: { tiersId: string; nom: string; aujourdhui: string; affaires: AffaireOption[] }) {
  return (
    <Geste libelle="Noter un échange" titre={`Échange avec ${nom}`} bouton="Enregistrer" action={(d) => noterEchange(tiersId, d)}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Champ libelle="Date">
          <input name="dateEchange" type="date" required defaultValue={aujourdhui} max={aujourdhui} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Heure" precision="Facultative.">
          <input name="heure" type="time" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Canal">
          <select name="canal" defaultValue="appel" className={CLASSE_CHAMP}>
            {CANAUX.map((c) => (
              <option key={c} value={c}>
                {LIBELLE_CANAL[c]}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Objet">
          <input name="objet" required placeholder="Point sur la livraison, relance du devis…" className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <Champ libelle="Compte rendu">
        <textarea name="compteRendu" required rows={3} placeholder="Ce qui a été dit, ce qui est convenu." className={`${CLASSE_CHAMP} h-auto py-2`} />
      </Champ>
      <ChoixAffaire affaires={affaires} />
    </Geste>
  );
}

/** Un suivi à faire : le jour venu, son responsable reçoit un rappel dans la cloche. */
export function PlanifierSuivi({
  tiersId,
  nom,
  aujourdhui,
  affaires,
  membres,
}: {
  tiersId: string;
  nom: string;
  aujourdhui: string;
  affaires: AffaireOption[];
  membres: { userId: string; nom: string }[];
}) {
  return (
    <Geste libelle="Planifier un suivi" titre={`Suivi de ${nom}`} bouton="Planifier" action={(d) => planifierSuivi(tiersId, d)}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Champ libelle="Date">
          <input name="dateEchange" type="date" required defaultValue={aujourdhui} min={aujourdhui} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Heure" precision="Facultative.">
          <input name="heure" type="time" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Canal">
          <select name="canal" defaultValue="appel" className={CLASSE_CHAMP}>
            {CANAUX.map((c) => (
              <option key={c} value={c}>
                {LIBELLE_CANAL[c]}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Objet">
          <input name="objet" required placeholder="Relancer le devis, prendre des nouvelles…" className={CLASSE_CHAMP} />
        </Champ>
      </div>
      {membres.length > 1 && (
        <Champ libelle="Qui le fait" precision="Il reçoit le rappel le jour venu. Vide : vous.">
          <select name="responsableUserId" defaultValue="" className={CLASSE_CHAMP}>
            <option value="">Moi</option>
            {membres.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.nom}
              </option>
            ))}
          </select>
        </Champ>
      )}
      <ChoixAffaire affaires={affaires} />
    </Geste>
  );
}

export function CompteRenduSuivi({ echangeId, aujourdhui }: { echangeId: string; aujourdhui: string }) {
  const [suite, setSuite] = useState(false);
  return (
    <Geste libelle="Fait" titre="Compte rendu du suivi" bouton="Enregistrer" action={(d) => realiserSuivi(echangeId, d)}>
      <Champ libelle="Compte rendu">
        <textarea name="compteRendu" required rows={3} placeholder="Ce qui a été dit, ce qui est convenu." className={`${CLASSE_CHAMP} h-auto py-2`} />
      </Champ>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={suite} onChange={(e) => setSuite(e.target.checked)} className="size-4 accent-marque-600" />
        Planifier le suivi suivant
      </label>
      {suite && <ChampsAction aujourdhui={aujourdhui} prefixe="suite" />}
    </Geste>
  );
}

export function AnnulerSuivi({ echangeId }: { echangeId: string }) {
  const op = useOperation();
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={op.enCours}
        onClick={async () => (await confirmer("Annuler ce suivi ?")) && op.lancer(() => annulerSuivi(echangeId))}
        className="text-xs font-semibold text-[var(--encre-faible)] hover:text-danger-600 hover:underline"
      >
        Annuler
      </button>
      {op.resultat && !op.resultat.ok && <span className="text-xs text-danger-600">{op.resultat.message}</span>}
    </span>
  );
}

/** Étiquettes du client, saisies d'un trait et séparées par des virgules. */
export function ModifierEtiquettes({ tiersId, etiquettes, connues }: { tiersId: string; etiquettes: string[]; connues: string[] }) {
  const liste = `etiquettes-connues-${tiersId}`;
  return (
    <Geste libelle={etiquettes.length ? "Modifier" : "Ajouter des étiquettes"} titre="Étiquettes du client" bouton="Enregistrer" action={(d) => poserEtiquettes(tiersId, d)} classe="text-xs font-semibold text-marque-600 hover:underline">
      <Champ libelle="Étiquettes" precision="Séparées par des virgules : VIP, Mutuelle santé, Plateau… Dix au plus.">
        <input name="etiquettes" defaultValue={etiquettes.join(", ")} list={liste} className={CLASSE_CHAMP} />
      </Champ>
      {connues.length > 0 && (
        <>
          <datalist id={liste}>
            {connues.map((e) => (
              <option key={e} value={e} />
            ))}
          </datalist>
          <p className="text-xs text-[var(--encre-faible)]">Déjà utilisées : {connues.join(", ")}</p>
        </>
      )}
    </Geste>
  );
}

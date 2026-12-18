"use client";

import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP, CLASSE_CHAMP_COMPACT } from "@/components/ui/primitives";
import { modifierInformationsTiers } from "@/modules/tiers/actions";
import { CHAMPS_PAR_NATURE, PREFIXE_INFO, lignesInformations, type ChampInformation } from "@/modules/tiers/informations";
import { LIBELLE_NATURE_TIERS, type NatureTiers } from "@/modules/tiers/natures";

/** Une entrée du formulaire pour un champ propre au type. */
function Entree({ champ, valeur, compact = false }: { champ: ChampInformation; valeur?: string; compact?: boolean }) {
  const classe = `${compact ? `${CLASSE_CHAMP_COMPACT} h-9 w-full` : CLASSE_CHAMP} ${champ.chiffres ? "chiffres" : ""}`;
  const nom = `${PREFIXE_INFO}${champ.cle}`;
  if (champ.choix) {
    return (
      <select name={nom} defaultValue={valeur ?? ""} className={classe}>
        <option value="">—</option>
        {champ.choix.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    );
  }
  return <input name={nom} type={champ.type === "date" ? "date" : "text"} defaultValue={valeur ?? ""} placeholder={champ.exemple} className={classe} />;
}

/**
 * Les champs propres au type de partenaire, dans le formulaire de création.
 * Rendus dans la même grille que les champs communs.
 */
export function ChampsInformations({ nature }: { nature: NatureTiers }) {
  return (
    <>
      {CHAMPS_PAR_NATURE[nature].map((champ) => (
        <Champ key={`${nature}-${champ.cle}`} libelle={champ.libelle} precision={champ.precision}>
          <Entree champ={champ} />
        </Champ>
      ))}
    </>
  );
}

/**
 * Sur la fiche : les informations du type, et de quoi les compléter. Les
 * fiches créées avant le choix du type s'affichent avec des tirets.
 */
export function InformationsTiers({
  id,
  nature,
  informations,
  modifiable,
}: {
  id: string;
  nature: NatureTiers;
  informations: Record<string, string>;
  modifiable: boolean;
}) {
  const op = useOperation();
  const [edition, setEdition] = useState(false);
  const lignes = lignesInformations(nature, informations);
  const vide = lignes.every((l) => !l.valeur);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-[var(--encre-faible)]">Informations — {LIBELLE_NATURE_TIERS[nature]}</h3>
        {modifiable && !edition && (
          <button type="button" onClick={() => setEdition(true)} className="text-xs font-semibold text-marque-600 hover:underline">
            {vide ? "Compléter" : "Modifier"}
          </button>
        )}
      </div>

      {!edition && (
        <dl className="space-y-1.5 text-sm">
          {lignes.map(({ champ, valeur }) => (
            <div key={champ.cle} className="flex justify-between gap-3">
              <dt className="text-[var(--encre-faible)]">{champ.libelle}</dt>
              <dd className={`text-right ${champ.chiffres ? "chiffres" : ""}`}>{valeur || "—"}</dd>
            </div>
          ))}
        </dl>
      )}

      {edition && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const donnees = new FormData(e.currentTarget);
            donnees.set("id", id);
            op.lancer(
              () => modifierInformationsTiers(donnees),
              () => setEdition(false),
            );
          }}
          className="space-y-2 rounded-lg border border-[var(--filet)] bg-[var(--surface-creuse)] p-3 text-xs"
        >
          {CHAMPS_PAR_NATURE[nature].map((champ) => (
            <label key={champ.cle} className="block">
              <span className="mb-1 block font-medium">{champ.libelle}</span>
              <Entree champ={champ} valeur={informations[champ.cle]} compact />
            </label>
          ))}
          <div className="flex justify-end gap-3 pt-1">
            <button type="button" onClick={() => setEdition(false)} className="text-[var(--encre-faible)] hover:underline">
              Fermer
            </button>
            <button type="submit" disabled={op.enCours} className="h-8 rounded-lg bg-marque-600 px-3 font-semibold text-white disabled:opacity-50">
              {op.enCours ? "…" : "Enregistrer"}
            </button>
          </div>
        </form>
      )}
      {op.resultat && !op.resultat.ok && (
        <div className="mt-2">
          <Retour resultat={op.resultat} />
        </div>
      )}
    </div>
  );
}

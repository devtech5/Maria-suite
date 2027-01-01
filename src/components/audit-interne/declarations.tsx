"use client";

import { saisir } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { declarerPoint } from "@/modules/audit-interne/actions";
import { REPONSES, type EtatPoint, type Reponse } from "@/modules/audit-interne/regles";

import { BOUTON } from "./justification";

export function ReponsesPoint({ point, titre, etat }: { point: string; titre: string; etat: EtatPoint }) {
  const op = useOperation();
  const repondre = async (reponse: Reponse) => {
    const libelle = { conforme: "Sur quoi vous vous appuyez (facultatif)", non_conforme: "Ce qui ne va pas", sans_objet: "Pourquoi l'entreprise n'est pas concernée" }[reponse];
    const precision = await saisir({ titre: REPONSES[reponse], detail: titre, libelle, minimum: reponse === "conforme" ? 0 : 3, maximum: 1000, action: "Enregistrer" });
    if (precision !== null) op.lancer(() => declarerPoint(point, reponse, precision));
  };
  return (
    <div className="print:hidden">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(REPONSES) as Reponse[]).map((r) => (
          <button key={r} type="button" disabled={op.enCours} aria-pressed={etat === r} onClick={() => repondre(r)} className={etat === r ? "h-8 rounded-lg bg-marque-600 px-2.5 text-xs font-semibold text-white disabled:opacity-50" : BOUTON}>
            {REPONSES[r]}
          </button>
        ))}
      </div>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </div>
  );
}

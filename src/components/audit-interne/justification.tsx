"use client";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { justifier, retirerJustification } from "@/modules/audit-interne/actions";

export const BOUTON = "h-8 rounded-lg border border-[var(--filet)] px-2.5 text-xs font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";

export function BoutonJustifier({ controle, cible, libelle }: { controle: string; cible: string; libelle: string }) {
  const op = useOperation();
  const demander = async () => {
    const motif = await saisir({
      titre: "Justifier cet élément",
      detail: `${libelle}. Il quitte la liste, et son explication figure au rapport avec votre nom.`,
      libelle: "Pourquoi il est normal",
      minimum: 10,
      maximum: 1000,
      action: "Justifier",
    });
    if (motif) op.lancer(() => justifier(controle, cible, motif));
  };
  return (
    <>
      <button type="button" disabled={op.enCours} onClick={demander} className={BOUTON}>
        Justifier
      </button>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </>
  );
}

export function BoutonRetirerJustification({ controle, cible }: { controle: string; cible: string }) {
  const op = useOperation();
  return (
    <div className="print:hidden">
      <button type="button" disabled={op.enCours} onClick={async () => (await confirmer("Retirer cette justification ? L'élément redevient à corriger.")) && op.lancer(() => retirerJustification(controle, cible))} className={BOUTON}>
        Retirer
      </button>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </div>
  );
}

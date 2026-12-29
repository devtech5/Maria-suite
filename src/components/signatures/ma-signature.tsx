"use client";

import { confirmer } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { oublierMaSignature } from "@/modules/documents/signatures/actions";

import { Marque } from "./marque";

/** La signature gardée par ce compte : la voir, l'effacer. Elle se remplace en en dessinant une autre au moment de signer. */
export function MaSignature({ signature }: { signature: string }) {
  const op = useOperation();
  return (
    <section className="mt-8 max-w-md rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4">
      <h2 className="text-sm font-bold">Ma signature gardée</h2>
      <p className="mt-1 text-xs text-[var(--encre-faible)]">Proposée quand vous signez. Vous seul la voyez ; pour la changer, dessinez-en une autre au moment de signer.</p>
      <div className="mt-3 h-28 rounded-lg border border-[var(--filet)] bg-white p-3">
        <Marque mode="dessinee" valeur={signature} />
      </div>
      <button
        type="button"
        disabled={op.enCours}
        onClick={async () => {
          if (await confirmer("Effacer votre signature gardée ? Celles déjà apposées restent sur leurs documents.")) op.lancer(oublierMaSignature);
        }}
        className="mt-3 text-sm font-semibold text-danger-600 hover:underline"
      >
        Effacer
      </button>
      <Retour resultat={op.resultat} />
    </section>
  );
}

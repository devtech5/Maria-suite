"use client";

import { useRouter } from "next/navigation";

import { Retour, useOperation } from "@/components/ui/operations";
import { convertirDevis } from "@/modules/facturation/actions";

/**
 * Facturer un devis depuis la fiche du projet : la facture est préparée en
 * brouillon (lignes du devis), à relire puis émettre dans « Devis et factures ».
 */
export function ConvertirDevisProjet({ devisId, numero }: { devisId: string; numero: string }) {
  const op = useOperation();
  const routeur = useRouter();
  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        disabled={op.enCours}
        onClick={() =>
          op.lancer(
            async () => {
              const r = await convertirDevis(devisId);
              return r.ok ? { ok: true, message: r.message ?? "Facture préparée." } : r;
            },
            () => routeur.push("/commercial/factures"),
          )
        }
        className="text-xs font-semibold text-marque-600 hover:underline disabled:opacity-50"
        title={`Préparer la facture du devis ${numero}`}
      >
        {op.enCours ? "Préparation…" : "Facturer ce devis"}
      </button>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </span>
  );
}

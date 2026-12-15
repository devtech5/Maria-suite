import "server-only";

import { contrepasser, ecritureDeductionsSituation } from "@/lib/comptabilite/ecritures";
import type { Transaction } from "@/lib/sequences";
import { enregistrerEcritureDans } from "@/modules/comptabilite/enregistrement";

import type { PieceCommerciale } from "./schema";

/**
 * À l'annulation d'une facture de situation par son avoir : les déductions
 * sont contrepassées, datées du jour (pièce `FAC-…-DED-A`). Le 411 de la facture
 * retombe alors à zéro avec l'avoir, et la situation peut se refacturer.
 */
export async function contrepasserDeductionsDans(
  tx: Transaction,
  organizationId: string,
  userId: string,
  piece: Pick<PieceCommerciale, "id" | "numero" | "datePiece" | "clientNom" | "retenueGarantie" | "avanceImputee">,
  compteAuxiliaire: string,
): Promise<void> {
  if (piece.retenueGarantie + piece.avanceImputee === 0 || !piece.numero) return;
  const origine = ecritureDeductionsSituation({
    numero: piece.numero,
    date: piece.datePiece,
    client: piece.clientNom,
    compteAuxiliaire,
    retenue: piece.retenueGarantie,
    avance: piece.avanceImputee,
  });
  const date = new Date().toISOString().slice(0, 10);
  await enregistrerEcritureDans(tx, contrepasser(origine, `${piece.numero}-DED-A`, `Annulation des déductions de ${piece.numero}`, date), {
    organizationId,
    userId,
    origine: "avoir",
    pieceId: piece.id,
    exercice: date.slice(0, 4),
    dateIso: date,
  });
}


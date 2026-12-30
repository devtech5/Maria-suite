"use client";

import { BoutonApercu } from "@/components/ui/apercu";
import { ouvrirPieceConsultant } from "@/modules/consultants/actions";

export function OuvrirPiece({ id, titre, nomFichier }: { id: string; titre: string; nomFichier: string }) {
  return (
    <BoutonApercu piece={{ titre, nomFichier, signer: () => ouvrirPieceConsultant(id) }} className="text-left font-medium text-marque-600 hover:underline">
      <span translate="no">{titre}</span>
    </BoutonApercu>
  );
}

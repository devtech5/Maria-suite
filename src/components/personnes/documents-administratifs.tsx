import { Pastille, Tableau, Td, Th, type TonPastille } from "@/components/ui/primitives";
import { LIBELLES_ETAT_DOCUMENT, PIECES, type EtatDocument, type SuiviDocument } from "@/modules/personnes/pieces";

import { FormulairePiece } from "./dossier";

export const TON_DOCUMENT: Record<EtatDocument, TonPastille> = {
  a_fournir: "alerte",
  fourni: "valide",
  sans_peremption: "neutre",
  a_renouveler: "alerte",
  perime: "danger",
};

const date = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");

/** Pastille d'un document : son état, et les jours qui restent ou qui sont passés. */
export function EtatDocumentPastille({ d }: { d: SuiviDocument }) {
  const precision =
    d.etat === "a_renouveler" && d.jours !== null ? ` (${d.jours === 0 ? "aujourd'hui" : `${d.jours} j`})` : d.etat === "perime" && d.jours !== null ? ` (depuis ${-d.jours} j)` : "";
  return (
    <Pastille ton={TON_DOCUMENT[d.etat]}>
      {LIBELLES_ETAT_DOCUMENT[d.etat]}
      {precision}
    </Pastille>
  );
}

/**
 * Documents administratifs d'un collaborateur : casier judiciaire, certificat
 * de résidence, extrait de naissance, carte CMU. Chacun dit s'il est fourni,
 * sa date d'émission et de péremption ; qui tient les dossiers le fournit ou
 * le renouvelle d'un clic, avec ses dates.
 */
export function DocumentsAdministratifs({
  employeeId,
  suivi,
  peutGerer,
  depotActif,
}: {
  employeeId: string;
  suivi: SuiviDocument[];
  peutGerer: boolean;
  depotActif: boolean;
}) {
  return (
    <Tableau>
      <thead>
        <tr>
          <Th>Document</Th>
          <Th>État</Th>
          <Th>Émis le</Th>
          <Th>Périmé le</Th>
          {peutGerer && <Th aligne="droite"> </Th>}
        </tr>
      </thead>
      <tbody>
        {suivi.map((d) => (
          <tr key={d.nature}>
            <Td fort>{PIECES[d.nature].libelle}</Td>
            <Td>
              <EtatDocumentPastille d={d} />
            </Td>
            <Td chiffres>{date(d.emisLe)}</Td>
            <Td chiffres>{date(d.perimeLe)}</Td>
            {peutGerer && (
              <Td aligne="droite">
                <FormulairePiece
                  employeeId={employeeId}
                  depotActif={depotActif}
                  natureInitiale={d.nature}
                  libelle={d.etat === "a_fournir" ? "Fournir" : "Renouveler"}
                  secondaire
                />
              </Td>
            )}
          </tr>
        ))}
      </tbody>
    </Tableau>
  );
}

import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import type { IdentiteEntreprise } from "@/lib/identite";
import { dateLongue, texteAttestation } from "@/modules/personnes/attestations";
import type { AttestationTravail } from "@/modules/personnes/attestations-donnees";

/**
 * L'attestation de travail sur papier à en-tête : numéro, texte figé à la
 * délivrance, lieu et date, cadre de signature et cachet. Une attestation
 * annulée s'imprime barrée de la mention, pour qu'aucune copie ne circule
 * comme valable.
 */
export function DocumentAttestationTravail({ identite, attestation: a }: { identite: IdentiteEntreprise; attestation: AttestationTravail }) {
  const paragraphes = texteAttestation({ ...a, entreprise: identite.nom });

  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">Attestation de travail</p>
        <p className="text-[9pt]">
          N° <span className="font-semibold">{a.numero}</span>
        </p>
      </TitreDocument>

      {a.annuleLe && (
        <p className="mt-[6mm] border-2 border-red-700 px-[3mm] py-[2mm] text-center text-[10pt] font-bold uppercase text-red-700">
          Attestation annulée — {a.motifAnnulation}
        </p>
      )}

      <div className="mt-[14mm] space-y-[6mm] text-justify text-[11pt] leading-[1.7]">
        {paragraphes.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>

      <p className="mt-[12mm] text-right text-[11pt]">
        Fait à {identite.ville ?? "Abidjan"}, le {dateLongue(a.delivreeLe)}
      </p>

      <div className="mt-[8mm] ml-auto w-[80mm] text-center text-[10pt]">
        <p className="font-semibold">{a.signataireQualite}</p>
        <div className="mt-[3mm] h-[32mm] border border-dashed border-black/40" aria-label="Signature et cachet" />
        <p className="mt-[2mm] font-semibold">{a.signataireNom}</p>
      </div>
    </FeuilleA4>
  );
}

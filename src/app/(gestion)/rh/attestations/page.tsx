import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage, EtatVide, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { collaborateursAttestables, listerAttestations } from "@/modules/personnes/attestations-donnees";

import { AnnulerAttestation, FormulaireAttestation } from "./formulaires";

export const metadata: Metadata = { title: "Attestations de travail" };

const date = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Attestations de travail : les RH en délivrent une à un collaborateur en
 * poste, numérotée et imprimée sur papier à en-tête. Voir le registre suit
 * les droits du dossier ; délivrer et annuler, `personnes.dossier.gerer`.
 */
export default async function PageAttestations() {
  const session = await exigerEntreprise();
  const [consulter, gerer] = await Promise.all([peut("personnes.dossier.consulter"), peut("personnes.dossier.gerer")]);
  if (!consulter && !gerer) return <AccesRefuse droit="personnes.dossier.consulter" />;
  const [attestations, collaborateurs] = await Promise.all([listerAttestations(session.organizationId), gerer ? collaborateursAttestables(session.organizationId) : Promise.resolve([])]);

  return (
    <>
      <EnTetePage titre="Attestations de travail" sousTitre="Délivrées aux collaborateurs en poste, numérotées et imprimées sur papier à en-tête" />

      {gerer && <FormulaireAttestation collaborateurs={collaborateurs} signataireNom={session.nom} />}

      {attestations.length === 0 ? (
        <EtatVide titre="Aucune attestation délivrée" message={gerer ? "Choisissez un collaborateur ci-dessus : l'attestation reçoit son numéro et s'imprime aussitôt." : "Les RH délivrent les attestations depuis cet écran."} />
      ) : (
        <Tableau>
          <thead>
            <tr>
              <Th>Numéro</Th>
              <Th>Collaborateur</Th>
              <Th>Poste</Th>
              <Th>Délivrée le</Th>
              <Th>Signataire</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {attestations.map((a) => (
              <tr key={a.id} className={a.annuleLe ? "text-[var(--encre-faible)]" : undefined}>
                <Td fort>
                  <span className={`chiffres ${a.annuleLe ? "line-through" : ""}`}>{a.numero}</span>
                  {a.annuleLe && (
                    <span className="ml-2">
                      <Pastille ton="danger">Annulée</Pastille>
                    </span>
                  )}
                </Td>
                <Td>
                  <Link href={`/rh/salaries/${a.employeeId}`} className="hover:underline">
                    {a.nom}
                  </Link>
                  <span className="block text-xs text-[var(--encre-faible)]">{a.matricule}</span>
                </Td>
                <Td>{a.poste}</Td>
                <Td>
                  <span className="chiffres">{date(a.delivreeLe)}</span>
                </Td>
                <Td>
                  {a.signataireNom}
                  <span className="block text-xs text-[var(--encre-faible)]">{a.signataireQualite}</span>
                </Td>
                <Td>
                  <span className="flex flex-wrap items-center justify-end gap-3">
                    <Link href={`/imprimer/attestation-travail/${a.id}`} className="text-sm font-semibold text-marque-600 hover:underline">
                      Imprimer
                    </Link>
                    {gerer && !a.annuleLe && <AnnulerAttestation id={a.id} />}
                  </span>
                </Td>
              </tr>
            ))}
          </tbody>
        </Tableau>
      )}
    </>
  );
}

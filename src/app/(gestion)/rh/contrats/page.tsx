import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage, EtatVide, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { identiteEntreprise } from "@/lib/identite";
import { LIBELLE_MODELE, type ModeleContrat } from "@/modules/personnes/contrats";
import { collaborateursContractables, listerContrats } from "@/modules/personnes/contrats-donnees";
import { jourLocal } from "@/modules/presences/calcul";

import { FormulaireContrat, GestesContrat } from "./formulaires";
import { villeEntreprise } from "@/lib/reglages";

export const metadata: Metadata = { title: "Contrats de travail" };

const date = (iso: string) => iso.split("-").reverse().join("/");
const COURT: Record<ModeleContrat, string> = { cdi: "CDI", cdd: "CDD", stage: "Stage" };

/**
 * Contrats de travail : générés depuis le modèle ivoirien, avec les données
 * du collaborateur et de l'entreprise, numérotés et imprimés sur papier à
 * en-tête. Mêmes droits que les attestations : voir suit le dossier,
 * générer, marquer signé et annuler demandent `personnes.dossier.gerer`.
 */
export default async function PageContrats() {
  const session = await exigerEntreprise();
  const [consulter, gerer] = await Promise.all([peut("personnes.dossier.consulter"), peut("personnes.dossier.gerer")]);
  if (!consulter && !gerer) return <AccesRefuse droit="personnes.dossier.consulter" />;
  const [contrats, collaborateurs, identite] = await Promise.all([
    listerContrats(session.organizationId),
    gerer ? collaborateursContractables(session.organizationId) : Promise.resolve([]),
    identiteEntreprise(session.organizationId),
  ]);
  const aujourdhui = jourLocal(new Date());
  const aSigner = contrats.filter((c) => !c.annuleLe && !c.signeLe).length;

  return (
    <>
      <EnTetePage
        titre="Contrats de travail"
        sousTitre={contrats.length === 0 ? "Générés depuis un modèle conforme au droit ivoirien" : `${contrats.length} contrats · ${aSigner} en attente de signature`}
      />

      {gerer && <FormulaireContrat collaborateurs={collaborateurs} signataireNom={session.nom} ville={identite.ville ?? villeEntreprise()} />}

      {contrats.length === 0 ? (
        <EtatVide titre="Aucun contrat généré" message={gerer ? "Choisissez un collaborateur ci-dessus : le contrat reprend sa fiche, reçoit son numéro et s'imprime aussitôt." : "Les RH génèrent les contrats depuis cet écran."} />
      ) : (
        <Tableau>
          <thead>
            <tr>
              <Th>Numéro</Th>
              <Th>Collaborateur</Th>
              <Th>Contrat</Th>
              <Th>Effet</Th>
              <Th>Signature</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {contrats.map((c) => (
              <tr key={c.id} className={c.annuleLe ? "text-[var(--encre-faible)]" : undefined}>
                <Td fort>
                  <span className={`chiffres ${c.annuleLe ? "line-through" : ""}`}>{c.numero}</span>
                  <span className="block text-xs font-normal text-[var(--encre-faible)]">généré le {date(c.genereLe)}</span>
                </Td>
                <Td>
                  <Link href={`/rh/salaries/${c.employeeId}`} className="hover:underline">
                    {c.nom}
                  </Link>
                  <span className="block text-xs text-[var(--encre-faible)]">
                    {c.matricule} · {c.poste}
                  </span>
                </Td>
                <Td>
                  <span title={LIBELLE_MODELE[c.modele as ModeleContrat]}>{COURT[c.modele as ModeleContrat] ?? c.modele}</span>
                </Td>
                <Td>
                  <span className="chiffres">
                    {date(c.debut)}
                    {c.fin ? ` → ${date(c.fin)}` : ""}
                  </span>
                </Td>
                <Td>
                  {c.annuleLe ? (
                    <Pastille ton="danger">Annulé</Pastille>
                  ) : c.signeLe ? (
                    <Pastille ton="valide">Signé le {date(c.signeLe)}</Pastille>
                  ) : (
                    <Pastille ton="alerte">À signer</Pastille>
                  )}
                </Td>
                <Td>
                  <span className="flex flex-wrap items-center justify-end gap-3">
                    <Link href={`/imprimer/contrat-travail/${c.id}`} className="text-sm font-semibold text-marque-600 hover:underline">
                      Imprimer
                    </Link>
                    {gerer && !c.annuleLe && <GestesContrat id={c.id} signe={Boolean(c.signeLe)} aujourdhui={aujourdhui} />}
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

import type { Metadata } from "next";
import Link from "next/link";

import { ASignerParMoi } from "@/components/signatures/a-signer";
import { CarteIndicateur, EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { Recherche } from "@/components/ui/recherche";
import { exigerEntreprise } from "@/lib/auth/dal";
import { fmtEntier } from "@/lib/format";
import { lireFiltresListe } from "@/lib/recherche";
import { peut } from "@/lib/droits/garde";
import {
  listerDemandesSignature,
  listerDocuments,
} from "@/modules/documents/requetes";
import { aSignerPar } from "@/modules/documents/signatures/donnees";
import { enCours, etatSignataire, LIBELLE_ETAT, LIBELLE_STATUT, TON_STATUT } from "@/modules/documents/signatures/regles";

import { FormulaireSignature } from "./formulaire-signature";

export const metadata: Metadata = { title: "Signatures" };

const dateCourte = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * Demandes de signature : ce que j'ai à signer d'abord, puis où en est
 * chaque demande. L'écran nomme qui manque, pas un pourcentage : on relance
 * une personne, pas une statistique.
 */
export default async function PageSignatures({ searchParams }: PageProps<"/documents/signatures">) {
  const session = await exigerEntreprise();
  const filtres = lireFiltresListe(await searchParams);

  const [administre, peutDemander] = await Promise.all([peut("documents.gerer"), peut("documents.signature.demander")]);
  const qui = { userId: session.userId, administre };

  // Les indicateurs portent sur les dernières demandes ; seule la liste suit la recherche.
  const [demandes, trouvees, documents, aSigner] = await Promise.all([
    listerDemandesSignature(session.organizationId, qui),
    filtres.actif ? listerDemandesSignature(session.organizationId, qui, 200, filtres) : null,
    peutDemander ? listerDocuments(session.organizationId) : [],
    aSignerPar(session.organizationId, session.userId),
  ]);

  const enAttente = demandes.filter((d) => enCours(d.statut));
  const signees = demandes.filter((d) => d.statut === "signee");
  const expirees = demandes.filter((d) => d.statut === "expiree");

  const options = documents.filter((d) => /\.(pdf|jpe?g|png)$/i.test(d.nomFichier ?? "")).map((d) => ({ id: d.id, nom: d.nom }));
  const listees = trouvees ?? demandes;

  return (
    <>
      <EnTetePage
        titre="Signatures"
        sousTitre="Faites signer un collaborateur, un client ou un prestataire, sur ordinateur ou au doigt sur téléphone"
        actions={peutDemander && <FormulaireSignature documents={options} />}
      />

      {aSigner.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-bold">À signer par vous</h2>
          <ASignerParMoi documents={aSigner} />
        </section>
      )}

      {demandes.length === 0 ? (
        <EtatVide
          titre="Aucune demande"
          message="Joignez un PDF, désignez qui signe et où : chacun est prévenu à son tour, et le PDF signé revient avec son certificat de preuve."
        />
      ) : (
        <>
          <section className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2">
            <CarteIndicateur
              libelle="En attente"
              valeur={fmtEntier(enAttente.length)}
              ton={enAttente.length > 0 ? "marque" : "valide"}
              precision="Des signatures manquent"
            />
            <CarteIndicateur
              libelle="Signées"
              valeur={fmtEntier(signees.length)}
              ton="valide"
              precision="Tous les signataires ont signé"
            />
            <CarteIndicateur
              libelle="Expirées"
              valeur={fmtEntier(expirees.length)}
              ton={expirees.length > 0 ? "danger" : "valide"}
              precision="Date limite à reporter"
            />
          </section>

          <Recherche
            chemin="/documents/signatures"
            valeur={filtres.q}
            placeholder="Référence, document, signataire…"
            periode={{ ...filtres.periode, libelle: "Demandée" }}
            resultats={filtres.actif ? `${fmtEntier(listees.length)} demande${listees.length > 1 ? "s" : ""}` : undefined}
          />

          {listees.length === 0 ? (
            <EtatVide titre="Aucun résultat" message="Aucune demande de signature ne répond. Élargissez la période ou retirez un mot." />
          ) : (
            <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
              {listees.map((demande) => (
                <li key={demande.id}>
                  <Link href={`/documents/signatures/${demande.id}`} className="block h-full rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 hover:border-marque-500">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="chiffres text-xs text-[var(--encre-faible)]">{demande.reference}</p>
                        <p className="truncate text-sm font-semibold">{demande.documentNom}</p>
                      </div>
                      <Pastille ton={TON_STATUT[demande.statut]}>{LIBELLE_STATUT[demande.statut]}</Pastille>
                    </div>
                    <ul className="mt-3 space-y-1.5">
                      {demande.signataires.map((s) => (
                        <li key={s.id} className="flex items-center gap-2.5 text-sm">
                          <span
                            aria-hidden
                            className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${s.signeLe ? "bg-valide-500 text-white" : s.refuseLe ? "bg-danger-500 text-white" : "bg-[var(--surface-creuse)] text-[var(--encre-faible)]"}`}
                          >
                            {s.signeLe ? "✓" : s.refuseLe ? "×" : "·"}
                          </span>
                          <span className="min-w-0 flex-1 truncate">{s.nom}</span>
                          <span className="shrink-0 text-xs text-[var(--encre-faible)]">{demande.statut === "brouillon" ? "" : LIBELLE_ETAT[etatSignataire(s)]}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="chiffres mt-3 border-t border-[var(--filet)] pt-2.5 text-xs text-[var(--encre-faible)]">
                      {demande.signeeLe ? `Signée le ${dateCourte.format(demande.signeeLe)}` : `Demandée le ${dateCourte.format(demande.creeeLe)}, à signer avant le ${dateCourte.format(demande.expireLe)}`}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <p className="mt-5 max-w-[70ch] text-xs text-[var(--encre-faible)]">
        Signature électronique simple : le certificat joint relève qui a signé, quand, depuis quelle adresse et quel appareil. Ce n&apos;est pas une signature qualifiée délivrée par un prestataire de confiance ; pour un acte qui l&apos;exige, faites signer sur papier ou chez un notaire.
      </p>
    </>
  );
}

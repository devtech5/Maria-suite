import type { Metadata } from "next";
import Link from "next/link";

import { StatutDeLOrdre } from "@/components/ordres-mission/apparence";
import { CarteIndicateur, EnTetePage, EtatVide, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmt, fmtEntier, fmtPeriode } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { accesOrdres } from "@/modules/ordres-mission/acces";
import { ordresDe } from "@/modules/ordres-mission/ordres";
import { STATUTS_ORDRE, emetPourTous, estValide, type StatutOrdre } from "@/modules/ordres-mission/regles";

export const metadata: Metadata = { title: "Ordres de mission" };

/** Les ordres que la personne peut lire : tous pour qui décide ou paie, ceux de son département et les siens pour les autres. */
export default async function PageOrdresMission({ searchParams }: PageProps<"/ordres-mission">) {
  const { session, acteur, departement } = await accesOrdres();
  const ordres = await ordresDe(session.organizationId, acteur);
  const demande = (await searchParams).statut;
  const filtre = typeof demande === "string" && Object.hasOwn(STATUTS_ORDRE, demande) ? (demande as StatutOrdre) : null;
  const affiches = filtre ? ordres.filter((o) => o.statut === filtre) : ordres;
  const compte = (s: StatutOrdre) => ordres.filter((o) => o.statut === s).length;
  const emet = emetPourTous(acteur) || acteur.serviceEmetteur;
  const presents = (Object.keys(STATUTS_ORDRE) as StatutOrdre[]).filter((s) => compte(s) > 0);
  const aVenir = ordres.filter((o) => estValide(o.statut));

  return (
    <>
      <EnTetePage
        titre="Ordres de mission"
        sousTitre="Le département émet, l'assistant(e) ou la direction révise, la direction valide, la comptabilité met en paiement."
        actions={
          emet ? (
            <Link href="/ordres-mission/nouveau" className="inline-flex h-cible items-center rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white hover:bg-marque-700">
              Nouvel ordre de mission
            </Link>
          ) : undefined
        }
      />
      {!emet && (
        <p className="mb-4 text-sm text-[var(--encre-douce)]">
          {departement ? "Votre département n'émet pas d'ordre de mission. Ceux qui vous envoient en déplacement s'affichent ici." : "Votre fiche au Personnel n'a pas de département. Les ordres qui vous envoient en déplacement s'affichent ici."}
        </p>
      )}

      {ordres.length === 0 ? (
        <EtatVide titre="Aucun ordre de mission" message="Un ordre de mission dit qui part, où, quand, pourquoi, et ce que le déplacement coûte. Une fois validé, il s'imprime sur papier à en-tête." />
      ) : (
        <>
          <section className="mb-5 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
            <CarteIndicateur libelle="À réviser" valeur={fmtEntier(compte("soumis"))} ton={compte("soumis") > 0 ? "alerte" : "neutre"} />
            <CarteIndicateur libelle="À valider" valeur={fmtEntier(compte("revise"))} ton={compte("revise") > 0 ? "alerte" : "neutre"} />
            <CarteIndicateur libelle="Chez la comptabilité" valeur={fmtEntier(compte("valide"))} ton={compte("valide") > 0 ? "alerte" : "neutre"} />
            <CarteIndicateur libelle="Montant validé" valeur={fmt(aVenir.reduce((s, o) => s + o.total, 0))} unite={symboleCourt()} />
          </section>
          <nav aria-label="Étape" className="mb-4 flex flex-wrap gap-2">
            {[null, ...presents].map((s) => (
              <Link
                key={s ?? "tous"}
                href={s ? `/ordres-mission?statut=${s}` : "/ordres-mission"}
                aria-current={s === filtre ? "page" : undefined}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${s === filtre ? "bg-marque-600 text-white" : "border border-[var(--filet)] hover:bg-[var(--surface-creuse)]"}`}
              >
                {s ? STATUTS_ORDRE[s] : "Tous"} <span className="chiffres">{fmtEntier(s ? compte(s) : ordres.length)}</span>
              </Link>
            ))}
          </nav>
          {affiches.length === 0 ? (
            <EtatVide titre="Rien à cette étape" message="Les ordres de mission des autres étapes restent sous « Tous »." />
          ) : (
            <Tableau>
              <thead>
                <tr>
                  <Th>Mission</Th>
                  <Th>Missionnaires</Th>
                  <Th>Dates</Th>
                  <Th>Étape</Th>
                  <Th aligne="droite">Montant</Th>
                </tr>
              </thead>
              <tbody>
                {affiches.map((o) => (
                  <tr key={o.id} className="hover:bg-[var(--surface-creuse)]">
                    <Td fort>
                      <Link href={`/ordres-mission/${o.id}`} className="text-marque-600 hover:underline" translate="no">
                        {o.destination}
                      </Link>
                      <span className="block text-xs font-normal text-[var(--encre-faible)]" translate="no">
                        {[o.numero, o.departement, o.objet].filter(Boolean).join(" · ")}
                      </span>
                    </Td>
                    <Td>
                      <span translate="no">{o.missionnaires[0]?.nom}</span>
                      {o.missionnaires.length > 1 && <span className="block text-xs text-[var(--encre-faible)]">+ {o.missionnaires.length - 1}</span>}
                    </Td>
                    <Td chiffres>{fmtPeriode(o.depart, o.retour)}</Td>
                    <Td>
                      <StatutDeLOrdre statut={o.statut} />
                    </Td>
                    <Td aligne="droite" chiffres>
                      {fmt(o.total)} {symboleCourt()}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
          )}
        </>
      )}
    </>
  );
}

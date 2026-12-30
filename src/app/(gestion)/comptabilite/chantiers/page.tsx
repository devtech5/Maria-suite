import type { Metadata } from "next";
import Link from "next/link";

import { EnTeteImpression, PiedImpression } from "@/components/impression/impression-ecran";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { CarteIndicateur, EnTetePage, EtatVide, Pastille, Tableau, Td, Th, type TonPastille } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { fmt, fmtCompact, fmtTauxBp } from "@/lib/format";
import { identiteEntreprise } from "@/lib/identite";
import { chantiersRentabilite, resteAImputer } from "@/modules/comptabilite/chantiers";
import { LIBELLE_ETAT_CHANTIER, type EtatChantier } from "@/modules/comptabilite/chantiers-regles";
import { LIBELLE_STATUT_PROJET } from "@/modules/projets/calcul";
import { symboleCourt, symboleDevise } from "@/lib/reglages";

export const metadata: Metadata = { title: "Rentabilité des chantiers" };

const TON: Record<EtatChantier, TonPastille> = { deficitaire: "danger", a_surveiller: "alerte", rentable: "valide", sans_chiffre: "neutre" };

/** Un montant qui peut être négatif, avec un vrai signe moins. */
const signe = (n: number) => (n < 0 ? `− ${fmt(-n)}` : fmt(n));
const ouTiret = (n: number | null) => (n === null ? "—" : signe(n));

/**
 * Quels chantiers rapportent réellement de l'argent : la marge prévue face à
 * la marge réelle, puis le suivi des marchés — contrat, avances, facturé,
 * retenues, reste à encaisser, travaux non facturés.
 */
export default async function PageChantiers() {
  const session = await exigerEntreprise();
  const [chantiers, aImputer, identite] = await Promise.all([
    chantiersRentabilite(session.organizationId),
    resteAImputer(session.organizationId),
    identiteEntreprise(session.organizationId),
  ]);
  const somme = (f: (c: (typeof chantiers)[number]) => number | null) => chantiers.reduce((s, c) => s + (f(c) ?? 0), 0);
  const marge = somme((c) => c.rentabilite.margeReelle);
  const reconnu = somme((c) => c.rentabilite.chiffreReconnu);
  const aEncaisser = somme((c) => c.rentabilite.marche.resteAEncaisser);
  const nonFacture = somme((c) => c.rentabilite.marche.nonFacture);
  const sansBudget = chantiers.filter((c) => c.sansBudget);
  const deficitaires = chantiers.filter((c) => c.rentabilite.etat === "deficitaire").length;

  return (
    <>
      <EnTeteImpression identite={identite} />
      <EnTetePage
        titre="Rentabilité des chantiers"
        sousTitre="Travaux exécutés face à tous leurs coûts, hors taxes"
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Link href="/comptabilite/chantiers/imputer" className="h-cible inline-flex items-center rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white hover:bg-marque-700">
              Imputer les pièces{aImputer.nombre > 0 ? ` (${aImputer.nombre})` : ""}
            </Link>
            <BoutonImprimer />
          </div>
        }
      />

      {chantiers.length === 0 ? (
        <EtatVide titre="Aucun chantier" message="Les chantiers se créent dans Terrain › Projets. Chacun apparaît ici avec sa marge dès qu'il a un marché ou un coût." />
      ) : (
        <>
          <section className="mb-5 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
            <CarteIndicateur
              libelle="Marge réelle"
              valeur={`${marge < 0 ? "− " : ""}${fmtCompact(Math.abs(marge))}`}
              unite={symboleDevise()}
              ton={marge < 0 ? "danger" : "valide"}
              precision={`Sur ${fmtCompact(reconnu)} ${symboleCourt()} de travaux, HT${deficitaires > 0 ? ` · ${deficitaires} déficitaire${deficitaires > 1 ? "s" : ""}` : ""}`}
            />
            <CarteIndicateur libelle="Reste à encaisser" valeur={fmtCompact(aEncaisser)} unite={symboleDevise()} precision="Marchés TTC moins encaissé" />
            <CarteIndicateur libelle="Travaux non facturés" valeur={fmtCompact(nonFacture)} unite={symboleDevise()} ton={nonFacture > 0 ? "alerte" : "neutre"} precision="Exécutés, à facturer, HT" />
            <CarteIndicateur
              libelle="Pièces sans chantier"
              valeur={String(aImputer.nombre)}
              ton={aImputer.nombre > 0 ? "alerte" : "valide"}
              precision={aImputer.nombre > 0 ? `${fmtCompact(aImputer.montant)} ${symboleCourt()} HT · chantier ou frais généraux ?` : "Toutes sont imputées"}
              href="/comptabilite/chantiers/imputer"
            />
          </section>

          {sansBudget.length > 0 && (
            <div role="status" className="mb-5 rounded-xl border-l-4 border-danger-500 bg-danger-50 px-4 py-3 text-sm text-danger-600">
              <strong className="font-semibold">Aucun chantier sans budget.</strong> {sansBudget.length > 1 ? "Ces chantiers ont démarré" : "Ce chantier a démarré"} sans budget prévisionnel :{" "}
              {sansBudget.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && ", "}
                  <Link href={`/comptabilite/chantiers/${c.id}`} className="font-semibold underline">
                    {c.code}
                  </Link>
                </span>
              ))}
              .
            </div>
          )}

          <h2 className="mb-2 text-base font-semibold">Marge par chantier</h2>
          <Tableau>
            <thead>
              <tr>
                <Th>Chantier</Th>
                <Th aligne="droite">Marché HT</Th>
                <Th aligne="droite">Coût prévu</Th>
                <Th aligne="droite">Marge prévue</Th>
                <Th aligne="droite">Travaux exécutés</Th>
                <Th aligne="droite">Coût réel</Th>
                <Th aligne="droite">Marge réelle</Th>
                <Th>État</Th>
              </tr>
            </thead>
            <tbody>
              {chantiers.map((c) => {
                const r = c.rentabilite;
                return (
                  <tr key={c.id} className="break-inside-avoid">
                    <Td>
                      <Link href={`/comptabilite/chantiers/${c.id}`} className="font-semibold text-marque-600 hover:underline">
                        {c.code}
                      </Link>
                      <span className="block max-w-64 truncate">{c.nom}</span>
                      <span className="block text-xs text-[var(--encre-faible)]">{LIBELLE_STATUT_PROJET[c.statut]}</span>
                    </Td>
                    <Td aligne="droite" chiffres>{ouTiret(r.marche.marcheHt)}</Td>
                    <Td aligne="droite" chiffres>
                      {r.budget === null ? <span className="text-danger-600">Sans budget</span> : fmt(r.budget)}
                    </Td>
                    <Td aligne="droite" chiffres>
                      {ouTiret(r.margePrevue)}
                      {r.margePrevueBp !== null && <span className="block text-xs text-[var(--encre-faible)]">{fmtTauxBp(r.margePrevueBp)}</span>}
                    </Td>
                    <Td aligne="droite" chiffres>{fmt(r.chiffreReconnu)}</Td>
                    <Td aligne="droite" chiffres>{signe(r.coutReel)}</Td>
                    <Td aligne="droite" chiffres fort>
                      <span className={r.margeReelle < 0 ? "text-danger-600" : r.margeReelle > 0 ? "text-valide-600" : ""}>{signe(r.margeReelle)}</span>
                      {r.margeReelleBp !== null && <span className="block text-xs font-normal text-[var(--encre-faible)]">{fmtTauxBp(r.margeReelleBp)}</span>}
                    </Td>
                    <Td>
                      <Pastille ton={TON[r.etat]}>{LIBELLE_ETAT_CHANTIER[r.etat]}</Pastille>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Tableau>

          <h2 className="mb-2 mt-6 text-base font-semibold">Suivi des marchés</h2>
          <Tableau>
            <thead>
              <tr>
                <Th>Chantier</Th>
                <Th aligne="droite">Marché TTC</Th>
                <Th aligne="droite">Avance</Th>
                <Th aligne="droite">Facturé HT</Th>
                <Th aligne="droite">Encaissé</Th>
                <Th aligne="droite">Retenue</Th>
                <Th aligne="droite">Dû factures</Th>
                <Th aligne="droite">Non facturé</Th>
                <Th aligne="droite">Reste à encaisser</Th>
              </tr>
            </thead>
            <tbody>
              {chantiers.map((c) => {
                const m = c.rentabilite.marche;
                return (
                  <tr key={c.id} className="break-inside-avoid">
                    <Td>
                      <span className="font-semibold">{c.code}</span>
                      <span className="block max-w-48 truncate text-xs text-[var(--encre-faible)]">{c.client ?? "Projet interne"}</span>
                    </Td>
                    <Td aligne="droite" chiffres>{ouTiret(m.marcheTtc)}</Td>
                    <Td aligne="droite" chiffres>{m.avanceDemarrage > 0 ? fmt(m.avanceDemarrage) : "—"}</Td>
                    <Td aligne="droite" chiffres>{fmt(m.factureHt)}</Td>
                    <Td aligne="droite" chiffres>{fmt(m.encaisse)}</Td>
                    <Td aligne="droite" chiffres>{m.retenueGarantie > 0 ? fmt(m.retenueGarantie) : "—"}</Td>
                    <Td aligne="droite" chiffres>{fmt(m.resteFactures)}</Td>
                    <Td aligne="droite" chiffres>
                      <span className={m.nonFacture > 0 ? "font-semibold text-alerte-600" : ""}>{m.nonFacture > 0 ? fmt(m.nonFacture) : "—"}</span>
                    </Td>
                    <Td aligne="droite" chiffres fort>{ouTiret(m.resteAEncaisser)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Tableau>

          <p className="mt-4 max-w-[75ch] text-xs text-[var(--encre-faible)]">
            Suivi des marchés : l&apos;avance est celle du contrat, la retenue est la garantie gardée par le client, le facturé et le non facturé sont hors taxes. Travaux exécutés : le cumul de la dernière situation, ou le facturé s&apos;il est plus élevé. Coût réel : dépenses approuvées ou payées, pointages des
            intervenants, prestations réalisées et pièces imputées. Les salaires du personnel permanent n&apos;y sont pas répartis.
          </p>
        </>
      )}
      <PiedImpression identite={identite} />
    </>
  );
}

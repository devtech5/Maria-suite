import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BudgetPrevisionnel, ListePieces } from "@/components/comptabilite/chantiers";
import { EnTeteImpression, PiedImpression } from "@/components/impression/impression-ecran";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { CarteIndicateur, EnTetePage, EtatVide, Tableau, Td, Th } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { fmt, fmtTauxBp } from "@/lib/format";
import { identiteEntreprise } from "@/lib/identite";
import { symboleCourt } from "@/lib/reglages";
import { chantiersImputables, chantiersRentabilite, piecesDuChantier } from "@/modules/comptabilite/chantiers";
import { LIBELLE_ORIGINE, POSTES_COUT, type OrigineBudget } from "@/modules/comptabilite/chantiers-regles";
import { LIBELLE_STATUT_PROJET } from "@/modules/projets/calcul";

export const metadata: Metadata = { title: "Rentabilité du chantier" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const signe = (n: number) => (n < 0 ? `− ${fmt(-n)}` : fmt(n));

const ORIGINE_BUDGET: Record<NonNullable<OrigineBudget>, string> = {
  nature: "Budget par nature de coût",
  dqe: "Déboursé sec du DQE",
  projet: "Enveloppe du projet, TTC",
};

/** Tableau de peu de colonnes, posé dans une demi-largeur : sans largeur minimale, ses montants restent visibles. */
function TableauEtroit({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  );
}

/** La fiche financière d'un chantier : budget et réel par nature, marché, origine des coûts, pièces imputées. */
export default async function PageChantier({ params }: PageProps<"/comptabilite/chantiers/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const [[chantier], pieces, chantiers, gerer, voitProjet, identite] = await Promise.all([
    chantiersRentabilite(session.organizationId, { projetId: id }),
    piecesDuChantier(session.organizationId, id),
    chantiersImputables(session.organizationId),
    peut("comptabilite.ecriture.enregistrer"),
    peut("projet.consulter"),
    identiteEntreprise(session.organizationId),
  ]);
  if (!chantier) notFound();
  const r = chantier.rentabilite;
  const m = r.marche;
  const parNature = r.origineBudget === "nature";

  const lignesMarche: { libelle: string; montant: number | null; note?: string }[] = [
    { libelle: "Montant du marché HT", montant: m.marcheHt },
    { libelle: "Montant du marché TTC", montant: m.marcheTtc },
    { libelle: "Avance de démarrage prévue au contrat", montant: m.avanceDemarrage, note: m.avanceImputee > 0 ? `${fmt(m.avanceImputee)} ${symboleCourt()} déjà imputés sur les factures` : undefined },
    { libelle: "Travaux exécutés HT", montant: r.chiffreReconnu },
    { libelle: "Travaux facturés HT", montant: m.factureHt },
    { libelle: "Travaux exécutés non encore facturés HT", montant: m.nonFacture },
    { libelle: "Encaissé", montant: m.encaisse, note: "Règlements de factures et versements imputés" },
    { libelle: "Retenues de garantie", montant: m.retenueGarantie },
    { libelle: "Dû sur les factures émises", montant: m.resteFactures },
    { libelle: "Reste à encaisser sur le marché", montant: m.resteAEncaisser },
  ];

  return (
    <>
      <EnTeteImpression identite={identite} />
      <p className="mb-2 text-sm print:hidden">
        <Link href="/comptabilite/chantiers" className="text-marque-600 hover:underline">
          ← Rentabilité des chantiers
        </Link>
      </p>
      <EnTetePage
        titre={`${chantier.code} — ${chantier.nom}`}
        sousTitre={`${chantier.client ?? "Projet interne"} · ${LIBELLE_STATUT_PROJET[chantier.statut]}`}
        actions={
          <div className="flex flex-wrap items-start gap-2 print:hidden">
            {gerer && <BudgetPrevisionnel projetId={id} budgets={chantier.budgets} />}
            {voitProjet && (
              <Link href={`/projets/${id}`} className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
                Fiche du projet
              </Link>
            )}
            <BoutonImprimer />
          </div>
        }
      />

      {chantier.sansBudget && (
        <p role="status" className="mb-5 rounded-xl border-l-4 border-danger-500 bg-danger-50 px-4 py-3 text-sm text-danger-600">
          <strong className="font-semibold">Ce chantier a démarré sans budget prévisionnel.</strong> Établissez le budget des matériaux, de la main-d&apos;œuvre, du
          transport et des autres charges pour pouvoir suivre ses écarts.
        </p>
      )}

      <section className="mb-6 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <CarteIndicateur
          libelle="Marge prévue"
          valeur={r.margePrevue === null ? "—" : signe(r.margePrevue)}
          unite={r.margePrevue === null ? undefined : `${symboleCourt()} HT`}
          ton={r.margePrevue !== null && r.margePrevue < 0 ? "danger" : "neutre"}
          precision={r.margePrevueBp === null ? "Il manque le marché ou le budget" : `${fmtTauxBp(r.margePrevueBp)} du marché`}
        />
        <CarteIndicateur
          libelle="Marge réelle"
          valeur={signe(r.margeReelle)}
          unite={`${symboleCourt()} HT`}
          ton={r.margeReelle < 0 ? "danger" : "valide"}
          precision={r.margeReelleBp === null ? "Aucuns travaux situés ni facturés" : `${fmtTauxBp(r.margeReelleBp)} des travaux exécutés`}
        />
        <CarteIndicateur
          libelle="Coût réel"
          valeur={signe(r.coutReel)}
          unite={`${symboleCourt()} HT`}
          ton={r.budget !== null && r.coutReel > r.budget ? "danger" : "neutre"}
          precision={r.budget === null ? "Sans budget" : `${r.consommationBp === null ? "" : `${fmtTauxBp(r.consommationBp)} de `}${fmt(r.budget)} ${symboleCourt()} prévus`}
        />
        <CarteIndicateur
          libelle="Trésorerie du chantier"
          valeur={signe(r.tresorerie)}
          unite={symboleCourt()}
          ton={r.tresorerie < 0 ? "danger" : "valide"}
          precision="Encaissé moins payé, TTC"
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-1 text-base font-semibold">Coûts par nature</h2>
          <p className="mb-2 text-xs text-[var(--encre-faible)]">
            {r.origineBudget === null ? "Aucun budget" : ORIGINE_BUDGET[r.origineBudget]}
            {r.origineBudget !== null && !parNature && " : établissez le budget par nature pour lire l'écart de chaque ligne."}
          </p>
          <TableauEtroit>
            <thead>
              <tr>
                <Th>Nature</Th>
                <Th aligne="droite">Prévu</Th>
                <Th aligne="droite">Réel</Th>
                <Th aligne="droite">Écart</Th>
              </tr>
            </thead>
            <tbody>
              {r.postes.map((p) => (
                <tr key={p.poste}>
                  <Td>{POSTES_COUT[p.poste]}</Td>
                  <Td aligne="droite" chiffres>{p.budget === null ? "—" : fmt(p.budget)}</Td>
                  <Td aligne="droite" chiffres>{signe(p.reel)}</Td>
                  <Td aligne="droite" chiffres>
                    <span className={p.ecart !== null && p.ecart < 0 ? "font-semibold text-danger-600" : ""}>{p.ecart === null ? "—" : signe(p.ecart)}</span>
                  </Td>
                </tr>
              ))}
              <tr>
                <Td fort>Total</Td>
                <Td aligne="droite" chiffres fort>{r.budget === null ? "—" : fmt(r.budget)}</Td>
                <Td aligne="droite" chiffres fort>{signe(r.coutReel)}</Td>
                <Td aligne="droite" chiffres fort>
                  <span className={r.budget !== null && r.coutReel > r.budget ? "text-danger-600" : ""}>{r.budget === null ? "—" : signe(r.budget - r.coutReel)}</span>
                </Td>
              </tr>
            </tbody>
          </TableauEtroit>
        </section>

        <section>
          <h2 className="mb-1 text-base font-semibold">Suivi du marché</h2>
          <p className="mb-2 text-xs text-[var(--encre-faible)]">Contrat, avances, factures, retenues et encaissements</p>
          <dl className="overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] text-sm shadow-sm">
            {lignesMarche.map((l) => (
              <div key={l.libelle} className="flex items-baseline justify-between gap-3 border-b border-[var(--filet)] px-3.5 py-2.5 last:border-b-0">
                <dt>
                  {l.libelle}
                  {l.note && <span className="block text-xs text-[var(--encre-faible)]">{l.note}</span>}
                </dt>
                <dd className="chiffres shrink-0 font-semibold">{l.montant === null ? "—" : fmt(l.montant)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section className="mt-6">
        <h2 className="mb-2 text-base font-semibold">D&apos;où viennent les coûts</h2>
        {chantier.detail.length === 0 ? (
          <EtatVide titre="Aucun coût" message="Une dépense approuvée, un pointage, une prestation réalisée ou une pièce imputée apparaîtra ici." />
        ) : (
          <Tableau>
            <thead>
              <tr>
                <Th>Origine</Th>
                <Th>Nature</Th>
                <Th aligne="droite">Pièces</Th>
                <Th aligne="droite">Montant HT</Th>
              </tr>
            </thead>
            <tbody>
              {chantier.detail.map((d) => (
                <tr key={`${d.origine}-${d.poste}`}>
                  <Td>{LIBELLE_ORIGINE[d.origine] ?? d.origine}</Td>
                  <Td>{POSTES_COUT[d.poste]}</Td>
                  <Td aligne="droite" chiffres>{d.nombre}</Td>
                  <Td aligne="droite" chiffres fort>{signe(d.ht)}</Td>
                </tr>
              ))}
            </tbody>
          </Tableau>
        )}
      </section>

      {pieces.length > 0 && (
        <section className="mt-6 print:hidden">
          <h2 className="mb-2 text-base font-semibold">Pièces imputées ({pieces.length})</h2>
          <ListePieces pieces={pieces} chantiers={chantiers} gerer={gerer} />
        </section>
      )}
      <PiedImpression identite={identite} />
    </>
  );
}

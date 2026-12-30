import { and, eq, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EnTeteImpression, PiedImpression } from "@/components/impression/impression-ecran";
import { RattacherDepense } from "@/components/projets/dqe";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { CarteIndicateur, EnTetePage, EtatVide, Pastille, Tableau, Td, Th, type TonPastille } from "@/components/ui/primitives";
import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { fmt, fmtTauxBp } from "@/lib/format";
import { identiteEntreprise } from "@/lib/identite";
import { symboleCourt } from "@/lib/reglages";
import { budgetChantier } from "@/modules/projets/budget";
import { LIBELLE_ETAT_POSTE, largeurBarre, montantHt, type EtatPoste } from "@/modules/projets/budget-regles";
import { projets } from "@/modules/projets/schema";
import { OngletsChantier } from "../onglets";

export const metadata: Metadata = { title: "Budget par poste" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TON_ETAT: Record<EtatPoste, TonPastille> = { sous_controle: "valide", a_surveiller: "alerte", depassement: "danger", sans_budget: "neutre" };
const BARRE_ETAT: Record<EtatPoste, string> = { sous_controle: "bg-valide-600", a_surveiller: "bg-alerte-600", depassement: "bg-danger-600", sans_budget: "bg-[var(--filet)]" };
const STATUT_DEPENSE: Record<string, string> = { demandee: "Demandée", approuvee: "Approuvée", payee: "Payée", rejetee: "Rejetée", annulee: "Annulée" };

/**
 * Budget du chantier par poste du DQE : le déboursé sec prévu de chaque
 * poste face à ce qui est engagé (dépenses approuvées ou payées, HT), avec
 * son état ; puis les dépenses, à rattacher chacune à son poste.
 */
export default async function PageBudget({ params }: PageProps<"/projets/[id]/budget">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const [projet] = await db
    .select({ id: projets.id, code: projets.code, nom: projets.nom, statut: projets.statut })
    .from(projets)
    .where(and(eq(projets.id, id), eq(projets.organizationId, session.organizationId), isNull(projets.deletedAt)));
  if (!projet) notFound();
  const [b, gerer, identite] = await Promise.all([budgetChantier(session.organizationId, id), peut("projet.dqe.gerer"), identiteEntreprise(session.organizationId)]);
  const { suivi } = b;
  const choixPostes = b.dqe.lots.flatMap((l) => l.postes.map((p) => ({ id: p.id, libelle: `${p.numero} ${p.designation}`.slice(0, 80) })));
  const rattachable = gerer && projet.statut !== "annule" && choixPostes.length > 0;

  return (
    <>
      <EnTeteImpression identite={identite} />
      <p className="mb-2 text-sm print:hidden">
        <Link href={`/projets/${id}`} className="text-marque-600 hover:underline">
          ← {projet.code} — {projet.nom}
        </Link>
      </p>
      <OngletsChantier projetId={id} actif="budget" />
      <EnTetePage
        titre="Budget par poste"
        sousTitre={`Projet ${projet.code} — ${projet.nom} · déboursé sec du DQE face aux coûts engagés, hors taxes`}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Link href={`/projets/${id}/dqe`} className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
              DQE
            </Link>
            <BoutonImprimer />
          </div>
        }
      />

      {b.dqe.postes.length === 0 ? (
        <EtatVide
          titre="Pas encore de DQE"
          message="Le budget par poste se lit sur le DQE du chantier : établissez-le avec le déboursé sec de chaque ouvrage."
          actions={
            <Link href={`/projets/${id}/dqe`} className="h-cible inline-flex items-center rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white">
              Établir le DQE
            </Link>
          }
        />
      ) : (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <CarteIndicateur libelle="Budget (déboursé sec)" valeur={fmt(suivi.totaux.budget)} unite={`${symboleCourt()} HT`} precision={`Vente ${fmt(suivi.totaux.vente)} ${symboleCourt()} HT`} />
            <CarteIndicateur
              libelle="Engagé sur les postes"
              valeur={fmt(suivi.totaux.engage)}
              unite={`${symboleCourt()} HT`}
              ton={suivi.totaux.engage > suivi.totaux.budget ? "danger" : "neutre"}
              precision={suivi.totaux.consommationBp === null ? "Déboursé non saisi" : `${fmtTauxBp(suivi.totaux.consommationBp)} du budget`}
            />
            <CarteIndicateur libelle="Reste à dépenser" valeur={fmt(suivi.totaux.reste)} unite={`${symboleCourt()} HT`} ton={suivi.totaux.reste < 0 ? "danger" : "valide"} precision={`dont ${fmt(suivi.totaux.paye)} ${symboleCourt()} payés`} />
            <CarteIndicateur
              libelle="Hors DQE"
              valeur={fmt(suivi.horsDqe.engage)}
              unite={`${symboleCourt()} HT`}
              ton={suivi.horsDqe.nombre > 0 ? "alerte" : "neutre"}
              precision={`${suivi.horsDqe.nombre} dépense${suivi.horsDqe.nombre > 1 ? "s" : ""} sans poste`}
            />
          </div>

          <Tableau>
            <thead>
              <tr>
                <Th>N°</Th>
                <Th>Poste</Th>
                <Th aligne="droite">Budget</Th>
                <Th aligne="droite">Engagé</Th>
                <Th aligne="droite">En attente</Th>
                <Th aligne="droite">Reste</Th>
                <Th>Consommation</Th>
                <Th>État</Th>
              </tr>
            </thead>
            <tbody>
              {suivi.postes.map((p) => (
                <tr key={p.posteId} className="break-inside-avoid">
                  <Td chiffres>{p.numero}</Td>
                  <Td>{p.designation}</Td>
                  <Td aligne="droite" chiffres>
                    {p.budget > 0 ? fmt(p.budget) : "—"}
                  </Td>
                  <Td aligne="droite" chiffres fort>
                    {fmt(p.engage)}
                  </Td>
                  <Td aligne="droite" chiffres>
                    {p.enAttente > 0 ? fmt(p.enAttente) : "—"}
                  </Td>
                  <Td aligne="droite" chiffres>
                    <span className={p.reste < 0 ? "text-danger-600" : ""}>{p.budget > 0 ? fmt(p.reste) : "—"}</span>
                  </Td>
                  <Td>
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--surface-creuse)]">
                        <span className={`block h-full ${BARRE_ETAT[p.etat]}`} style={{ width: `${largeurBarre(p.consommationBp)}%` }} />
                      </span>
                      <span className="chiffres text-xs">{p.consommationBp === null ? "—" : fmtTauxBp(p.consommationBp)}</span>
                    </span>
                  </Td>
                  <Td>
                    <Pastille ton={TON_ETAT[p.etat]}>{LIBELLE_ETAT_POSTE[p.etat]}</Pastille>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Tableau>
          {suivi.postes.some((p) => p.etat === "sans_budget") && (
            <p className="mt-2 text-xs text-[var(--encre-faible)]">
              « Sans budget » : le déboursé sec du poste n&apos;est pas saisi. Corrigez le poste dans le DQE, ou reprenez un ouvrage de la bibliothèque qui le porte.
            </p>
          )}
        </>
      )}

      {b.depenses.length > 0 && (
        <section className="mt-6 print:hidden">
          <h2 className="mb-2 text-sm font-semibold">Dépenses du projet ({b.depenses.length})</h2>
          <Tableau>
            <thead>
              <tr>
                <Th>N°</Th>
                <Th>Objet</Th>
                <Th>Statut</Th>
                <Th aligne="droite">Montant HT</Th>
                <Th>Poste du DQE</Th>
              </tr>
            </thead>
            <tbody>
              {b.depenses.map((d) => {
                const poste = choixPostes.find((p) => p.id === d.posteId);
                const compte = d.statut !== "rejetee" && d.statut !== "annulee";
                return (
                  <tr key={d.id} className={compte ? "" : "opacity-60"}>
                    <Td chiffres>{d.numero}</Td>
                    <Td>{d.objet}</Td>
                    <Td>{STATUT_DEPENSE[d.statut] ?? d.statut}</Td>
                    <Td aligne="droite" chiffres>
                      {fmt(montantHt(d.montant, d.tauxTva))}
                    </Td>
                    <Td>
                      {rattachable && compte ? (
                        <RattacherDepense depenseId={d.id} posteId={poste ? d.posteId : null} postes={choixPostes} />
                      ) : (
                        (poste?.libelle ?? <span className="text-[var(--encre-faible)]">Hors DQE</span>)
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Tableau>
        </section>
      )}
      <PiedImpression identite={identite} />
    </>
  );
}

import { and, eq, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EnTeteImpression, PiedImpression } from "@/components/impression/impression-ecran";
import { AjouterPosteLibre, AjouterPosteOuvrage, CollerDqe, GestesPoste, PreparerDevis, type OuvrageChoix } from "@/components/projets/dqe";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { CarteIndicateur, EnTetePage, EtatVide, Tableau, Td, Th } from "@/components/ui/primitives";
import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { fmt, fmtTauxBp } from "@/lib/format";
import { identiteEntreprise } from "@/lib/identite";
import { montantEnLettres } from "@/lib/lettres";
import { dqeDe, listerOuvrages } from "@/modules/projets/dqe";
import { UNITES, fmtQuantite, tauxMargeBp, type Lot, type Unite } from "@/modules/projets/dqe-regles";
import { projets } from "@/modules/projets/schema";
import { tiers } from "@/modules/tiers/schema";
import { OngletsChantier } from "../onglets";
import { symboleCourt, symboleDevise } from "@/lib/reglages";
import { prixDepartDisponibles } from "@/modules/projets/generateur-regles";
import { nomTaxe } from "@/lib/pays";

export const metadata: Metadata = { title: "DQE" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Vue = "dqe" | "bpu" | "debourse";

const VUES: { cle: Vue; libelle: string; titre: string }[] = [
  { cle: "dqe", libelle: "DQE", titre: "Devis quantitatif et estimatif" },
  { cle: "bpu", libelle: "Bordereau des prix", titre: "Bordereau des prix unitaires" },
  { cle: "debourse", libelle: "Déboursé sec", titre: "Métré et déboursé sec" },
];

/**
 * Le DQE d'un chantier, et ses deux autres lectures : le bordereau des prix
 * unitaires (prix en chiffres et en lettres, pour un dossier d'appel
 * d'offres) et le déboursé sec (coût de revient et marge, document interne,
 * réservé à qui établit le DQE). Chacune s'imprime telle qu'elle s'affiche.
 */
export default async function PageDqe({ params, searchParams }: PageProps<"/projets/[id]/dqe">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const [projet] = await db
    .select({ id: projets.id, code: projets.code, nom: projets.nom, statut: projets.statut, clientId: projets.clientId, clientNom: tiers.nom })
    .from(projets)
    .leftJoin(tiers, eq(tiers.id, projets.clientId))
    .where(and(eq(projets.id, id), eq(projets.organizationId, session.organizationId), isNull(projets.deletedAt)));
  if (!projet) notFound();

  const [gerer, faireDevis, dqe, identite] = await Promise.all([
    peut("projet.dqe.gerer"),
    peut("commercial.piece.gerer"),
    dqeDe(session.organizationId, id),
    identiteEntreprise(session.organizationId),
  ]);
  const demandee = (await searchParams).vue;
  const vue: Vue = demandee === "bpu" ? "bpu" : demandee === "debourse" && gerer ? "debourse" : "dqe";
  const modifiable = gerer && projet.statut !== "annule" && vue === "dqe";
  const ouvragesChoix: OuvrageChoix[] = modifiable
    ? (await listerOuvrages(session.organizationId, { actifsSeulement: true })).map((o) => ({
        id: o.id,
        code: o.code,
        lot: o.lot as Lot,
        designation: o.designation,
        unite: o.unite as Unite,
        prixUnitaire: o.prixUnitaire,
      }))
    : [];
  const titre = VUES.find((v) => v.cle === vue)!.titre;
  const nbPostes = dqe.postes.length;
  const marge = tauxMargeBp(dqe.totalHt - (dqe.lots.flatMap((l) => l.postes).filter((p) => p.debourseUnitaire === 0).reduce((s, p) => s + p.montant, 0)), dqe.debourse);

  return (
    <>
      <EnTeteImpression identite={identite} />
      <p className="mb-2 text-sm print:hidden">
        <Link href={`/projets/${id}`} className="text-marque-600 hover:underline">
          ← {projet.code} — {projet.nom}
        </Link>
      </p>
      <OngletsChantier projetId={id} actif="dqe" />
      <EnTetePage
        titre={titre}
        sousTitre={`Projet ${projet.code} — ${projet.nom}${projet.clientNom ? ` · maître d'ouvrage ${projet.clientNom}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {modifiable && faireDevis && nbPostes > 0 && <PreparerDevis projetId={id} sansClient={!projet.clientId} />}
            {nbPostes > 0 && <BoutonImprimer />}
          </div>
        }
      />

      <nav className="mb-4 flex flex-wrap gap-1.5 print:hidden" aria-label="Lectures du DQE">
        {VUES.filter((v) => v.cle !== "debourse" || gerer).map((v) => (
          <Link
            key={v.cle}
            href={v.cle === "dqe" ? `/projets/${id}/dqe` : `/projets/${id}/dqe?vue=${v.cle}`}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${v.cle === vue ? "bg-marque-600 text-white" : "border border-[var(--filet)] hover:bg-[var(--surface-creuse)]"}`}
          >
            {v.libelle}
          </Link>
        ))}
      </nav>

      {modifiable && (
        <div className="mb-4 flex flex-wrap items-start gap-2 print:hidden">
          <AjouterPosteOuvrage projetId={id} ouvrages={ouvragesChoix} />
          <AjouterPosteLibre projetId={id} />
          <CollerDqe projetId={id} />
          {prixDepartDisponibles() && (
            <Link href={`/projets/generateur?projet=${id}`} className="self-center text-sm font-semibold text-marque-600 hover:underline">
              Générer un DQE de départ →
            </Link>
          )}
          <Link href="/projets/ouvrages" className="self-center text-sm font-semibold text-marque-600 hover:underline">
            Bibliothèque d&apos;ouvrages →
          </Link>
        </div>
      )}

      {nbPostes === 0 ? (
        <EtatVide
          titre="Le DQE est vide"
          message={
            gerer
              ? "Ajoutez les postes du chantier depuis la bibliothèque d'ouvrages, en saisie libre, ou collez un DQE préparé sous Excel."
              : "Aucun poste n'a encore été saisi pour ce chantier."
          }
        />
      ) : (
        <>
          {vue !== "bpu" && (
            <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
              <CarteIndicateur libelle="Total HT" valeur={fmt(dqe.totalHt)} unite={symboleCourt()} precision={`${nbPostes} poste${nbPostes > 1 ? "s" : ""}, ${dqe.lots.length} lot${dqe.lots.length > 1 ? "s" : ""}`} />
              <CarteIndicateur libelle={`${nomTaxe()} ${fmtTauxBp(dqe.tauxTvaBp)}`} valeur={fmt(dqe.tva)} unite={symboleCourt()} />
              <CarteIndicateur libelle="Total TTC" valeur={fmt(dqe.totalTtc)} unite={symboleCourt()} />
              {gerer && (
                <CarteIndicateur
                  libelle="Marge sur déboursé"
                  valeur={marge === null ? "—" : fmtTauxBp(marge)}
                  ton={marge !== null && marge < 0 ? "danger" : "neutre"}
                  precision={
                    dqe.postesSansDebourse > 0
                      ? `${dqe.postesSansDebourse} poste${dqe.postesSansDebourse > 1 ? "s" : ""} sans déboursé, hors calcul`
                      : `Déboursé sec ${fmt(dqe.debourse)} ${symboleCourt()}`
                  }
                />
              )}
            </div>
          )}

          {vue === "bpu" ? (
            <Tableau>
              <thead>
                <tr>
                  <Th>N°</Th>
                  <Th>Désignation</Th>
                  <Th>Unité</Th>
                  <Th aligne="droite">Prix unitaire HT</Th>
                  <Th>Prix en lettres</Th>
                </tr>
              </thead>
              <tbody>
                {dqe.lots.map((l) => (
                  <LigneLot key={l.lot} numero={l.numero} libelle={l.libelle} colonnes={5}>
                    {l.postes.map((p) => (
                      <tr key={p.id} className="break-inside-avoid">
                        <Td chiffres>{p.numero}</Td>
                        <Td>{p.designation}</Td>
                        <Td>{UNITES[p.unite]}</Td>
                        <Td aligne="droite" chiffres fort>
                          {fmt(p.prixUnitaire)}
                        </Td>
                        <Td>
                          <span className="text-xs">{montantEnLettres(p.prixUnitaire)}</span>
                        </Td>
                      </tr>
                    ))}
                  </LigneLot>
                ))}
              </tbody>
            </Tableau>
          ) : vue === "debourse" ? (
            <Tableau>
              <thead>
                <tr>
                  <Th>N°</Th>
                  <Th>Désignation</Th>
                  <Th>Unité</Th>
                  <Th aligne="droite">Quantité</Th>
                  <Th aligne="droite">Déboursé unitaire</Th>
                  <Th aligne="droite">Déboursé total</Th>
                  <Th aligne="droite">Prix de vente</Th>
                  <Th aligne="droite">Marge</Th>
                </tr>
              </thead>
              <tbody>
                {dqe.lots.map((l) => (
                  <LigneLot
                    key={l.lot}
                    numero={l.numero}
                    libelle={l.libelle}
                    colonnes={8}
                    sousTotal={
                      <tr className="bg-[var(--surface-creuse)]">
                        <Td fort>Sous-total {l.numero}</Td>
                        <Td> </Td>
                        <Td> </Td>
                        <Td> </Td>
                        <Td> </Td>
                        <Td aligne="droite" chiffres fort>
                          {fmt(l.debourse)}
                        </Td>
                        <Td aligne="droite" chiffres fort>
                          {fmt(l.montant)}
                        </Td>
                        <Td aligne="droite" chiffres fort>
                          {fmt(l.montant - l.debourse)}
                        </Td>
                      </tr>
                    }
                  >
                    {l.postes.map((p) => (
                      <tr key={p.id} className="break-inside-avoid">
                        <Td chiffres>{p.numero}</Td>
                        <Td>{p.designation}</Td>
                        <Td>{UNITES[p.unite]}</Td>
                        <Td aligne="droite" chiffres>
                          {fmtQuantite(p.quantiteMilliemes)}
                        </Td>
                        <Td aligne="droite" chiffres>
                          {p.debourseUnitaire > 0 ? fmt(p.debourseUnitaire) : <span className="text-alerte-600">à saisir</span>}
                        </Td>
                        <Td aligne="droite" chiffres>
                          {fmt(p.debourse)}
                        </Td>
                        <Td aligne="droite" chiffres>
                          {fmt(p.montant)}
                        </Td>
                        <Td aligne="droite" chiffres>
                          {p.debourseUnitaire > 0 ? <span className={p.montant < p.debourse ? "text-danger-600" : ""}>{fmt(p.montant - p.debourse)}</span> : "—"}
                        </Td>
                      </tr>
                    ))}
                  </LigneLot>
                ))}
                <tr>
                  <Td fort>Total</Td>
                  <Td> </Td>
                  <Td> </Td>
                  <Td> </Td>
                  <Td> </Td>
                  <Td aligne="droite" chiffres fort>
                    {fmt(dqe.debourse)}
                  </Td>
                  <Td aligne="droite" chiffres fort>
                    {fmt(dqe.totalHt)}
                  </Td>
                  <Td aligne="droite" chiffres fort>
                    {fmt(dqe.marge)}
                  </Td>
                </tr>
              </tbody>
            </Tableau>
          ) : (
            <Tableau>
              <thead>
                <tr>
                  <Th>N°</Th>
                  <Th>Désignation</Th>
                  <Th>Unité</Th>
                  <Th aligne="droite">Quantité</Th>
                  <Th aligne="droite">Prix unitaire HT</Th>
                  <Th aligne="droite">Montant HT</Th>
                  {modifiable && <Th aligne="droite"> </Th>}
                </tr>
              </thead>
              <tbody>
                {dqe.lots.map((l) => (
                  <LigneLot
                    key={l.lot}
                    numero={l.numero}
                    libelle={l.libelle}
                    colonnes={modifiable ? 7 : 6}
                    sousTotal={
                      <tr className="bg-[var(--surface-creuse)]">
                        <Td fort>Sous-total {l.numero}</Td>
                        <Td fort>{l.libelle}</Td>
                        <Td> </Td>
                        <Td> </Td>
                        <Td> </Td>
                        <Td aligne="droite" chiffres fort>
                          {fmt(l.montant)}
                        </Td>
                        {modifiable && <Td> </Td>}
                      </tr>
                    }
                  >
                    {l.postes.map((p) => (
                      <tr key={p.id} className="break-inside-avoid">
                        <Td chiffres>{p.numero}</Td>
                        <Td>{p.designation}</Td>
                        <Td>{UNITES[p.unite]}</Td>
                        <Td aligne="droite" chiffres>
                          {fmtQuantite(p.quantiteMilliemes)}
                        </Td>
                        <Td aligne="droite" chiffres>
                          {fmt(p.prixUnitaire)}
                        </Td>
                        <Td aligne="droite" chiffres fort>
                          {fmt(p.montant)}
                        </Td>
                        {modifiable && (
                          <Td aligne="droite">
                            <GestesPoste poste={p} />
                          </Td>
                        )}
                      </tr>
                    ))}
                  </LigneLot>
                ))}
              </tbody>
            </Tableau>
          )}

          {vue === "dqe" && (
            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <div className="break-inside-avoid">
                <h2 className="mb-2 text-sm font-semibold">Récapitulatif par lot</h2>
                <Tableau>
                  <tbody>
                    {dqe.lots.map((l) => (
                      <tr key={l.lot}>
                        <Td chiffres>{l.numero}</Td>
                        <Td>{l.libelle}</Td>
                        <Td aligne="droite" chiffres>
                          {fmt(l.montant)}
                        </Td>
                      </tr>
                    ))}
                    <tr>
                      <Td> </Td>
                      <Td fort>Total HT</Td>
                      <Td aligne="droite" chiffres fort>
                        {fmt(dqe.totalHt)}
                      </Td>
                    </tr>
                    <tr>
                      <Td> </Td>
                      <Td>{nomTaxe()} {fmtTauxBp(dqe.tauxTvaBp)}</Td>
                      <Td aligne="droite" chiffres>
                        {fmt(dqe.tva)}
                      </Td>
                    </tr>
                    <tr>
                      <Td> </Td>
                      <Td fort>Total TTC</Td>
                      <Td aligne="droite" chiffres fort>
                        {fmt(dqe.totalTtc)}
                      </Td>
                    </tr>
                  </tbody>
                </Tableau>
              </div>
              <p className="self-end text-sm break-inside-avoid">
                Arrêté le présent devis quantitatif et estimatif à la somme de <strong>{montantEnLettres(dqe.totalTtc)}</strong> toutes taxes comprises (
                <span className="chiffres">{fmt(dqe.totalTtc)} {symboleDevise()} TTC</span>).
              </p>
            </div>
          )}
        </>
      )}
      <PiedImpression identite={identite} />
    </>
  );
}

function LigneLot({ numero, libelle, colonnes, children, sousTotal }: { numero: number; libelle: string; colonnes: number; children: React.ReactNode; sousTotal?: React.ReactNode }) {
  return (
    <>
      <tr className="break-after-avoid">
        <td colSpan={colonnes} className="border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3.5 py-2 text-xs font-bold uppercase tracking-wider">
          {numero}. {libelle}
        </td>
      </tr>
      {children}
      {sousTotal}
    </>
  );
}

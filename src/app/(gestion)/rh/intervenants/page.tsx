import type { Metadata } from "next";
import type { ReactNode } from "react";

import {
  CarteIndicateur,
  EnTetePage,
  EtatVide,
  Pastille,
  Tableau,
  Td,
  Th,
} from "@/components/ui/primitives";
import { ActionsFiche } from "@/components/ui/actions-fiche";
import { Recherche } from "@/components/ui/recherche";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { fmt, fmtCompact, fmtEntier } from "@/lib/format";
import { depuisQuantite } from "@/lib/quantite";
import { correspond, lireFiltresListe } from "@/lib/recherche";
import { listerBonsPaiement, type BonPaiementListe } from "@/modules/personnes/correction-bons-paiement";
import { gestesBonPaiement, LIBELLE_MODE } from "@/modules/personnes/paie";
import {
  listerIntervenants,
  type IntervenantAvecCompte,
} from "@/modules/personnes/requetes";

import { ActionsBonPaiement } from "./bons";
import {
  FormulaireBonPaiement,
  MOYENS,
  FormulaireIntervenant,
  FormulairePointage,
  type OptionIntervenant,
} from "./formulaires";

import { chantiersOuverts } from "@/modules/projets/journal";
import { dateLocale, symboleCourt, symboleDevise } from "@/lib/reglages";

export const metadata: Metadata = { title: "Intervenants" };

const SANS_CHANTIER = "Sans affectation";

const JOUR_HEURE = dateLocale({ day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const JOUR = dateLocale({ day: "2-digit", month: "2-digit", year: "numeric" });
const libelleMoyen = (m: string) => MOYENS.find((x) => x.valeur === m)?.libelle ?? m;

/** Le détail d'un bon de paiement, ouvert par « Afficher ». */
function FicheBon({ b }: { b: BonPaiementListe }) {
  const lignes: [string, ReactNode][] = [
    ["Intervenant", `${b.intervenant} · ${b.code}`],
    ["Qualification", b.qualification],
    ["Chantier", b.affectation ?? SANS_CHANTIER],
    ["Montant versé", `${fmt(b.montant)} ${symboleCourt()}`],
    ["Moyen", libelleMoyen(b.moyen)],
  ];
  if (b.reference) lignes.push(["Référence", b.reference]);
  if (b.notes) lignes.push(["Notes", b.notes]);
  lignes.push(["Payé le", JOUR.format(b.payeLe)]);
  if (b.ecritureNumero) lignes.push(["Écriture", b.ecritureNumero]);
  lignes.push(["Saisi", `${JOUR_HEURE.format(b.creeLe)}${b.saisiPar ? `, par ${b.saisiPar}` : ""}`]);
  if (b.modifieLe.getTime() - b.creeLe.getTime() > 1000) lignes.push(["Dernière écriture", JOUR_HEURE.format(b.modifieLe)]);
  if (b.annuleLe) lignes.push(["Annulé", `${JOUR_HEURE.format(b.annuleLe)} — ${b.motifAnnulation ?? ""}${b.annulationEcriture ? ` (écriture ${b.annulationEcriture})` : ""}`]);
  return (
    <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-[10rem_1fr]">
      {lignes.map(([terme, valeur]) => (
        <div key={terme} className="contents">
          <dt className="text-[var(--encre-faible)]">{terme}</dt>
          <dd className="font-medium">{valeur}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Les bons de paiement émis, annulés compris (barrés), avec leurs gestes. */
function TableBons({ bons, administrer }: { bons: BonPaiementListe[]; administrer: boolean }) {
  return (
    <Tableau>
      <thead>
        <tr>
          <Th>N°</Th>
          <Th>Intervenant</Th>
          <Th>Payé le</Th>
          <Th>Moyen</Th>
          <Th aligne="droite">Montant</Th>
          <Th aligne="droite"> </Th>
        </tr>
      </thead>
      <tbody>
        {bons.map((b) => (
          <tr key={b.id} className={b.annuleLe ? "opacity-60" : undefined}>
            <Td chiffres>
              {b.numero}
              {b.annuleLe && (
                <span className="ml-1.5 align-middle">
                  <Pastille>Annulé</Pastille>
                </span>
              )}
            </Td>
            <Td fort>
              {b.intervenant}
              <span className="block text-xs font-normal text-[var(--encre-faible)]">{b.annuleLe ? b.motifAnnulation : (b.affectation ?? b.qualification)}</span>
            </Td>
            <Td chiffres>{JOUR.format(b.payeLe)}</Td>
            <Td>
              {libelleMoyen(b.moyen)}
              {b.reference && <span className="chiffres block text-xs text-[var(--encre-faible)]">{b.reference}</span>}
            </Td>
            <Td aligne="droite" chiffres fort>
              <span className={b.annuleLe ? "line-through" : undefined}>{fmt(b.montant)}</span>
            </Td>
            <Td aligne="droite">
              <ActionsBonPaiement
                valeurs={{ id: b.id, numero: b.numero, intervenant: b.intervenant, montant: b.montant, moyen: b.moyen, reference: b.reference, notes: b.notes }}
                gestes={gestesBonPaiement({ annule: Boolean(b.annuleLe) }, { administrer })}
                fiche={<FicheBon b={b} />}
              />
            </Td>
          </tr>
        ))}
      </tbody>
    </Tableau>
  );
}

/**
 * Main-d'œuvre non collaboratrice.
 *
 * Un maçon sur un chantier n'ouvre jamais le logiciel, n'a pas de contrat à
 * durée indéterminée, pas de numéro CNPS et pas de bulletin de paie. Il est
 * payé à la journée, à la tâche ou au mètre carré. Le module de paie classique
 * ne sait pas le représenter — c'est pour cela qu'aucun ERP concurrent n'est
 * utilisable sur un chantier ivoirien.
 *
 * Le même écran sert bien au-delà du bâtiment : chauffeurs occasionnels en
 * livraison, serveurs extra au maquis, coiffeuses à la commission, ouvriers
 * saisonniers, mécaniciens à la tâche.
 */
export default async function PageIntervenants({ searchParams }: PageProps<"/rh/intervenants">) {
  const session = await exigerEntreprise();
  // Ni pointage ni bon n'est listé ici : pas de date utile, la recherche seule.
  const { q } = lireFiltresListe(await searchParams);
  const [gerer, supprimer, regler, administrerBons] = await Promise.all([
    peut("personnes.intervenant.gerer"),
    peut("personnes.fiche.supprimer"),
    peut("personnes.paiement.regler"),
    peut("personnes.paiement.administrer"),
  ]);
  const voitBons = regler || administrerBons;
  const tousBons = voitBons ? await listerBonsPaiement(session.organizationId) : [];
  const bons = tousBons.filter((b) => correspond(q, [b.numero, b.intervenant, b.code, b.reference, b.notes, b.affectation, b.motifAnnulation]));
  // Qui peut réactiver voit aussi les intervenants en off.
  const intervenants = await listerIntervenants(session.organizationId, gerer);
  const gestes = gerer || supprimer;

  // Indicateurs et formulaires portent sur tous les intervenants ; seuls les tableaux suivent la recherche.
  const affiches = intervenants.filter((i) =>
    correspond(q, [i.nom, i.code, i.qualification, i.telephone, i.affectation, LIBELLE_MODE[i.mode]]),
  );
  const chantiers = new Set(intervenants.map((i) => i.affectation ?? SANS_CHANTIER)).size;

  const parChantier = new Map<string, IntervenantAvecCompte[]>();
  for (const intervenant of affiches) {
    const cle = intervenant.affectation ?? SANS_CHANTIER;
    const equipe = parChantier.get(cle) ?? [];
    equipe.push(intervenant);
    parChantier.set(cle, equipe);
  }

  const totalDu = intervenants.reduce((somme, i) => somme + i.du, 0);
  const totalEngage = intervenants.reduce((somme, i) => somme + i.engage, 0);

  const options: OptionIntervenant[] = intervenants.map((i) => ({
    id: i.id,
    nom: i.nom,
    qualification: i.qualification,
    uniteLibelle: i.uniteLibelle,
    taux: i.taux,
    du: i.du,
    affectation: i.affectation,
  }));

  return (
    <>
      <EnTetePage
        titre="Intervenants"
        sousTitre="Main-d'œuvre payée à la journée, à la tâche ou à l'unité d'œuvre"
        actions={
          <>
            <FormulairePointage intervenants={options} chantiers={await chantiersOuverts(session.organizationId)} />
            <FormulaireIntervenant premier={intervenants.length === 0} />
          </>
        }
      />

      {intervenants.length === 0 ? (
        <EtatVide
          titre="Aucun intervenant"
          message="Le maçon, le manœuvre, le chauffeur occasionnel ou le serveur extra n'ouvrent pas le logiciel et n'ont pas de bulletin : ils ont un pointage, un taux et un bon de paiement. Ouvrez une fiche."
        />
      ) : (
        <>
          <section className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2">
            <CarteIndicateur
              libelle="Intervenants actifs"
              valeur={fmtEntier(intervenants.filter((i) => i.actif).length)}
              precision={`Sur ${chantiers} chantiers`}
            />
            <CarteIndicateur
              libelle="Main-d'œuvre engagée"
              valeur={fmtCompact(totalEngage)}
              unite={symboleDevise()}
              precision="Somme des pointages"
            />
            <CarteIndicateur
              libelle="Reste à régler"
              valeur={fmtCompact(totalDu)}
              unite={symboleDevise()}
              ton={totalDu > 0 ? "alerte" : "valide"}
              precision="Bons de paiement déduits"
            />
          </section>

          <div className="mb-5">
            <FormulaireBonPaiement intervenants={options} />
          </div>

          <Recherche
            chemin="/rh/intervenants"
            valeur={q}
            placeholder="Nom, code, qualification, chantier, téléphone…"
            resultats={q ? `${fmtEntier(affiches.length)} sur ${fmtEntier(intervenants.length)}` : undefined}
          />

          {affiches.length === 0 && (
            <EtatVide titre="Aucun intervenant ne répond" message="Retirez un mot de la recherche, ou cherchez par chantier ou qualification." />
          )}

          <div className="space-y-5">
            {[...parChantier.entries()].map(([chantier, equipe]) => {
              const engage = equipe.reduce((s, i) => s + i.engage, 0);
              const du = equipe.reduce((s, i) => s + i.du, 0);

              return (
                <section
                  key={chantier}
                  className="overflow-hidden rounded-xl border border-[var(--filet)] bg-[var(--surface)]"
                >
                  <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-4 py-3">
                    <div>
                      <h2 className="text-sm font-semibold">{chantier}</h2>
                      <p className="text-xs text-[var(--encre-faible)]">
                        {equipe.length} intervenant{equipe.length > 1 ? "s" : ""} ·{" "}
                        {fmt(engage)} {symboleDevise()} engagés
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-xs text-[var(--encre-faible)]">
                        Reste à régler
                      </p>
                      <p
                        className={`chiffres text-base font-bold ${du > 0 ? "text-alerte-600" : ""}`}
                      >
                        {fmt(du)}
                      </p>
                    </div>
                  </header>

                  <Tableau>
                    <thead>
                      <tr>
                        <Th>Intervenant</Th>
                        <Th>Qualification</Th>
                        <Th>Rémunération</Th>
                        <Th aligne="droite">Taux</Th>
                        <Th aligne="droite">Pointé</Th>
                        <Th aligne="droite">Engagé</Th>
                        <Th aligne="droite">Reste dû</Th>
                        {gestes && <Th aligne="droite">Fiche</Th>}
                      </tr>
                    </thead>
                    <tbody>
                      {equipe.map((intervenant) => (
                        <tr key={intervenant.id} className={intervenant.actif ? "" : "opacity-60"}>
                          <Td fort>
                            {intervenant.nom}
                            {!intervenant.actif && (
                              <span className="ml-1.5 align-middle">
                                <Pastille ton="alerte">En off</Pastille>
                              </span>
                            )}
                            <span className="chiffres block text-xs font-normal text-[var(--encre-faible)]">
                              {intervenant.telephone ?? intervenant.code}
                            </span>
                          </Td>
                          <Td>
                            <Pastille>{intervenant.qualification}</Pastille>
                          </Td>
                          <Td>
                            <span className="text-xs text-[var(--encre-douce)]">
                              {LIBELLE_MODE[intervenant.mode]}
                            </span>
                          </Td>
                          <Td aligne="droite" chiffres>
                            {fmt(intervenant.taux)}
                            <span className="block text-xs text-[var(--encre-faible)]">
                              / {intervenant.uniteLibelle}
                            </span>
                          </Td>
                          <Td aligne="droite" chiffres>
                            {fmtEntier(depuisQuantite(intervenant.pointe))}
                          </Td>
                          <Td aligne="droite" chiffres>
                            {fmt(intervenant.engage)}
                          </Td>
                          <Td aligne="droite" chiffres fort>
                            <span className={intervenant.du > 0 ? "text-alerte-600" : ""}>
                              {fmt(intervenant.du)}
                            </span>
                          </Td>
                          {gestes && (
                            <Td aligne="droite">
                              <ActionsFiche
                                type="intervenant"
                                id={intervenant.id}
                                libelle={intervenant.nom}
                                actif={intervenant.actif}
                                peutGerer={gerer}
                                peutSupprimer={supprimer}
                              />
                            </Td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </Tableau>
                </section>
              );
            })}
          </div>
        </>
      )}

      {voitBons && tousBons.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-1 text-sm font-semibold">
            Bons de paiement <span className="chiffres font-normal text-[var(--encre-faible)]">{q ? `${fmtEntier(bons.length)} sur ${fmtEntier(tousBons.length)}` : fmtEntier(tousBons.length)}</span>
          </h2>
          <p className="mb-3 text-xs text-[var(--encre-faible)]">
            Du plus récent au plus ancien. Un bon annulé reste visible, barré : il ne compte plus dans ce qui a été réglé.
            {administrerBons ? " Modifier le montant ou le moyen, annuler ou supprimer contrepasse l'écriture, datée du jour." : ""}
          </p>
          {bons.length ? (
            <TableBons bons={bons} administrer={administrerBons} />
          ) : (
            <EtatVide titre="Aucun bon ne répond" message="Cherchez par numéro, intervenant, référence ou chantier." />
          )}
        </section>
      )}

      <p className="mt-5 max-w-[70ch] text-xs text-[var(--encre-faible)]">
        Un intervenant ne reçoit pas de bulletin de paie mais un bon de paiement.
        Sa rémunération se ventile en 637 — personnel extérieur — et non en
        charges de personnel collaborateur : l&apos;y mêler gonflerait la masse
        salariale déclarée de gens qui ne figurent sur aucune déclaration CNPS.
        Un intervenant régularisé en contrat de travail conserve son historique.
      </p>
    </>
  );
}

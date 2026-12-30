import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import {
  BoutonAnnulerSanction,
  BoutonClasser,
  BoutonContester,
  BoutonDemander,
  BoutonLu,
  BoutonRecu,
  BoutonRepondre,
  BoutonRetirer,
  FormulaireExplications,
  FormulaireInspection,
  FormulaireRemise,
  FormulaireSanction,
  PiecesDossier,
} from "@/components/discipline/gestes";
import { PastilleDossier } from "@/components/discipline/liste-dossiers";
import { EnTetePage } from "@/components/ui/primitives";
import { parametre } from "@/lib/parametres";
import { dateLocale } from "@/lib/reglages";
import { accesDiscipline } from "@/modules/discipline/acces";
import { CATEGORIES, MODES_EXPLICATIONS, SANCTIONS, finReponse, peutConduire, peutEtreDecide, prescritApres, sanctionsPermises } from "@/modules/discipline/regles";
import { antecedentsDe, dossierPour, limiteDecision, piecesDuDossier, reglementEnVigueur } from "@/modules/discipline/requetes";
import { ajouterJours, heureLocale, jourLocal } from "@/modules/presences/calcul";

export const metadata: Metadata = { title: "Dossier disciplinaire" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QUAND = dateLocale({ dateStyle: "long", timeStyle: "short" });
const JOUR = dateLocale({ dateStyle: "long" });
const jour = (iso: string) => JOUR.format(new Date(`${iso}T12:00:00Z`));

function Etape({ titre, sousTitre, imprimer, children, gestes }: { titre: string; sousTitre?: string | null; imprimer?: string; children?: ReactNode; gestes?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--filet)] px-4 py-3">
        <div>
          <h2 className="font-bold">{titre}</h2>
          {sousTitre && <p className="text-xs text-[var(--encre-faible)]">{sousTitre}</p>}
        </div>
        {imprimer && (
          <Link href={imprimer} className="text-sm font-semibold text-marque-600 hover:underline">
            Imprimer et signer
          </Link>
        )}
      </div>
      <div className="space-y-3 px-4 py-3 text-sm">
        {children}
        {gestes && <div className="actions-ligne flex flex-wrap items-start gap-2 pt-1">{gestes}</div>}
      </div>
    </section>
  );
}

const Texte = ({ children }: { children: ReactNode }) => (
  <p className="whitespace-pre-wrap" translate="no">
    {children}
  </p>
);

/** Un dossier, étape par étape. La personne concernée y lit ce qui lui est adressé, jamais le rapport interne. */
export default async function PageDossier({ params }: PageProps<"/discipline/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const a = await accesDiscipline();
  const org = a.session.organizationId;
  const d = await dossierPour(org, a.acteur, id);
  if (!d) notFound();
  const maintenant = new Date();
  const aujourdhui = jourLocal(maintenant);
  const conduit = peutConduire(a.acteur, d);
  const permises = sanctionsPermises(a.acteur, d);
  const [pieces, limite, antecedents, reglement] = await Promise.all([
    piecesDuDossier(org, d),
    limiteDecision(org, d),
    d.concerne ? [] : antecedentsDe(org, d.employeeId, d.id, aujourdhui),
    conduit ? reglementEnVigueur(org) : true,
  ]);
  const du = (cote: "rapport" | "salarie") => pieces.filter((p) => p.cote === cote);
  const fin = finReponse(d);
  const aDecider = peutEtreDecide(d, maintenant);
  const ouvert = d.statut === "signale" || d.statut === "demande" || d.statut === "explique";
  const prescription = prescritApres(d.connuLe);
  const lettre = (piece: string) => `/imprimer/discipline/${d.id}?piece=${piece}`;

  return (
    <div className="mx-auto max-w-4xl">
      <EnTetePage titre={d.concerne ? "Dossier vous concernant" : d.nom} sousTitre={`${d.numero} · ${d.poste}`} />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <PastilleDossier d={d} />
        {ouvert && !d.concerne && (
          <span className={aujourdhui > prescription ? "font-semibold text-danger-600" : "text-[var(--encre-douce)]"}>
            {aujourdhui > prescription ? "Faits trop anciens pour être sanctionnés depuis le" : "Dernier jour pour sanctionner ces faits :"} {jour(prescription)}
          </span>
        )}
      </div>
      {conduit && ouvert && !reglement && (
        <p className="mb-4 rounded-xl bg-alerte-50 px-3 py-2.5 text-sm text-alerte-600">
          Aucun règlement intérieur en vigueur n&apos;est publié dans l&apos;application. Vérifiez qu&apos;il est affiché et en vigueur dans l&apos;entreprise avant de prononcer une sanction.
        </p>
      )}

      <div className="space-y-4">
        <Etape
          titre={d.concerne ? "Les faits" : "Rapport des faits"}
          sousTitre={d.signaleParNom ? `${d.signaleParNom} · ${QUAND.format(d.createdAt)}` : null}
          imprimer={d.concerne ? undefined : lettre("rapport")}
          gestes={
            d.statut === "signale" && !d.concerne ? (
              <>
                {conduit && aujourdhui <= prescription && <BoutonDemander id={d.id} heures={parametre("disciplineReponseHeures")} />}
                {conduit && <BoutonClasser id={d.id} />}
                {(d.signaleParUserId === a.acteur.userId || a.acteur.prononcer) && <BoutonRetirer id={d.id} />}
              </>
            ) : null
          }
        >
          <p className="font-medium">
            {CATEGORIES[d.categorie].libelle}, le {jour(d.faitsLe)}
            {d.lieu && <> ({d.lieu})</>}
          </p>
          <Texte>{d.faits}</Texte>
          {!d.concerne && (
            <dl className="grid gap-x-4 gap-y-1 text-[var(--encre-douce)] sm:grid-cols-[12rem_1fr]">
              <dt>Connus de l&apos;entreprise le</dt>
              <dd>{jour(d.connuLe)}</dd>
              {d.temoins && (
                <>
                  <dt>Témoins</dt>
                  <dd translate="no">{d.temoins}</dd>
                </>
              )}
              <dt>Sanction proposée</dt>
              <dd>{d.sanctionProposee ? SANCTIONS[d.sanctionProposee].libelle : "Aucune"}</dd>
            </dl>
          )}
          <PiecesDossier pieces={du("rapport")} />
          {d.statut === "signale" && !conduit && !d.concerne && <p className="text-[var(--encre-douce)]">Transmis à la direction, qui demande des explications ou classe le dossier.</p>}
        </Etape>

        {!d.concerne && antecedents.length > 0 && (
          <Etape titre="Sanctions récentes" sousTitre={`Moins de ${parametre("disciplineAntecedentMois")} mois : elles peuvent appuyer une nouvelle sanction`}>
            <ul className="space-y-1">
              {antecedents.map((x) => (
                <li key={x.id}>
                  <Link href={`/discipline/${x.id}`} className="font-semibold text-marque-600 hover:underline">
                    {x.numero}
                  </Link>{" "}
                  · {SANCTIONS[x.sanction].libelle} · {jour(x.prononceeLe)}
                </li>
              ))}
            </ul>
          </Etape>
        )}

        {d.demandeeLe && (
          <Etape
            titre="Demande d'explications"
            sousTitre={[d.demandeParNom, QUAND.format(d.demandeeLe)].filter(Boolean).join(" · ")}
            imprimer={lettre("demande")}
            gestes={
              d.statut === "demande" ? (
                <>
                  {(d.concerne || (conduit && d.remiseLe)) && <FormulaireExplications id={d.id} concerne={d.concerne} />}
                  {d.concerne && !d.remiseLe && <BoutonRecu id={d.id} />}
                  {conduit && !d.remiseLe && <FormulaireRemise id={d.id} jour={aujourdhui} heure={heureLocale(maintenant)} />}
                </>
              ) : null
            }
          >
            <p>
              {d.remiseLe && fin
                ? `Remise le ${QUAND.format(d.remiseLe)}. Réponse attendue avant le ${QUAND.format(fin)}.`
                : `Pas encore remise. Le délai de ${d.delaiHeures} heures commencera à la remise.`}
            </p>
            {d.concerne && d.statut === "demande" && (
              <p className="text-[var(--encre-douce)]">Répondez par écrit ici, ou oralement auprès de la direction. Un délégué du personnel ou un collègue de votre choix peut vous assister. Cette demande n&apos;est pas une sanction.</p>
            )}
          </Etape>
        )}

        {d.explications && (
          <Etape titre="Explications" sousTitre={[d.explicationsMode && MODES_EXPLICATIONS[d.explicationsMode], d.expliqueLe && QUAND.format(d.expliqueLe)].filter(Boolean).join(" · ")}>
            <Texte>{d.explications}</Texte>
            {d.assistePar && <p className="text-[var(--encre-douce)]">Avec l&apos;assistance de {d.assistePar}</p>}
            <PiecesDossier pieces={du("salarie")} />
          </Etape>
        )}

        {(d.statut === "demande" || d.statut === "explique") && !d.concerne && (
          <Etape
            titre="Décision"
            gestes={
              conduit ? (
                <>
                  {aDecider && aujourdhui <= prescription && (!limite || aujourdhui <= limite) && permises.length > 0 && (
                    <FormulaireSanction id={d.id} permises={permises} proposee={d.sanctionProposee} lourde={CATEGORIES[d.categorie].lourde} cdd={d.contrat === "cdd"} demain={ajouterJours(aujourdhui, 1)} />
                  )}
                  <BoutonClasser id={d.id} />
                </>
              ) : null
            }
          >
            <p>
              {!aDecider
                ? "La décision attend les explications de la personne, ou la fin du délai de réponse."
                : limite && aujourdhui > limite
                  ? `Le délai pour notifier une sanction est passé depuis le ${jour(limite)} : le dossier se classe sans suite.`
                  : limite
                    ? `Une sanction se notifie au plus tard le ${jour(limite)}.`
                    : ""}
            </p>
            {conduit && !a.acteur.prononcer && <p className="text-[var(--encre-douce)]">Votre délégation couvre l&apos;avertissement écrit. Une sanction plus lourde revient à la direction.</p>}
          </Etape>
        )}

        {d.statut === "classe" && (
          <Etape titre="Classé sans suite" sousTitre={[d.decideParNom, d.decideLe && QUAND.format(d.decideLe)].filter(Boolean).join(" · ")}>
            <Texte>{d.motifs}</Texte>
          </Etape>
        )}

        {d.sanction && d.decideLe && (
          <Etape
            titre={SANCTIONS[d.sanction].libelle}
            sousTitre={[d.decideParNom, QUAND.format(d.decideLe)].filter(Boolean).join(" · ")}
            imprimer={lettre("sanction")}
            gestes={
              d.statut === "sanctionne" ? (
                <>
                  {d.concerne && !d.lueLe && <BoutonLu id={d.id} />}
                  {d.concerne && !d.recoursLe && <BoutonContester id={d.id} jours={parametre("disciplineRecoursJours")} />}
                  {conduit && !d.inspectionLe && <FormulaireInspection id={d.id} jour={aujourdhui} />}
                  {conduit && a.acteur.prononcer && <BoutonAnnulerSanction id={d.id} />}
                </>
              ) : null
            }
          >
            {d.annuleLe && (
              <p className="rounded-xl bg-[var(--surface-creuse)] px-3 py-2.5">
                <strong>Sanction annulée le {QUAND.format(d.annuleLe)}.</strong> {d.annuleMotif}
              </p>
            )}
            {d.miseAPiedDebut && d.miseAPiedFin && (
              <p className="font-medium">
                Du {jour(d.miseAPiedDebut)} au {jour(d.miseAPiedFin)}, sans salaire{!d.concerne && d.congeNumero && ` (absence ${d.congeNumero})`}
              </p>
            )}
            {d.fauteLourde && <p className="font-medium">Pour faute lourde</p>}
            <Texte>{d.motifs}</Texte>
            <p className="text-[var(--encre-douce)]">{d.lueLe ? `Lue par la personne le ${QUAND.format(d.lueLe)}.` : d.concerne ? "Confirmez votre lecture : ce n'est pas accepter la décision." : "La personne n'a pas encore confirmé sa lecture."}</p>
            {!d.concerne && <p className={d.inspectionLe ? "text-[var(--encre-douce)]" : "font-medium text-alerte-600"}>{d.inspectionLe ? `Copie à l'inspection du travail le ${jour(d.inspectionLe)}.` : "Copie à remettre à l'inspection du travail, et au délégué du personnel s'il y en a un."}</p>}
          </Etape>
        )}

        {d.recours && d.recoursLe && (
          <Etape
            titre="Réclamation"
            sousTitre={`${QUAND.format(d.recoursLe)} · réponse attendue avant le ${jour(ajouterJours(jourLocal(d.recoursLe), parametre("disciplineRecoursJours")))}`}
            gestes={conduit && a.acteur.prononcer && !d.recoursReponseLe && d.statut === "sanctionne" ? <BoutonRepondre id={d.id} /> : null}
          >
            <Texte>{d.recours}</Texte>
            {d.recoursReponse && d.recoursReponseLe && (
              <div className="rounded-xl bg-[var(--surface-creuse)] px-3 py-2.5">
                <p className="mb-1 font-semibold">Réponse du {QUAND.format(d.recoursReponseLe)}</p>
                <Texte>{d.recoursReponse}</Texte>
              </div>
            )}
          </Etape>
        )}
      </div>
    </div>
  );
}

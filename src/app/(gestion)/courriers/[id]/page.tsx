import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BoutonEnvoyer, BoutonImputer, BoutonOriginal, BoutonRemettre, BoutonReprendre, BoutonRetirer, BoutonSoumettre, GestesExamenCourrier, GestesImputation } from "@/components/courriers/gestes-courrier";
import { TON_IMPUTATION } from "@/components/courriers/liste-courriers";
import { CourrierDocument } from "@/components/impression/courrier-document";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { Pastille } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { identiteEntreprise } from "@/lib/identite";
import { departementsPossibles } from "@/modules/besoins/requetes";
import { courrierLisible } from "@/modules/courriers/acces";
import { aujourdhuiPour, personnesParDepartement, type Envoi, type FicheCourrier, type Imputation } from "@/modules/courriers/donnees";
import { CANAUX_ENVOI, enRetard, gestesCourrier, gestesExamen, LIBELLE_ACTION_COURRIER, LIBELLE_IMPUTATION, peutReprendre, peutTraiter, PRIORITES, resumeSuivi } from "@/modules/courriers/regles";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { dateLocale, deLaDirection } from "@/lib/reglages";

export const metadata: Metadata = { title: "Courrier" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MOMENT = dateLocale({ dateStyle: "medium", timeStyle: "short" });
const LIEN = "h-cible inline-flex items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]";
const CARTE = "rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm";

/** Fiche d'un courrier : la feuille, sa signature, et ce que chaque département en a fait. */
export default async function PageCourrier({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l = UUID.test(id) ? await courrierLisible(id) : null;
  if (!l) notFound();
  const { acteur, fiche, vu, org } = l;
  const c = fiche.courrier;
  const gestes = gestesCourrier(acteur, vu, fiche.transmis);
  const examen = gestesExamen(acteur, vu);
  const valide = c.statut === "valide";
  const etat = resumeSuivi([], false, false, c.statut, c.motifRenvoi !== null);
  const [identite, departements, personnes, aujourdhui, visas, origine] = await Promise.all([
    identiteEntreprise(org),
    departementsPossibles(org),
    gestes.imputer ? personnesParDepartement(org) : [],
    aujourdhuiPour(org),
    visasDeFiche(l.visee),
    // Une réponse pas encore remise : l'imputation à laquelle elle répondrait.
    fiche.repondA && !fiche.remisEnReponse && gestes.modifier ? courrierLisible(fiche.repondA.id) : null,
  ]);
  const aRemettre = origine?.fiche.imputations.find((i) => peutTraiter(acteur, origine.vu, i));
  const dejaImputes = new Set(fiche.imputations.map((i) => i.serviceId));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight">{c.objet}</h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-[var(--encre-faible)]">
            <span className="chiffres">{c.numero}</span>
            {fiche.auteur && <span>par {fiche.auteur}</span>}
            {!valide && <Pastille ton={etat.ton}>{etat.libelle}</Pastille>}
            {c.confidentiel && <Pastille ton="alerte">Confidentiel</Pastille>}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {gestes.retirer && <BoutonRetirer id={id} numero={c.numero} />}
          {gestes.modifier && (
            <Link href={`/courriers/${id}/modifier`} className={LIEN}>
              Modifier
            </Link>
          )}
          {gestes.reprendre && !examen.renvoyer && <BoutonReprendre id={id} valide={valide} />}
          {gestes.imprimer && (
            <Link href={`/imprimer/courrier/${id}`} className={LIEN}>
              Imprimer
            </Link>
          )}
          {gestes.envoyer && <BoutonEnvoyer id={id} />}
          {gestes.imputer && <BoutonImputer id={id} departements={departements.filter((d) => !dejaImputes.has(d.id))} personnes={personnes} aujourdhui={aujourdhui} />}
          {gestes.soumettre && <BoutonSoumettre id={id} direct={acteur.estPdg && c.redigeParUserId === acteur.userId} />}
        </div>
      </div>

      {(examen.verifier || examen.valider) && (
        <section className="mb-4 rounded-2xl border border-marque-500 bg-[var(--surface)] p-4 shadow-sm print:hidden">
          <h2 className="font-semibold">{c.statut === "a_verifier" ? "Vérifier la conformité" : "Validation définitive"}</h2>
          <p className="mt-1 text-sm text-[var(--encre-douce)]">
            {c.statut === "a_verifier" ? "Relisez le destinataire, l'objet, le texte et le signataire. Déclaré conforme, le courrier passe à la validation." : "Une fois validé, le courrier peut s'imprimer et partir chez son destinataire."}
          </p>
          <GestesExamenCourrier id={id} version={c.version} gestes={examen} />
        </section>
      )}

      <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_18rem]">
        <aside className="flex flex-wrap items-start gap-4 *:min-w-0 *:flex-1 *:basis-72 2xl:order-2 2xl:flex-col 2xl:items-stretch 2xl:*:flex-none 2xl:*:basis-auto">
          <Examen fiche={fiche} />
          {aRemettre && valide && (
            <section className={CARTE}>
              <h2 className="font-semibold">Réponse au {fiche.repondA!.numero}</h2>
              <p className="mb-3 mt-1 text-sm text-[var(--encre-douce)]">Faites signer si besoin, puis remettez-la : elle clôt le courrier reçu.</p>
              <BoutonRemettre imputationId={aRemettre.id} courrierId={id} a={origine!.fiche.auteur ?? "l'expéditeur"} />
            </section>
          )}
          <section className={CARTE}>
            <h2 className="font-semibold">Suivi</h2>
            {fiche.repondA && (
              <p className="mt-2 text-sm">
                En réponse au{" "}
                <Link href={`/courriers/${fiche.repondA.id}`} className="chiffres font-semibold text-marque-600 hover:underline">
                  {fiche.repondA.numero}
                </Link>
                {fiche.remisEnReponse && ", remise."}
              </p>
            )}
            {fiche.imputations.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--encre-douce)]">{fiche.envois.length > 0 || fiche.remisEnReponse ? "Imputé à aucun département." : valide ? "Pas encore transmis. Imprimez-le, envoyez-le, ou imputez-le à un département." : "Pas encore transmis."}</p>
            ) : (
              <ul className="divide-y divide-[var(--filet)]">
                {fiche.imputations.map((i) => (
                  <li key={i.id} className="py-3">
                    <SuiviImputation i={i} aujourdhui={aujourdhui} />
                    <GestesImputation id={i.id} statut={i.statut} serviceId={i.serviceId} traiter={peutTraiter(acteur, vu, i)} reprendre={peutReprendre(acteur, vu, i)} departements={departements} />
                  </li>
                ))}
              </ul>
            )}
          </section>
          {c.originalChemin && (
            <section className={CARTE}>
              <h2 className="font-semibold">Fichier d&apos;origine</h2>
              <div className="mt-1">
                <BoutonOriginal id={id} nom={c.originalNom ?? "Fichier importé"} type={c.originalType} />
              </div>
            </section>
          )}
          {fiche.envois.length > 0 && (
            <section className={CARTE}>
              <h2 className="font-semibold">Envois</h2>
              <ul className="mt-2 space-y-2">
                {fiche.envois.map((e) => (
                  <LigneEnvoi key={e.id} e={e} />
                ))}
              </ul>
            </section>
          )}
        </aside>
        <div className="min-w-0">
          {valide ? (
            <>
              <BarreVisas etat={visas} />
              <ApercuA4>
                <CourrierDocument courrier={c} identite={identite} cases={visas.cases} />
              </ApercuA4>
            </>
          ) : (
            <>
              <div className="relative overflow-hidden print:hidden">
                <ApercuA4>
                  <CourrierDocument courrier={c} identite={identite} cases={visas.cases} />
                </ApercuA4>
                <p aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <span className="-rotate-45 whitespace-nowrap text-5xl font-black uppercase tracking-widest text-danger-600 opacity-20 sm:text-7xl">Non validé</span>
                </p>
              </div>
              <p className="hidden print:block">Ce courrier n&apos;est pas encore validé : il ne s&apos;imprime qu&apos;après.</p>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** Les deux regards avant la sortie, et leur histoire. */
function Examen({ fiche }: { fiche: FicheCourrier }) {
  const c = fiche.courrier;
  // Transmis avant que l'examen n'existe : rien à raconter.
  if (c.statut === "valide" && fiche.etapes.length === 0) return null;
  const pas = [
    { titre: "Vérification de conformité", fait: c.verifieLe !== null, passe: c.valideLe !== null && c.verifieLe === null, enCours: c.statut === "a_verifier" },
    { titre: `Validation ${deLaDirection()}`, fait: c.valideLe !== null, passe: false, enCours: c.statut === "a_valider" },
  ];
  return (
    <section className={CARTE}>
      <h2 className="font-semibold">Examen</h2>
      {c.motifRenvoi && (
        <p className="mt-2 whitespace-pre-line rounded-lg bg-alerte-50 px-3 py-2 text-sm text-alerte-600">
          <span className="block font-semibold">À corriger</span>
          <span translate="no">{c.motifRenvoi}</span>
        </p>
      )}
      <ol className="mt-2 space-y-2 text-sm">
        {pas.map((p) => (
          <li key={p.titre} className="flex flex-wrap items-center gap-1.5">
            <span className="mr-auto">{p.titre}</span>
            <Pastille ton={p.fait ? "valide" : p.enCours ? "alerte" : "neutre"}>{p.fait ? "Fait" : p.enCours ? "En attente" : p.passe ? "Non requise" : "À venir"}</Pastille>
          </li>
        ))}
      </ol>
      {c.statut !== "valide" && <p className="mt-3 text-sm text-[var(--encre-douce)]">L&apos;impression et l&apos;envoi s&apos;ouvrent après la validation.</p>}
      {fiche.etapes.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-marque-600">Historique</summary>
          <ul className="mt-2 space-y-2">
            {fiche.etapes.map((e) => (
              <li key={e.id}>
                {LIBELLE_ACTION_COURRIER[e.action]}
                <span className="block text-xs text-[var(--encre-faible)]">
                  {e.par ?? "Compte supprimé"}, {MOMENT.format(e.le)}
                </span>
                {e.commentaire && <span translate="no" className="block whitespace-pre-line text-[var(--encre-douce)]">« {e.commentaire} »</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function SuiviImputation({ i, aujourdhui }: { i: Imputation; aujourdhui: string }) {
  return (
    <div className="text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-auto font-semibold">{i.departement}</span>
        {i.priorite !== "normale" && i.statut !== "traite" && <Pastille ton={i.priorite === "urgente" ? "danger" : "alerte"}>{PRIORITES[i.priorite]}</Pastille>}
        <Pastille ton={TON_IMPUTATION[i.statut]}>{LIBELLE_IMPUTATION[i.statut]}</Pastille>
      </div>
      {i.destinataire && <p className="text-[var(--encre-douce)]">À l&apos;attention de {i.destinataire}</p>}
      {i.instructions && <p className="mt-1 whitespace-pre-line">« {i.instructions} »</p>}
      {i.delaiReponse && i.statut !== "traite" && <p className={enRetard(i, aujourdhui) ? "mt-1 font-semibold text-danger-600" : "mt-1 text-[var(--encre-douce)]"}>Réponse attendue le {fmtDateIso(i.delaiReponse)}</p>}
      <p className="mt-1 text-xs text-[var(--encre-faible)]">
        Imputé par {i.imputePar ?? "un compte supprimé"}, {MOMENT.format(i.imputeLe)}
        {i.recuLe && (
          <span className="block">
            Reçu par {i.recuPar ?? "un compte supprimé"}, {MOMENT.format(i.recuLe)}
          </span>
        )}
        {i.traiteLe && (
          <span className="block">
            Traité par {i.traitePar ?? "un compte supprimé"}, {MOMENT.format(i.traiteLe)}
          </span>
        )}
      </p>
      {i.reponse && <p className="mt-2 whitespace-pre-line rounded-lg bg-[var(--surface-creuse)] px-3 py-2">{i.reponse}</p>}
      {i.reponseCourrierId && (
        <Link href={`/courriers/${i.reponseCourrierId}`} className="mt-1 inline-block font-semibold text-marque-600 hover:underline">
          Lire la réponse
        </Link>
      )}
    </div>
  );
}

function LigneEnvoi({ e }: { e: Envoi }) {
  return (
    <li className="text-sm">
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="mr-auto min-w-0 break-all font-medium">{e.destinataire}</span>
        <Pastille ton={e.statut === "envoye" ? "valide" : "danger"}>{e.statut === "envoye" ? "Envoyé" : "Échec"}</Pastille>
      </span>
      <span className="block text-xs text-[var(--encre-faible)]">
        {CANAUX_ENVOI[e.canal]} · {e.par ?? "Compte supprimé"}, {MOMENT.format(e.le)}
        {e.raison && <span className="block text-danger-600">{e.raison}</span>}
      </span>
    </li>
  );
}

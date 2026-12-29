import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BoutonEnvoyer, BoutonImputer, BoutonOriginal, BoutonRemettre, BoutonRetirer, GestesImputation } from "@/components/courriers/gestes-courrier";
import { TON_IMPUTATION } from "@/components/courriers/liste-courriers";
import { CourrierDocument } from "@/components/impression/courrier-document";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { Pastille } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { identiteEntreprise } from "@/lib/identite";
import { departementsPossibles } from "@/modules/besoins/requetes";
import { courrierLisible } from "@/modules/courriers/acces";
import { aujourdhuiPour, personnesParDepartement, type Envoi, type Imputation } from "@/modules/courriers/donnees";
import { CANAUX_ENVOI, enRetard, gestesCourrier, LIBELLE_IMPUTATION, peutReprendre, peutTraiter, PRIORITES } from "@/modules/courriers/regles";
import { visasDeFiche } from "@/modules/documents/visas/ecran";

export const metadata: Metadata = { title: "Courrier" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MOMENT = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Abidjan" });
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
          <Link href={`/imprimer/courrier/${id}`} className={LIEN}>
            Imprimer
          </Link>
          {gestes.envoyer && <BoutonEnvoyer id={id} />}
          {gestes.imputer && <BoutonImputer id={id} departements={departements.filter((d) => !dejaImputes.has(d.id))} personnes={personnes} aujourdhui={aujourdhui} />}
        </div>
      </div>

      <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_18rem]">
        <aside className="flex flex-wrap items-start gap-4 *:min-w-0 *:flex-1 *:basis-72 2xl:order-2 2xl:flex-col 2xl:items-stretch 2xl:*:flex-none 2xl:*:basis-auto">
          {aRemettre && (
            <section className={CARTE}>
              <h2 className="font-semibold">Réponse au {fiche.repondA!.numero}</h2>
              <p className="mb-3 mt-1 text-sm text-[var(--encre-douce)]">Relisez, faites signer si besoin, puis remettez-la : elle clôt le courrier reçu.</p>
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
              <p className="mt-2 text-sm text-[var(--encre-douce)]">{fiche.envois.length > 0 || fiche.remisEnReponse ? "Imputé à aucun département." : "Pas encore transmis. Imprimez-le, envoyez-le, ou imputez-le à un département."}</p>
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
          <BarreVisas etat={visas} />
          <ApercuA4>
            <CourrierDocument courrier={c} identite={identite} cases={visas.cases} />
          </ApercuA4>
        </div>
      </div>
    </>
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

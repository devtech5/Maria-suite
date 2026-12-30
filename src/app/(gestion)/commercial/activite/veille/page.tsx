import type { Metadata } from "next";
import Link from "next/link";

import { GestesRepere, RepererChantier } from "@/components/activite-commerciale/formulaires";
import { AccesRefuse } from "@/components/coque/acces-refuse";
import { CarteIndicateur, EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { fmt, fmtDateIso } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { accesActivite } from "@/modules/activite-commerciale/acces";
import { LIBELLE_SOURCE, LIBELLE_STADE, LIBELLE_STATUT_REPERAGE, alerteEcheance, reperageOuvert, type StatutReperage } from "@/modules/activite-commerciale/regles";
import { commerciauxSuivis, listerReperes, optionsJournal } from "@/modules/activite-commerciale/requetes";
import { aujourdhuiPour } from "@/modules/crm/requetes";

export const metadata: Metadata = { title: "Veille chantiers" };

const TON: Record<StatutReperage, "alerte" | "marque" | "valide" | "neutre"> = { a_qualifier: "alerte", qualifie: "marque", converti: "valide", ecarte: "neutre" };

const VUES = [
  { cle: "ouverts", libelle: "En veille" },
  { cle: "converti", libelle: "Devenus des affaires" },
  { cle: "ecarte", libelle: "Écartés" },
] as const;

export default async function PageVeille({ searchParams }: PageProps<"/commercial/activite/veille">) {
  const a = await accesActivite();
  if (!a.affaires) return <AccesRefuse droit="commercial.prospection.planifier" />;
  const org = a.session.organizationId;
  const [demande, aujourdhui, tous, options, equipe] = await Promise.all([searchParams, aujourdhuiPour(org), listerReperes(org), optionsJournal(org), a.superviser ? commerciauxSuivis(org) : null]);
  const vue = VUES.find((v) => v.cle === demande.vue)?.cle ?? "ouverts";
  const visibles = tous.filter((r) => a.voit(r));
  const ouverts = visibles.filter((r) => reperageOuvert(r.statut));
  const liste = vue === "ouverts" ? ouverts : visibles.filter((r) => r.statut === vue);
  const presses = ouverts.filter((r) => alerteEcheance(r, aujourdhui) !== null).length;
  const convertis = visibles.filter((r) => r.statut === "converti").length;

  return (
    <>
      <EnTetePage
        titre="Veille chantiers"
        sousTitre="Permis de construire, appels d'offres et chantiers vus en tournée, avant qu'ils deviennent des affaires"
        actions={<RepererChantier aujourdhui={aujourdhui} commerciaux={equipe} />}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CarteIndicateur libelle="En veille" valeur={String(ouverts.length)} />
        <CarteIndicateur libelle="Montant estimé" valeur={fmt(ouverts.reduce((s, r) => s + r.montantEstime, 0))} unite={symboleCourt()} />
        <CarteIndicateur libelle="Échéance sous 7 jours" valeur={String(presses)} ton={presses ? "danger" : "neutre"} precision="Ou déjà passée" />
        <CarteIndicateur libelle="Devenus des affaires" valeur={String(convertis)} ton="valide" />
      </div>
      <nav aria-label="Vues" className="mb-4 flex flex-wrap gap-1.5">
        {VUES.map((v) => (
          <Link
            key={v.cle}
            href={v.cle === "ouverts" ? "/commercial/activite/veille" : `/commercial/activite/veille?vue=${v.cle}`}
            aria-current={vue === v.cle ? "page" : undefined}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold ${vue === v.cle ? "border-marque-600 bg-marque-600 text-white" : "border-[var(--filet)] bg-[var(--surface)] hover:bg-[var(--surface-creuse)]"}`}
          >
            {v.libelle}
          </Link>
        ))}
      </nav>
      {liste.length === 0 ? (
        <EtatVide
          titre={vue === "ouverts" ? "Aucun chantier en veille" : "Rien ici"}
          message="Un panneau de permis de construire, un avis d'appel d'offres, une grue au coin de la rue : repérez le chantier, puis qualifiez-le et créez l'affaire."
        />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {liste.map((r) => {
            const alerte = alerteEcheance(r, aujourdhui);
            return (
              <li key={r.id} className="flex flex-col gap-2.5 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="chiffres text-xs text-[var(--encre-faible)]">
                      {r.numero} · repéré le {fmtDateIso(r.repereLe)}
                    </p>
                    <h2 className="font-semibold">{r.intitule}</h2>
                    {r.lieu && <p className="text-sm text-[var(--encre-douce)]">{r.lieu}</p>}
                  </div>
                  <Pastille ton={TON[r.statut]}>{LIBELLE_STATUT_REPERAGE[r.statut]}</Pastille>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Pastille>{LIBELLE_SOURCE[r.source]}</Pastille>
                  <Pastille>{LIBELLE_STADE[r.stade]}</Pastille>
                  {r.reference && <span className="chiffres text-xs text-[var(--encre-faible)]">{r.reference}</span>}
                </div>
                <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
                  {r.maitreOuvrage && (
                    <div>
                      <dt className="text-xs text-[var(--encre-faible)]">Maître d&apos;ouvrage</dt>
                      <dd>
                        {r.maitreOuvrage}
                        {r.telephone && (
                          <a href={`tel:${r.telephone.replace(/[^\d+]/g, "")}`} className="chiffres block text-marque-600 hover:underline">
                            {r.telephone}
                          </a>
                        )}
                      </dd>
                    </div>
                  )}
                  {r.prescripteur && (
                    <div>
                      <dt className="text-xs text-[var(--encre-faible)]">Architecte ou bureau d&apos;études</dt>
                      <dd>{r.prescripteur}</dd>
                    </div>
                  )}
                  {r.montantEstime > 0 && (
                    <div>
                      <dt className="text-xs text-[var(--encre-faible)]">Montant estimé</dt>
                      <dd className="chiffres font-semibold">{fmt(r.montantEstime)} {symboleCourt()}</dd>
                    </div>
                  )}
                  {r.dateLimite && (
                    <div>
                      <dt className="text-xs text-[var(--encre-faible)]">Offre à remettre avant le</dt>
                      <dd className={`chiffres ${alerte ? "font-semibold text-danger-600" : ""}`}>
                        {fmtDateIso(r.dateLimite)}
                        {alerte === "passee" && " (passée)"}
                      </dd>
                    </div>
                  )}
                  {a.superviser && (
                    <div>
                      <dt className="text-xs text-[var(--encre-faible)]">Commercial</dt>
                      <dd>{r.commercial ?? "Non attribué"}</dd>
                    </div>
                  )}
                </dl>
                {r.notes && <p className="whitespace-pre-line text-sm text-[var(--encre-douce)]">{r.notes}</p>}
                {r.statut === "ecarte" && r.motifEcart && <p className="text-sm text-[var(--encre-douce)]">Écarté : {r.motifEcart}</p>}
                <div className="actions-ligne mt-auto flex flex-wrap items-center gap-2 pt-1">
                  {r.affaireNumero && (
                    <Link href={`/commercial/affaires#affaire-${r.affaireId}`} className="text-sm font-semibold text-marque-600 hover:underline">
                      Affaire {r.affaireNumero}
                    </Link>
                  )}
                  <GestesRepere repere={r} aujourdhui={aujourdhui} commerciaux={equipe} clients={options.clients} creerClient={a.gererClients} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

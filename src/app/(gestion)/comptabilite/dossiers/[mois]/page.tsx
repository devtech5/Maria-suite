import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { NoteDossier, ReprendreDossier } from "@/components/comptabilite/dossier";
import { TableauRapport } from "@/components/rapports/tableau-rapport";
import { EnTetePage } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { fmt, fmtDateIso } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { chantiersRentabilite, resteAImputer } from "@/modules/comptabilite/chantiers";
import { dossierMensuel } from "@/modules/comptabilite/dossier";
import { NUMERO_NOTE, SECTIONS_DOSSIER, TITRE_NOTE, bornesDuMois, chiffresCles, moisValide, sectionOuverte } from "@/modules/comptabilite/dossier-regles";
import { libelleMois } from "@/modules/paie/calcul";

export const metadata: Metadata = { title: "Dossier mensuel" };

/** Le dossier d'un mois : chiffres de tête, huit états, note du comptable. */
export default async function PageDossier({ params }: PageProps<"/comptabilite/dossiers/[mois]">) {
  const { mois } = await params;
  const aujourdhui = new Date().toISOString().slice(0, 10);
  if (!moisValide(mois) || mois > aujourdhui.slice(0, 7)) notFound();
  const session = await exigerEntreprise();
  const org = session.organizationId;
  const [dossier, droits] = await Promise.all([dossierMensuel(org, mois, aujourdhui), droitsActifs()]);
  const transmis = dossier.transmisLe !== null;
  const gerer = droits.has("comptabilite.ecriture.enregistrer");
  const [aImputer, chantiers] = !transmis && gerer ? await Promise.all([resteAImputer(org), chantiersRentabilite(org, { au: bornesDuMois(mois).au })]) : [null, []];
  const sansBudget = chantiers.filter((c) => c.sansBudget);
  const etats = new Map(dossier.contenu.map((e) => [e.cle, e]));
  const libelle = libelleMois(mois);
  const lien = "font-semibold underline";

  return (
    <>
      <Link href="/comptabilite/dossiers" className="mb-2 inline-block text-sm text-marque-600 hover:underline">
        ← Dossiers mensuels
      </Link>
      <EnTetePage
        titre={`Dossier de ${libelle}`}
        sousTitre={
          transmis
            ? `Transmis le ${fmtDateIso(dossier.transmisLe!.toISOString().slice(0, 10))}${dossier.transmisPar ? ` par ${dossier.transmisPar}` : ""} · chiffres figés à cette date`
            : "Pas encore transmis · chiffres calculés à l'instant"
        }
        actions={
          <div className="flex flex-wrap items-start gap-2">
            {transmis && gerer && <ReprendreDossier mois={mois} libelle={libelle} />}
            <Link href={`/imprimer/dossier-mensuel/${mois}`} className="h-cible inline-flex items-center rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white hover:bg-marque-700">
              Imprimer ou enregistrer en PDF
            </Link>
          </div>
        }
      />

      {aImputer && (aImputer.nombre > 0 || sansBudget.length > 0) && (
        <div role="status" className="mb-5 rounded-xl border-l-4 border-or-500 bg-alerte-50 px-4 py-3 text-sm text-alerte-600">
          <strong className="font-semibold">À vérifier avant de transmettre.</strong>{" "}
          {aImputer.nombre > 0 && (
            <>
              <Link href="/comptabilite/chantiers/imputer" className={lien}>
                {aImputer.nombre} pièce{aImputer.nombre > 1 ? "s" : ""} sans chantier
              </Link>
              {" "}pour {fmt(aImputer.montant)} {symboleCourt()}.{" "}
            </>
          )}
          {sansBudget.length > 0 && (
            <Link href="/comptabilite/chantiers" className={lien}>
              {sansBudget.length} chantier{sansBudget.length > 1 ? "s" : ""} sans budget
            </Link>
          )}
        </div>
      )}

      <dl className="mb-6 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-3">
        {chiffresCles(dossier.contenu).map((c) => (
          <div key={c.libelle} className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] px-4 py-3">
            <dt className="text-xs text-[var(--encre-faible)]">{c.libelle}</dt>
            <dd className={`chiffres mt-0.5 text-lg font-bold sm:text-xl ${c.montant < 0 ? "text-danger-600" : ""}`}>
              {fmt(c.montant)} <span className="text-xs font-medium text-[var(--encre-faible)]">{symboleCourt()}</span>
            </dd>
          </div>
        ))}
      </dl>

      <div className="space-y-7">
        {SECTIONS_DOSSIER.map((s) => (
          <section key={s.numero}>
            <h2 className="mb-2 text-base font-semibold">
              {s.numero}. {s.titre}
            </h2>
            <div className="space-y-4">
              {!sectionOuverte(s, droits) && <p className="text-sm text-[var(--encre-faible)]">Cet état demande le droit de préparer la paie.</p>}
              {(sectionOuverte(s, droits) ? s.rapports : []).map((cle) => {
                const etat = etats.get(cle);
                return (
                  <div key={cle}>
                    {s.rapports.length > 1 && <h3 className="mb-1.5 text-sm font-medium text-[var(--encre-douce)]">{etat?.titre}</h3>}
                    {etat?.resultat ? (
                      <TableauRapport resultat={etat.resultat} />
                    ) : (
                      <p role="alert" className="rounded-lg bg-danger-50 px-3 py-2 text-sm font-medium text-danger-600">
                        Cet état n&apos;a pas pu être calculé.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        <section>
          <h2 className="mb-2 text-base font-semibold">
            {NUMERO_NOTE}. {TITRE_NOTE}
          </h2>
          {gerer && !transmis ? (
            <NoteDossier key={dossier.note} mois={mois} libelle={libelle} note={dossier.note} termine={mois < aujourdhui.slice(0, 7)} />
          ) : (
            <p className="whitespace-pre-line rounded-2xl border border-[var(--filet)] bg-[var(--surface)] px-4 py-3 text-sm leading-relaxed">{dossier.note || "Pas encore rédigée."}</p>
          )}
        </section>
      </div>
    </>
  );
}

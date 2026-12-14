import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PapierEnTete, TitreDocument, PiedDocument } from "@/components/impression/entete-document";
import { ApercuA4, FeuilleA4 } from "@/components/impression/feuille-a4";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { fmt } from "@/lib/format";
import { identiteEntreprise } from "@/lib/identite";
import { montantEnLettres } from "@/lib/lettres";
import { clePoste } from "@/modules/personnes/postes";
import { titulairesDesPostes } from "@/modules/personnes/referentiel-postes";
import { NATURES_BON } from "@/modules/tresorerie/calcul";
import { avanceTresorerie } from "@/modules/tresorerie/requetes";

export const metadata: Metadata = { title: "Avance au personnel" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Abidjan vit à UTC toute l'année : l'heure affichée est celle du bureau. */
const MOMENT = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

/** Les postes dont les titulaires visent l'avance : leur nom s'imprime dans la case. */
const POSTE_COMPTABLE = "Comptable";
const POSTE_PDG = "PDG";

/** Ce qui reste à porter à la main dans la case : le nom quand le logiciel ne le connaît pas. */
function mentionVisa(nomConnu: boolean, cachet: boolean): string {
  if (nomConnu) return cachet ? "Signature et cachet" : "Signature";
  return cachet ? "Nom, signature et cachet" : "Nom et signature";
}

/**
 * Avance au personnel au format A4, affichée DANS l'application : la coque
 * de gestion reste autour à l'écran et disparaît à l'impression. C'est la
 * pièce que signe le collaborateur qui reçoit l'argent : montant en chiffres
 * et en lettres, objet, échéance, puis ce qui a déjà été justifié ou rendu
 * et le reste à régulariser. Cases de visa nommées d'après le Personnel et
 * datées du jour de la remise.
 *
 * Même règle de lecture que la liste des avances : `tresorerie.consulter` ou
 * `tresorerie.avance.administrer`.
 */
export default async function ApercuAvance({ params }: PageProps<"/tresorerie/caisse/avances/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const [consulter, administrer] = await Promise.all([peut("tresorerie.consulter"), peut("tresorerie.avance.administrer")]);
  if (!consulter && !administrer) notFound();

  const [a, identite, titulaires] = await Promise.all([
    avanceTresorerie(session.organizationId, id),
    identiteEntreprise(session.organizationId),
    titulairesDesPostes(session.organizationId, [POSTE_COMPTABLE, POSTE_PDG]),
  ]);
  if (!a) notFound();
  const annulee = a.annuleLe !== null;
  const statut = annulee ? "Annulée" : a.statut === "soldee" ? "Soldée" : "Ouverte, à régulariser";

  const lignes: { titre: string; valeur: string }[] = [
    { titre: "Bénéficiaire", valeur: a.beneficiaireQualite ? `${a.beneficiaire} (${a.beneficiaireQualite})` : a.beneficiaire },
    { titre: "Caisse", valeur: a.caisse },
    { titre: "Objet", valeur: a.motif },
    { titre: "À régulariser avant le", valeur: a.echeance ? JOUR.format(new Date(`${a.echeance}T00:00:00Z`)) : "Aucune échéance" },
    { titre: "Remise", valeur: `${MOMENT.format(a.remiseLe)}${a.remisePar ? `, par ${a.remisePar}` : ""}` },
    { titre: "Écriture de remise", valeur: a.ecriture },
  ];
  if (a.annuleLe) {
    lignes.push({ titre: "Annulée le", valeur: `${MOMENT.format(a.annuleLe)}${a.motifAnnulation ? ` — ${a.motifAnnulation}` : ""}${a.annulationEcriture ? ` (écriture ${a.annulationEcriture})` : ""}` });
  }

  const signataires = [
    { qui: "Le bénéficiaire", nom: a.beneficiaire as string | null, mention: "« Reçu la somme ci-dessus » et signature", cachet: false },
    { qui: "La Comptable", nom: titulaires.get(clePoste(POSTE_COMPTABLE)) ?? null, mention: null, cachet: false },
    { qui: "La PDG", nom: titulaires.get(clePoste(POSTE_PDG)) ?? null, mention: null, cachet: true },
  ];
  const cellule = "px-[2mm] py-[1mm]";

  return (
    <>
      <div className="mx-auto mb-3 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 print:hidden">
        <BoutonRetour href="/tresorerie/caisse">Caisse de dépenses</BoutonRetour>
        <BoutonImprimer />
      </div>
      <ApercuA4>
        <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
          <TitreDocument identite={identite}>
            <p className="text-[15pt] font-bold uppercase tracking-wide">Avance au personnel</p>
            <p>
              <span className="font-mono text-[11pt]">{a.numero}</span> · Date : {JOUR.format(a.remiseLe)} · <span className="text-black/60">{statut}</span>
            </p>
          </TitreDocument>

          {annulee && (
            <p className="mt-4 rounded border-2 border-red-700 px-3 py-2 text-center font-bold uppercase text-red-700">Annulée — l&apos;argent est revenu en caisse</p>
          )}

          <section className="mt-[5mm] rounded border border-black/30 p-[4mm] text-center">
            <p className="text-[9pt] uppercase text-black/60">Montant remis</p>
            <p className="text-[18pt] font-bold tabular-nums">{fmt(a.montant)} FCFA</p>
            <p className="mt-1 italic">{montantEnLettres(a.montant)}</p>
          </section>

          <table className="mt-[4mm] w-full border-collapse text-[10pt]">
            <tbody className="[&_td]:border [&_td]:border-black/30 [&_td]:px-[3mm] [&_td]:py-[1.5mm] [&_td:first-child]:w-[34%] [&_td:first-child]:bg-black/[0.03] [&_td:first-child]:text-[9pt] [&_td:first-child]:uppercase [&_td:first-child]:text-black/70">
              {lignes.map((l) => (
                <tr key={l.titre}>
                  <td>{l.titre}</td>
                  <td className="whitespace-pre-line">{l.valeur}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2 className="mt-[5mm] text-[10pt] font-bold uppercase" style={{ color: identite.couleur }}>
            Régularisation
          </h2>
          <table className="mt-[1.5mm] w-full border-collapse text-[9pt]">
            <thead>
              <tr className="text-left text-[8pt] uppercase text-white" style={{ background: identite.couleur }}>
                <th className={`${cellule} w-[24mm]`}>Date</th>
                <th className={cellule}>Opération</th>
                <th className={`${cellule} w-[30mm]`}>Écriture</th>
                <th className={`${cellule} w-[28mm] text-right`}>Montant</th>
              </tr>
            </thead>
            <tbody>
              {a.regularisations.length === 0 && (
                <tr className="border-b border-black/10">
                  <td colSpan={4} className={`${cellule} italic text-black/60`}>
                    Aucune justification ni aucun remboursement à ce jour.
                  </td>
                </tr>
              )}
              {a.regularisations.map((r, i) => (
                <tr key={i} className="border-b border-black/10 align-top">
                  <td className={`${cellule} tabular-nums`}>{JOUR.format(r.le)}</td>
                  <td className={cellule}>
                    {r.type === "justification" ? `Dépense justifiée${r.nature ? ` — ${NATURES_BON[r.nature].libelle}` : ""}` : "Reliquat rendu en caisse"}
                    {r.libelle ? ` (${r.libelle})` : ""}
                  </td>
                  <td className={`${cellule} font-mono text-[8pt]`}>{r.ecriture}</td>
                  <td className={`${cellule} text-right tabular-nums`}>{fmt(r.montant)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="ml-auto mt-[2mm] grid w-[85mm] grid-cols-[1fr_auto] gap-x-[6mm] gap-y-[0.6mm] text-[9.5pt] tabular-nums">
            <dt>Montant remis</dt>
            <dd className="text-right">{fmt(a.montant)}</dd>
            <dt>Justifié ou rendu</dt>
            <dd className="text-right">− {fmt(a.montant - a.reste)}</dd>
            <dt className="font-bold">Reste à régulariser</dt>
            <dd className="text-right font-bold">{fmt(annulee ? 0 : a.reste)} FCFA</dd>
          </dl>

          <section className="mt-[6mm] grid grid-cols-3 gap-[5mm] text-[9pt] [break-inside:avoid]" aria-label="Signatures">
            {signataires.map((s) => (
              <div key={s.qui} className="flex h-[32mm] flex-col border border-black/40 px-[2.5mm] py-[1.5mm]">
                <p className="font-bold">{s.qui}</p>
                {s.nom && <p className="text-[8.5pt]">{s.nom}</p>}
                <p className="text-[8.5pt]">Date : {JOUR.format(a.remiseLe)}</p>
                <p className="text-[7.5pt] text-black/60">{s.mention ?? mentionVisa(s.nom !== null, s.cachet)}</p>
              </div>
            ))}
          </section>
        </FeuilleA4>
      </ApercuA4>
    </>
  );
}

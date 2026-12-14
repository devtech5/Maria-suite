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
import { decompteCommande, libelleRemise, regrouperParRubrique, rubriqueEnPhrase, type RemiseCommande, type StatutCommandeInterne } from "@/modules/tresorerie/commandes-internes";
import { commandeInterne } from "@/modules/tresorerie/requetes-commandes-internes";

export const metadata: Metadata = { title: "Bon de commande interne" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Abidjan vit à UTC toute l'année : la date affichée est celle du bureau. */
const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

const STATUT: Record<StatutCommandeInterne, string> = {
  demande: "À approuver",
  approuve: "Approuvé",
  rejete: "Refusé",
  annule: "Annulé",
};

/** Les postes dont les titulaires visent le bon : leur nom s'imprime dans la case. */
const POSTE_COMPTABLE = "Comptable";
const POSTE_PDG = "PDG";

/** Remise d'une ligne, dans sa colonne : « 10 % » ou le montant, sans devise (portée par l'en-tête). */
const remiseEnColonne = (r: RemiseCommande) => (r.mode === "pourcentage" ? libelleRemise(r) : fmt(r.valeur));

/** Ce qui reste à porter à la main dans la case : le nom quand le logiciel ne le connaît pas. */
function mentionVisa(nomConnu: boolean, cachet: boolean): string {
  if (nomConnu) return cachet ? "Signature et cachet" : "Signature";
  return cachet ? "Nom, signature et cachet" : "Nom et signature";
}

/**
 * Bon de commande interne au format A4, affiché DANS l'application : la
 * coque de gestion reste autour à l'écran et disparaît à l'impression.
 * Lignes regroupées par rubrique avec leurs sous-totaux, remises, total en
 * chiffres et en lettres, cases de visa nommées et datées. Même règle de
 * lecture que la liste : qui ne voit pas tous les bons n'ouvre que les siens.
 *
 * Les visas : le bénéficiaire, à la date du bon ; la comptable et la PDG,
 * titulaires de ces postes dans le Personnel, à la date de l'approbation
 * (celle du bon tant qu'il attend).
 */
export default async function ApercuCommandeInterne({ params }: PageProps<"/tresorerie/caisse/commandes/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const [consulter, approuver, demander, administrer] = await Promise.all([
    peut("tresorerie.consulter"),
    peut("tresorerie.bon.approuver"),
    peut("tresorerie.bon.demander"),
    peut("tresorerie.commande.administrer"),
  ]);
  const voitTout = consulter || approuver || administrer;
  if (!voitTout && !demander) notFound();

  const [c, identite, titulaires] = await Promise.all([
    commandeInterne(session.organizationId, session.userId, voitTout, id),
    identiteEntreprise(session.organizationId),
    titulairesDesPostes(session.organizationId, [POSTE_COMPTABLE, POSTE_PDG]),
  ]);
  if (!c) notFound();
  const rubriques = regrouperParRubrique(c.lignes);
  const avecSousTotaux = rubriques.length > 1;
  const decompte = decompteCommande(c.lignes, c.remise);
  const avecRemiseLignes = c.lignes.some((l) => l.remise);
  const colonnes = avecRemiseLignes ? 5 : 4;
  const nul = c.statut === "annule" || c.statut === "rejete";
  const dateVisa = c.approuveLe ?? c.demandeLe;

  const signataires = [
    { qui: "Le bénéficiaire", nom: c.beneficiaire, date: c.demandeLe, cachet: false },
    { qui: "La Comptable", nom: titulaires.get(clePoste(POSTE_COMPTABLE)) ?? null, date: dateVisa, cachet: false },
    { qui: "La PDG", nom: titulaires.get(clePoste(POSTE_PDG)) ?? null, date: dateVisa, cachet: true },
  ];

  const cellule = "px-[1.5mm] py-[0.8mm]";
  const filetTete = { background: identite.couleur };

  return (
    <>
      <div className="mx-auto mb-3 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 print:hidden">
        <BoutonRetour href="/tresorerie/caisse/commandes">Bons de commande internes</BoutonRetour>
        <BoutonImprimer />
      </div>
      <ApercuA4>
        <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
          <TitreDocument identite={identite}>
            <p className="text-[15pt] font-bold uppercase tracking-wide">Bon de commande interne</p>
            <p>
              <span className="font-mono text-[11pt]">{c.numero}</span> · Date : {JOUR.format(c.demandeLe)} · <span className="text-black/60">{STATUT[c.statut]}</span>
            </p>
            <p>Objet : {c.objet}</p>
            {c.service && <p className="text-[9pt]">Service : {c.service}</p>}
          </TitreDocument>

          {nul && (
            <p className="mt-4 rounded border-2 border-red-700 px-3 py-2 text-center font-bold uppercase text-red-700">
              {STATUT[c.statut]}
              {c.motifRejet ? ` — ${c.motifRejet}` : ""}
            </p>
          )}

          <table className="mt-[4mm] w-full border-collapse text-[9pt]">
            <thead className="[display:table-header-group]">
              <tr className="text-left text-[8pt] uppercase text-white" style={filetTete}>
                <th className={cellule}>Désignation</th>
                <th className={`${cellule} w-[14mm] text-right`}>Qté</th>
                <th className={`${cellule} w-[28mm] text-right`}>Prix unitaire</th>
                {avecRemiseLignes && <th className={`${cellule} w-[22mm] text-right`}>Remise</th>}
                <th className={`${cellule} w-[30mm] text-right`}>Montant</th>
              </tr>
            </thead>
            {rubriques.map((r, i) => (
              <tbody key={r.rubrique || `sans-rubrique-${i}`} className="[break-inside:avoid]">
                {r.rubrique && (
                  <tr className="bg-[#f3efe6] font-bold" style={{ color: identite.couleur }}>
                    <td colSpan={colonnes} className={cellule}>
                      {avecSousTotaux ? `${i + 1}. ` : ""}
                      {r.rubrique}
                    </td>
                  </tr>
                )}
                {r.lignes.map((l, j) => (
                  <tr key={j} className="border-b border-black/10 align-top">
                    <td className={cellule}>{l.designation}</td>
                    <td className={`${cellule} text-right tabular-nums`}>{fmt(l.quantite)}</td>
                    <td className={`${cellule} text-right tabular-nums`}>{fmt(l.prixUnitaire)}</td>
                    {avecRemiseLignes && <td className={`${cellule} text-right tabular-nums`}>{l.remise ? remiseEnColonne(l.remise) : ""}</td>}
                    <td className={`${cellule} text-right tabular-nums`}>{fmt(l.montant)}</td>
                  </tr>
                ))}
                {avecSousTotaux && (
                  <tr className="border-b border-black/30 font-semibold">
                    <td colSpan={colonnes - 1} className={cellule}>
                      Sous-total {r.rubrique ? rubriqueEnPhrase(r.rubrique) : "hors rubrique"}
                    </td>
                    <td className={`${cellule} text-right tabular-nums`}>{fmt(r.sousTotal)}</td>
                  </tr>
                )}
              </tbody>
            ))}
          </table>

          <div className="mt-[3mm] border-t border-black/40 pt-[1.5mm] [break-inside:avoid]">
            {decompte.remisesLignes + decompte.remise > 0 && (
              <dl className="ml-auto mb-[1mm] grid w-[85mm] grid-cols-[1fr_auto] gap-x-[6mm] gap-y-[0.6mm] text-[9pt] tabular-nums">
                <dt>Total avant remise</dt>
                <dd className="text-right">{fmt(decompte.brut)}</dd>
                {decompte.remisesLignes > 0 && (
                  <>
                    <dt>Remises sur lignes</dt>
                    <dd className="text-right">− {fmt(decompte.remisesLignes)}</dd>
                  </>
                )}
                {c.remise && decompte.remise > 0 && (
                  <>
                    <dt>Remise sur le bon{c.remise.mode === "pourcentage" ? ` (${libelleRemise(c.remise)})` : ""}</dt>
                    <dd className="text-right">− {fmt(decompte.remise)}</dd>
                  </>
                )}
              </dl>
            )}
            <p className="flex justify-end gap-[8mm] text-[12pt] font-bold tabular-nums">
              <span>Total général</span>
              <span>{fmt(c.total)} FCFA</span>
            </p>
          </div>
          <p className="mt-[1.5mm] text-right text-[9pt] italic">Arrêté le présent bon à la somme de : {montantEnLettres(c.total)}.</p>

          {c.notes && <p className="mt-[3mm] whitespace-pre-line text-[9pt]">{c.notes}</p>}

          <section className="mt-[5mm] grid grid-cols-3 gap-[5mm] text-[9pt] [break-inside:avoid]" aria-label="Signatures">
            {signataires.map((s) => (
              <div key={s.qui} className="flex h-[30mm] flex-col border border-black/40 px-[2.5mm] py-[1.5mm]">
                <p className="font-bold">{s.qui}</p>
                {s.nom && <p className="text-[8.5pt]">{s.nom}</p>}
                <p className="text-[8.5pt]">Date : {JOUR.format(s.date)}</p>
                <p className="text-[7.5pt] text-black/60">{mentionVisa(s.nom !== null, s.cachet)}</p>
              </div>
            ))}
          </section>
        </FeuilleA4>
      </ApercuA4>
    </>
  );
}

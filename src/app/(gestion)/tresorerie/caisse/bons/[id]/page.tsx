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
import { NATURES_BON } from "@/modules/tresorerie/calcul";
import { bonCaisse, type BonVue } from "@/modules/tresorerie/requetes";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { GrilleVisas } from "@/components/signatures/grille-visas";
import { attenduSur, visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheBonCaisse } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";
import { nomApplication, symboleDevise } from "@/lib/reglages";

export const metadata: Metadata = { title: "Bon de caisse" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Abidjan vit à UTC toute l'année : l'heure affichée est celle du bureau. */
const MOMENT = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

const STATUT: Record<BonVue["statut"], string> = {
  demande: "À approuver",
  approuve: "Approuvé, à décaisser",
  rejete: "Refusé",
  decaisse: "Décaissé",
  annule: "Annulé",
};

/**
 * Bon de caisse au format A4, affiché DANS l'application : la coque de
 * gestion reste autour à l'écran et disparaît à l'impression. C'est la pièce
 * qui accompagne la sortie d'argent de la petite caisse : montant en chiffres
 * et en lettres, circuit du bon (demande, approbation, décaissement,
 * écriture) et cases de visa nommées et datées.
 *
 * Les visas : le bénéficiaire, à la date du décaissement (celle du bon tant
 * qu'il n'est pas décaissé) ; la comptable et la PDG, titulaires de ces postes
 * dans le Personnel, à la date de l'approbation (celle du bon tant qu'il
 * attend).
 *
 * Même règle de lecture que l'écran Caisse de dépenses : qui ne voit pas
 * tous les bons ne peut ouvrir que les siens.
 */
export default async function ApercuBonCaisse({ params }: PageProps<"/tresorerie/caisse/bons/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const [consulter, approuver, demander, administrer] = await Promise.all([
    peut("tresorerie.consulter"),
    peut("tresorerie.bon.approuver"),
    peut("tresorerie.bon.demander"),
    peut("tresorerie.bon.administrer"),
  ]);
  const voitTout = consulter || approuver || administrer;

  const [bon, identite, titulaires] = await Promise.all([
    bonCaisse(session.organizationId, session.userId, true, id),
    identiteEntreprise(session.organizationId),
    titulairesVisas(session.organizationId),
  ]);
  if (!bon) notFound();
  const visee = ficheBonCaisse(titulaires, bon);
  if (!voitTout && !(demander && bon.demandeParUserId === session.userId) && !(await attenduSur(visee))) notFound();
  const nature = NATURES_BON[bon.nature];
  const nul = bon.statut === "annule" || bon.statut === "rejete";

  const lignes: { titre: string; valeur: string }[] = [
    { titre: "Caisse", valeur: bon.caisse },
    { titre: "Nature de la dépense", valeur: `${nature.libelle} — compte ${nature.compte}` },
    { titre: "Bénéficiaire", valeur: bon.beneficiaireQualite ? `${bon.beneficiaire} (${bon.beneficiaireQualite})` : bon.beneficiaire },
    { titre: "Motif", valeur: bon.motif },
    { titre: "Demandé par", valeur: `${bon.demandeur}, le ${MOMENT.format(bon.demandeLe)}` },
  ];
  if (bon.approbateur) {
    const decision = bon.statut === "rejete" ? "Refusé par" : "Approuvé par";
    lignes.push({ titre: decision, valeur: bon.approuveLe ? `${bon.approbateur}, le ${MOMENT.format(bon.approuveLe)}` : bon.approbateur });
  }
  if (bon.motifRejet) lignes.push({ titre: "Motif du refus", valeur: bon.motifRejet });
  if (bon.decaisseLe) lignes.push({ titre: "Décaissé le", valeur: MOMENT.format(bon.decaisseLe) });
  if (bon.ecriture) lignes.push({ titre: "Écriture comptable", valeur: bon.ecriture });

  const etat = await visasDeFiche(visee);

  return (
    <>
      <div className="mx-auto mb-3 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 print:hidden">
        <BoutonRetour href="/tresorerie/caisse">Caisse de dépenses</BoutonRetour>
        <BoutonImprimer />
      </div>
      <BarreVisas etat={etat} />
      <ApercuA4>
        <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
          <TitreDocument identite={identite}>
            <p className="text-[15pt] font-bold uppercase tracking-wide">Bon de caisse</p>
            <p>
              <span className="font-mono text-[11pt]">{bon.numero}</span> · Date : {JOUR.format(bon.demandeLe)} · <span className="text-black/60">{STATUT[bon.statut]}</span>
            </p>
          </TitreDocument>

          {nul && (
            <p className="mt-4 rounded border-2 border-red-700 px-3 py-2 text-center font-bold uppercase text-red-700">
              {STATUT[bon.statut]} — aucune somme à remettre
            </p>
          )}

          <section className="mt-[5mm] rounded border border-black/30 p-[4mm] text-center">
            <p className="text-[9pt] uppercase text-black/60">Montant</p>
            <p className="text-[18pt] font-bold tabular-nums">{fmt(bon.montant)} {symboleDevise()}</p>
            <p className="mt-1 italic">{montantEnLettres(bon.montant)}</p>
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

          {bon.justificatifNom && <p className="mt-[3mm] text-[9pt] text-black/60">Justificatif joint dans {nomApplication()} : {bon.justificatifNom}</p>}

          <GrilleVisas cases={etat.cases} hauteur="32mm" />
        </FeuilleA4>
      </ApercuA4>
    </>
  );
}

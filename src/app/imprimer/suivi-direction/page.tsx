import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { ApercuA4, FeuilleA4 } from "@/components/impression/feuille-a4";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { tracer } from "@/lib/audit";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesPlanning } from "@/modules/planning/acces";
import { lundiDe } from "@/modules/planning/calcul";
import { jourReel } from "@/modules/planning/departement-regles";
import { fuseauEntreprise } from "@/modules/planning/requetes";
import { decisionsEntre, planDeSemaine, reunionsEntre, type SuiviLu } from "@/modules/planning/suivi";
import { libelleAuPlan, RUBRIQUES, STATUTS_SUIVI, vueSuivi, type Rubrique, type VueSuivi } from "@/modules/planning/suivi-regles";
import { ajouterJours, heureLocale, jourLocal } from "@/modules/presences/calcul";
import { LIBELLE_PRIORITE, type Priorite } from "@/modules/taches/calcul";
import { deLaDirection } from "@/lib/reglages";

export const generateMetadata = (): Metadata => ({ title: `Suivi ${deLaDirection()}` });

const TITRES: Record<VueSuivi, string> = { reunions: "Tableau de suivi des réunions du PDG", decisions: "Tableau de suivi des décisions du PDG", plan: "Plan d'action hebdomadaire" };
const COLONNES: Record<VueSuivi, string[]> = {
  reunions: ["Date / Heure", "Réunion / RDV", "Participants", "Objectif", "Décisions / Actions", "Responsable + Échéance"],
  decisions: ["Date", "Décision / Instruction", "Responsable", "Échéance", "Relance / Observation", "Statut"],
  plan: ["N°", "Action / Objectif", "Responsable", "Échéance", "Priorité", "Résultat attendu", "Statut"],
};
const jour = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");

/** Les trois tableaux de l'assistant(e), dans les colonnes de ses modèles papier. */
export default async function ImpressionSuivi({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!moduleOuvert("planning")) notFound();
  const { session, agenda } = await accesPlanning();
  if (!agenda.tient) return <AccesRefuse droit="planning.direction.gerer" />;
  const org = session.organizationId;
  const p = await searchParams;
  const vue = vueSuivi(p.vue);
  const [fuseau, identite] = await Promise.all([fuseauEntreprise(org), identiteEntreprise(org)]);
  const lundi = lundiDe(typeof p.semaine === "string" && jourReel(p.semaine) ? p.semaine : jourLocal(new Date(), fuseau));
  const dimanche = ajouterJours(lundi, 6);
  await tracer({ action: "suivi.imprimer", entite: "suivi_direction", apres: { vue, semaine: lundi } });

  const relance = (l: SuiviLu) => [l.ligne.relanceeLe && `Relancé le ${jour(jourLocal(l.ligne.relanceeLe, fuseau))}`, l.ligne.observation].filter(Boolean).join(". ");
  const responsableEtEcheance = (l: SuiviLu) => [l.responsable ?? "À désigner", l.ligne.echeance && jour(l.ligne.echeance)].filter(Boolean).join(", ");
  let lignes: string[][];
  if (vue === "reunions") {
    lignes = (await reunionsEntre(org, lundi)).flatMap(({ evenement: e, participants, suites }) => {
      const tete = [`${jour(jourLocal(e.debut, fuseau))} ${heureLocale(e.debut, fuseau)}`, e.titre, participants.join(", "), e.note ?? ""];
      if (suites.length === 0) return [[...tete, "", ""]];
      return suites.map((s, i) => [...(i === 0 ? tete : ["", "", "", ""]), s.ligne.libelle, responsableEtEcheance(s)]);
    });
  } else if (vue === "decisions") {
    lignes = (await decisionsEntre(org, lundi, dimanche)).map((l) => [jour(l.ligne.jour), l.ligne.libelle, l.responsable ?? "", jour(l.ligne.echeance), relance(l), STATUTS_SUIVI[l.statut].libelle]);
  } else {
    const plan = await planDeSemaine(org, lundi);
    lignes = (Object.keys(RUBRIQUES) as Rubrique[]).flatMap((r, i) => {
      const numero = String(i + 1).padStart(2, "0");
      const siennes = plan.filter((l) => l.ligne.rubrique === r);
      if (siennes.length === 0) return [[numero, RUBRIQUES[r], "", "", "", "", ""]];
      return siennes.map((l, n) => [n === 0 ? numero : "", `${n === 0 ? `${RUBRIQUES[r]}\n` : ""}${l.ligne.libelle}`, l.responsable ?? "", jour(l.ligne.echeance), LIBELLE_PRIORITE[l.ligne.priorite as Priorite], l.ligne.resultatAttendu ?? "", libelleAuPlan(l.statut)]);
    });
  }
  // Des lignes vides jusqu'en bas de page : le tableau se complète aussi à la main.
  while (vue !== "plan" && lignes.length < 8) lignes.push(COLONNES[vue].map(() => ""));
  const cellule = "border border-black/40 px-[2mm] py-[1.5mm] align-top whitespace-pre-line";

  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[297mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/planning/agenda/suivi?vue=${vue}&semaine=${lundi}`}>Suivi {deLaDirection()}</BoutonRetour>
        <BoutonImprimer />
      </div>
      <ApercuA4>
        <FeuilleA4 paysage entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
          <TitreDocument identite={identite}>
            <p className="text-[14pt] font-bold uppercase tracking-wide">{TITRES[vue]}</p>
            <p className="text-[9pt]">
              Semaine du {jour(lundi)} au {jour(dimanche)}
            </p>
          </TitreDocument>
          <table className="mt-[4mm] w-full border-collapse text-[8.5pt] leading-[11pt]">
            <thead className="[display:table-header-group]">
              <tr className="bg-black/5 text-left uppercase">
                {COLONNES[vue].map((c) => (
                  <th key={c} className={cellule}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignes.map((l, i) => (
                <tr key={i} className="h-[9mm] [break-inside:avoid]">
                  {l.map((c, j) => (
                    <td key={j} className={cellule}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {vue === "decisions" && <p className="mt-[3mm] text-[8pt]">Statut : En attente ; En cours ; Réalisée ; Bloquée ; Reportée</p>}
        </FeuilleA4>
      </ApercuA4>
    </main>
  );
}

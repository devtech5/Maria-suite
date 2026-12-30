import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { CLES_OBJECTIF, DELAI_OFFRE_HEURES, LIBELLE_OBJECTIF, TAUX_TRANSFORMATION_VISE, avancement, type Chiffres, type Objectifs } from "@/modules/activite-commerciale/regles";

/** Les objectifs de la semaine et ce qui est fait, une jauge chacun. */
export function JaugesObjectifs({ chiffres, objectifs }: { chiffres: Chiffres; objectifs: Objectifs }) {
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      {CLES_OBJECTIF.map((cle) => {
        const fait = chiffres[cle];
        const taux = avancement(fait, objectifs[cle]);
        const atteint = taux !== null && taux >= 100;
        return (
          <li key={cle} className="min-w-0 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-3 sm:p-4">
            <p className="text-xs font-semibold text-[var(--encre-douce)]">{LIBELLE_OBJECTIF[cle]}</p>
            <p className="chiffres mt-1 text-xl font-bold sm:text-2xl">
              <span className={atteint ? "text-valide-600" : ""}>{fait}</span>
              <span className="text-sm font-semibold text-[var(--encre-faible)]"> / {objectifs[cle]}</span>
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-creuse)]" aria-hidden>
              <div className={`h-full rounded-full ${atteint ? "bg-valide-600" : "bg-marque-600"}`} style={{ width: `${Math.min(100, taux ?? 0)}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Le reste de la semaine : ce que la Gérance demande (prospects, offres, ventes, encaissements). */
export function lignesResultats(c: Chiffres): { libelle: string; valeur: string; precision?: string }[] {
  return [
    { libelle: "Nouveaux prospects", valeur: String(c.nouveauxProspects) },
    { libelle: "Offres remises", valeur: `${fmt(c.devisMontantHt)} ${symboleCourt()} HT`, precision: `${c.devis} devis` },
    {
      libelle: "Délai de remise d'offre",
      valeur: c.delaiOffreHeures === null ? "—" : `${c.delaiOffreHeures} h`,
      precision: c.delaiOffreHeures === null ? "Aucun devis rattaché à une affaire" : `Visé : ${DELAI_OFFRE_HEURES} h au plus`,
    },
    { libelle: "Affaires gagnées", valeur: `${fmt(c.montantGagne)} ${symboleCourt()}`, precision: `${c.affairesGagnees} affaire${c.affairesGagnees > 1 ? "s" : ""}` },
    { libelle: "Ventes facturées", valeur: `${fmt(c.ventesHt)} ${symboleCourt()} HT` },
    { libelle: "Encaissements", valeur: `${fmt(c.encaissements)} ${symboleCourt()}` },
    { libelle: "Pipeline en cours", valeur: `${fmt(c.pipelineMontant)} ${symboleCourt()}`, precision: `${c.pipelineAffaires} affaire${c.pipelineAffaires > 1 ? "s" : ""}` },
    { libelle: "Devis à relancer", valeur: String(c.devisARelancer), precision: "Sans réponse depuis 5 jours ouvrés" },
    { libelle: "Transformation des devis", valeur: c.tauxTransformation === null ? "—" : `${c.tauxTransformation} %`, precision: `Sur 90 jours. Visé : ${TAUX_TRANSFORMATION_VISE} %` },
  ];
}

export function TableauResultats({ chiffres }: { chiffres: Chiffres }) {
  return (
    <dl className="grid gap-x-6 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] px-4 sm:grid-cols-2 lg:grid-cols-3">
      {lignesResultats(chiffres).map((l) => (
        <div key={l.libelle} className="flex items-start justify-between gap-3 border-b border-[var(--filet)] py-3 last:border-b-0 sm:last:border-b lg:[&:nth-last-child(-n+3)]:border-b-0">
          <dt className="text-sm">
            {l.libelle}
            {l.precision && <span className="block text-xs text-[var(--encre-faible)]">{l.precision}</span>}
          </dt>
          <dd className="chiffres whitespace-nowrap text-sm font-bold">{l.valeur}</dd>
        </div>
      ))}
    </dl>
  );
}

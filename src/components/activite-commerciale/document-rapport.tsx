import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import { GrilleVisas } from "@/components/signatures/grille-visas";
import { fmtDateIso } from "@/lib/format";
import type { IdentiteEntreprise } from "@/lib/identite";
import { CHIFFRES_VIDES, CLES_OBJECTIF, LIBELLE_OBJECTIF, OBJECTIFS_DEPART, avancement, finSemaine } from "@/modules/activite-commerciale/regles";
import type { RapportVu } from "@/modules/activite-commerciale/requetes";
import type { CaseImprimee } from "@/modules/documents/visas/regles";

import { lignesResultats } from "./chiffres";

const LE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Abidjan" });

export function DocumentRapport({ identite, rapport: r, cases }: { identite: IdentiteEntreprise; rapport: RapportVu; cases: CaseImprimee[] }) {
  const chiffres = { ...CHIFFRES_VIDES, ...r.chiffres };
  const objectifs = { ...OBJECTIFS_DEPART, ...r.objectifs };
  const cellule = "border border-black/40 px-[2mm] py-[1.2mm] align-top";
  const titre = "mb-[2mm] mt-[5mm] text-[9.5pt] font-bold uppercase tracking-wide";
  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">Rapport commercial hebdomadaire</p>
        <p className="text-[9pt]">
          N° <span className="font-semibold">{r.numero}</span> · {r.commercial} · semaine du {fmtDateIso(r.semaine)} au {fmtDateIso(finSemaine(r.semaine))}
        </p>
        {r.transmisLe && (
          <p className="text-[9pt]">
            Transmis le {LE.format(r.transmisLe)}
            {r.aTemps === false && " (après l'échéance)"}
          </p>
        )}
      </TitreDocument>

      <p className={titre} style={{ color: identite.couleur }}>
        Objectifs de la semaine
      </p>
      <table className="w-full table-fixed border-collapse text-[9pt]">
        <thead>
          <tr className="bg-black/[0.04]">
            <th className={`${cellule} w-[90mm] text-left`}>Activité</th>
            <th className={cellule}>Objectif</th>
            <th className={cellule}>Réalisé</th>
            <th className={cellule}>Atteint</th>
          </tr>
        </thead>
        <tbody>
          {CLES_OBJECTIF.map((cle) => {
            const taux = avancement(chiffres[cle], objectifs[cle]);
            return (
              <tr key={cle}>
                <td className={cellule}>{LIBELLE_OBJECTIF[cle]}</td>
                <td className={`${cellule} text-center`}>{objectifs[cle]}</td>
                <td className={`${cellule} text-center font-semibold`}>{chiffres[cle]}</td>
                <td className={`${cellule} text-center`}>{taux === null ? "—" : `${taux} %`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <p className={titre} style={{ color: identite.couleur }}>
        Résultats
      </p>
      <table className="w-full table-fixed border-collapse text-[9pt]">
        <tbody>
          {lignesResultats(chiffres).map((l) => (
            <tr key={l.libelle}>
              <td className={cellule}>
                {l.libelle}
                {l.precision && <span className="text-[7.5pt] text-black/60"> · {l.precision}</span>}
              </td>
              <td className={`${cellule} w-[45mm] text-right font-semibold`}>{l.valeur}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {(
        [
          ["Faits marquants", r.faitsMarquants],
          ["Difficultés, besoins d'appui", r.difficultes],
          ["Semaine prochaine", r.semaineProchaine],
          ["Observations de la Gérance", r.commentaire],
        ] as const
      ).map(([libelle, texte]) => (
        <div key={libelle}>
          <p className={titre} style={{ color: identite.couleur }}>
            {libelle}
          </p>
          <div className="min-h-[10mm] whitespace-pre-line border border-black/40 px-[2mm] py-[1.5mm] text-[9pt]">{texte ?? ""}</div>
        </div>
      ))}

      <GrilleVisas cases={cases} hauteur="26mm" className="mt-[6mm]" />
    </FeuilleA4>
  );
}

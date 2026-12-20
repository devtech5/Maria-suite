import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import type { IdentiteEntreprise } from "@/lib/identite";
import { LIBELLE_PRIORITE } from "@/modules/taches/calcul";
import type { EvaluationComplete } from "@/modules/taches/evaluations";
import {
  CREDIT_EN_RETARD,
  LIBELLE_ISSUE,
  LIBELLE_MENTION,
  PART_APPRECIATION,
  PART_TACHES,
  POIDS_PRIORITE,
  formatNote,
  issueDe,
  libellePeriode,
  mentionDe,
  type Mention,
} from "@/modules/taches/evaluations-regles";

const JOUR = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Abidjan" });
const date = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");
const MENTIONS: Mention[] = ["excellent", "tres_bien", "bien", "passable", "insuffisant"];

function Case({ coche = false, children }: { coche?: boolean; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-[1.5mm]">
      <span className="inline-flex size-[3.2mm] shrink-0 items-center justify-center border border-black/60 text-[7pt] font-bold leading-none">{coche ? "✕" : ""}</span>
      {children}
    </span>
  );
}

/**
 * La fiche d'évaluation d'un collaborateur sur papier à en-tête : identité,
 * période, résultats (pourcentage, notes, mention), tâches fixées et ce
 * qu'elles ont donné, appréciation de la direction, visas. Un brouillon
 * s'imprime avec la mention « Brouillon » pour relecture.
 */
export function DocumentEvaluation({ identite, fiche }: { identite: IdentiteEntreprise; fiche: EvaluationComplete }) {
  const e = fiche.evaluation;
  const cellule = "border border-black/40 px-[2mm] py-[1.5mm] align-top";
  const libelle = "w-[36mm] bg-black/[0.04] font-semibold";
  const titre = "mb-[2mm] mt-[5mm] text-[9.5pt] font-bold uppercase tracking-wide";
  const mention = e.noteFinale === null ? null : mentionDe(e.noteFinale);
  const publiee = e.statut === "publiee";

  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">Fiche d&apos;évaluation</p>
        <p className="text-[9pt]">
          N° <span className="font-semibold">{e.numero}</span> · {libellePeriode(e.periodeDebut, e.periodeFin)}
        </p>
        {publiee && e.publieeLe ? (
          <p className="text-[9pt]">Publiée le {JOUR.format(e.publieeLe)}</p>
        ) : (
          <p className="text-[9pt] font-bold uppercase text-black/70">Brouillon · à relire</p>
        )}
      </TitreDocument>

      <p className={titre} style={{ color: identite.couleur }}>
        Le collaborateur
      </p>
      <table className="w-full table-fixed border-collapse text-[9pt]">
        <tbody>
          <tr>
            <td className={`${cellule} ${libelle}`}>Nom et prénoms</td>
            <td className={cellule} colSpan={3}>
              <span className="font-semibold">{fiche.nom}</span>
            </td>
          </tr>
          <tr>
            <td className={`${cellule} ${libelle}`}>Matricule</td>
            <td className={cellule}>{fiche.matricule ?? "—"}</td>
            <td className={`${cellule} ${libelle}`}>Service</td>
            <td className={cellule}>{fiche.service ?? "—"}</td>
          </tr>
          <tr>
            <td className={`${cellule} ${libelle}`}>Fonction</td>
            <td className={cellule}>{fiche.poste ?? "—"}</td>
            <td className={`${cellule} ${libelle}`}>Période</td>
            <td className={cellule}>
              du {date(e.periodeDebut)} au {date(e.periodeFin)}
            </td>
          </tr>
        </tbody>
      </table>

      <p className={titre} style={{ color: identite.couleur }}>
        Résultats
      </p>
      <table className="w-full table-fixed border-collapse text-center text-[9pt]">
        <thead>
          <tr className="bg-black/[0.04]">
            <th className={cellule}>Tâches fixées</th>
            <th className={cellule}>Réalisation</th>
            <th className={cellule}>À temps</th>
            <th className={cellule}>Note des tâches</th>
            <th className={cellule}>Appréciation</th>
            <th className={cellule}>Note finale</th>
          </tr>
        </thead>
        <tbody>
          <tr className="text-[11pt] font-bold">
            <td className={cellule}>
              {e.tachesTerminees} / {e.tachesComptees}
            </td>
            <td className={cellule}>{e.tauxRealisation} %</td>
            <td className={cellule}>{e.tauxPonctualite === null ? "—" : `${e.tauxPonctualite} %`}</td>
            <td className={cellule}>{formatNote(e.noteTaches)} / 20</td>
            <td className={cellule}>{formatNote(e.noteAppreciation)} / 20</td>
            <td className={`${cellule} text-[13pt]`}>{formatNote(e.noteFinale)} / 20</td>
          </tr>
          <tr>
            <td className={`${cellule} text-left`} colSpan={6}>
              <span className="mr-[3mm] font-semibold">Mention :</span>
              <span className="inline-flex flex-wrap gap-x-[6mm] gap-y-[1mm]">
                {MENTIONS.map((m) => (
                  <Case key={m} coche={mention === m}>
                    {LIBELLE_MENTION[m]}
                  </Case>
                ))}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
      <p className="mt-[1mm] text-[7.5pt] text-black/60">
        Tâches pondérées par leur priorité (basse ×1, normale ×2, haute ×3, urgente ×4). Terminée à temps 100 %, en retard {CREDIT_EN_RETARD} %, non terminée 0. Note finale :{" "}
        {PART_TACHES} % tâches, {PART_APPRECIATION} % appréciation. Tâches arrêtées au {date(e.calculeAu)}.
      </p>

      <p className={titre} style={{ color: identite.couleur }}>
        Tâches fixées sur la période
      </p>
      <table className="w-full table-fixed border-collapse text-[8.5pt]">
        <thead>
          <tr className="bg-black/[0.04] text-left">
            <th className={`${cellule} w-[7mm] text-center`}>#</th>
            <th className={cellule}>Tâche</th>
            <th className={`${cellule} w-[24mm]`}>Priorité</th>
            <th className={`${cellule} w-[20mm] text-center`}>Échéance</th>
            <th className={`${cellule} w-[20mm] text-center`}>Terminée le</th>
            <th className={`${cellule} w-[30mm]`}>Résultat</th>
          </tr>
        </thead>
        <tbody>
          {e.tachesDetail.length === 0 ? (
            <tr>
              <td className={`${cellule} text-center`} colSpan={6}>
                Aucune tâche fixée sur la période.
              </td>
            </tr>
          ) : (
            e.tachesDetail.map((t, i) => (
              <tr key={t.id} className="[break-inside:avoid]">
                <td className={`${cellule} text-center`}>{i + 1}</td>
                <td className={cellule}>
                  <span className="font-semibold">{t.titre}</span>
                  <span className="block text-[7.5pt] text-black/60">{t.numero}</span>
                </td>
                <td className={cellule}>
                  {LIBELLE_PRIORITE[t.priorite]} ×{POIDS_PRIORITE[t.priorite]}
                </td>
                <td className={`${cellule} text-center`}>{date(t.echeance)}</td>
                <td className={`${cellule} text-center`}>{date(t.termineeLe)}</td>
                <td className={cellule}>{LIBELLE_ISSUE[issueDe(t, e.calculeAu, e.periodeFin)]}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <div className="[break-inside:avoid]">
        <p className={titre} style={{ color: identite.couleur }}>
          Appréciation de la direction
        </p>
        <table className="w-full table-fixed border-collapse text-[9pt]">
          <tbody>
            <tr>
              <td className={`${cellule} h-[22mm] whitespace-pre-line`}>{e.commentaire ?? ""}</td>
            </tr>
          </tbody>
        </table>
        {fiche.evaluateur && <p className="mt-[1mm] text-[8pt] text-black/70">Évaluation établie par {fiche.evaluateur}.</p>}
      </div>

      <div className="[break-inside:avoid]">
        <p className={titre} style={{ color: identite.couleur }}>
          Observations du collaborateur
        </p>
        <table className="w-full table-fixed border-collapse text-[9pt]">
          <tbody>
            <tr>
              <td className={`${cellule} h-[16mm]`} />
            </tr>
          </tbody>
        </table>
      </div>

      <div className="mt-[6mm] grid grid-cols-3 gap-[5mm] text-[8.5pt] [break-inside:avoid]">
        {[
          ["Le collaborateur", "Lu et pris connaissance, date et signature"],
          ["Le responsable hiérarchique", "Date et signature"],
          ["La direction générale", "Visa"],
        ].map(([qui, quoi]) => (
          <div key={qui} className="flex h-[24mm] flex-col border border-black/40 px-[2mm] py-[1.5mm]">
            <p className="font-bold">{qui}</p>
            <p className="text-[7.5pt] text-black/60">{quoi}</p>
          </div>
        ))}
      </div>
    </FeuilleA4>
  );
}

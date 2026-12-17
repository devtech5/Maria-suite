import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import type { IdentiteEntreprise } from "@/lib/identite";
import type { RapportComplet } from "@/modules/taches/rapports";
import { LIBELLE_STATUT_LIGNE, formatDuree } from "@/modules/taches/rapports-regles";

const JOUR = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Abidjan" });
const date = (iso: string) => iso.split("-").reverse().join("/");
const LIGNES_VIERGES = 8;

function Case({ coche = false, children }: { coche?: boolean; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-[1.5mm]">
      <span className="inline-flex size-[3.2mm] shrink-0 items-center justify-center border border-black/60 text-[7pt] font-bold leading-none">{coche ? "✕" : ""}</span>
      {children}
    </span>
  );
}

/**
 * Le rapport journalier des tâches sur papier à en-tête : rempli depuis un
 * rapport de l'application (`rapport`), ou vierge (`rapport` nul) pour le
 * personnel qui le remplit à la main. Collaborateur, tâches du jour,
 * blocages, programme du lendemain, appréciation du responsable et visas.
 */
export function DocumentRapportJournalier({ identite, rapport }: { identite: IdentiteEntreprise; rapport: RapportComplet | null }) {
  const r = rapport;
  const f = r?.fiche;
  const cellule = "border border-black/40 px-[2mm] py-[1.5mm] align-top";
  const libelle = "w-[36mm] bg-black/[0.04] font-semibold";
  const vide = <span className="inline-block min-h-[5mm]">&nbsp;</span>;
  const titre = "mb-[2mm] mt-[5mm] text-[9.5pt] font-bold uppercase tracking-wide";
  const lignes = r?.lignes ?? [];

  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">Rapport journalier des tâches</p>
        <p className="text-[9pt]">
          N° {r?.numero ? <span className="font-semibold">{r.numero}</span> : <span className="inline-block min-w-[32mm] border-b border-dotted border-black/50">&nbsp;</span>}
        </p>
        {r?.soumisLe && <p className="text-[9pt]">Soumis le {JOUR.format(r.soumisLe)}</p>}
      </TitreDocument>

      <p className={titre} style={{ color: identite.couleur }}>
        Le collaborateur
      </p>
      <table className="w-full table-fixed border-collapse text-[9pt]">
        <tbody>
          <tr>
            <td className={`${cellule} ${libelle}`}>Nom et prénoms</td>
            <td className={cellule} colSpan={3}>
              {f ? <span className="font-semibold">{f.nom}</span> : vide}
            </td>
          </tr>
          <tr>
            <td className={`${cellule} ${libelle}`}>Matricule</td>
            <td className={cellule}>{f ? (f.matricule ?? "—") : vide}</td>
            <td className={`${cellule} ${libelle}`}>Service</td>
            <td className={cellule}>{f ? (f.service ?? "—") : vide}</td>
          </tr>
          <tr>
            <td className={`${cellule} ${libelle}`}>Fonction</td>
            <td className={cellule}>{f ? (f.poste ?? "—") : vide}</td>
            <td className={`${cellule} ${libelle}`}>Date</td>
            <td className={cellule}>{r ? date(r.jour) : vide}</td>
          </tr>
        </tbody>
      </table>

      <p className={titre} style={{ color: identite.couleur }}>
        Tâches de la journée
      </p>
      <table className="w-full table-fixed border-collapse text-[8.5pt]">
        <thead>
          <tr className="bg-black/[0.04] text-left">
            <th className={`${cellule} w-[7mm] text-center`}>#</th>
            <th className={`${cellule} w-[52mm]`}>Tâche</th>
            <th className={`${cellule} w-[20mm]`}>Statut</th>
            <th className={`${cellule} w-[15mm] text-center`}>Avanc.</th>
            <th className={`${cellule} w-[16mm] text-center`}>Temps</th>
            <th className={cellule}>Ce qui a été fait / observations</th>
          </tr>
        </thead>
        <tbody>
          {r
            ? lignes.map((l, i) => (
                <tr key={i} className="[break-inside:avoid]">
                  <td className={`${cellule} text-center`}>{i + 1}</td>
                  <td className={cellule}>
                    <span className="font-semibold">{l.libelle}</span>
                    <span className="block text-[7.5pt] text-black/60">{l.numero ?? "Hors tâche"}</span>
                  </td>
                  <td className={cellule}>{LIBELLE_STATUT_LIGNE[l.statut]}</td>
                  <td className={`${cellule} text-center`}>{l.avancement === null ? "—" : `${l.avancement} %`}</td>
                  <td className={`${cellule} text-center`}>{formatDuree(l.minutes)}</td>
                  <td className={`${cellule} whitespace-pre-line`}>{l.commentaire || "—"}</td>
                </tr>
              ))
            : Array.from({ length: LIGNES_VIERGES }, (_, i) => (
                <tr key={i}>
                  <td className={`${cellule} h-[9mm] text-center`}>{i + 1}</td>
                  <td className={cellule} />
                  <td className={cellule} />
                  <td className={cellule} />
                  <td className={cellule} />
                  <td className={cellule} />
                </tr>
              ))}
          <tr>
            <td className={`${cellule} text-right font-bold`} colSpan={4}>
              Total temps
            </td>
            <td className={`${cellule} text-center font-bold`}>{r ? formatDuree(r.minutes) : ""}</td>
            <td className={cellule} />
          </tr>
        </tbody>
      </table>

      <div className="[break-inside:avoid]">
        <p className={titre} style={{ color: identite.couleur }}>
          Difficultés et blocages
        </p>
        <table className="w-full table-fixed border-collapse text-[9pt]">
          <tbody>
            <tr>
              <td className={`${cellule} h-[16mm] whitespace-pre-line`}>{r ? r.difficultes || "Aucune." : ""}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="[break-inside:avoid]">
        <p className={titre} style={{ color: identite.couleur }}>
          Prévu pour demain
        </p>
        <table className="w-full table-fixed border-collapse text-[9pt]">
          <tbody>
            <tr>
              <td className={`${cellule} h-[16mm] whitespace-pre-line`}>{r ? r.prevuDemain || "—" : ""}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="[break-inside:avoid]">
        <p className={titre} style={{ color: identite.couleur }}>
          Appréciation du responsable
        </p>
        <table className="w-full table-fixed border-collapse text-[9pt]">
          <tbody>
            <tr>
              <td className={`${cellule} ${libelle}`}>Décision</td>
              <td className={cellule}>
                <span className="flex flex-wrap gap-x-[8mm] gap-y-[1mm]">
                  <Case coche={r?.statut === "valide"}>Validé</Case>
                  <Case coche={r?.statut === "a_reprendre"}>À reprendre</Case>
                </span>
                {r?.examinateur && r.examineLe && (
                  <span className="mt-[1mm] block text-black/70">
                    par {r.examinateur} le {JOUR.format(r.examineLe)}
                  </span>
                )}
              </td>
            </tr>
            <tr>
              <td className={`${cellule} ${libelle}`}>Commentaire</td>
              <td className={`${cellule} h-[12mm]`}>{r?.commentaire ?? ""}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="mt-[6mm] grid grid-cols-3 gap-[5mm] text-[8.5pt] [break-inside:avoid]">
        {["Le collaborateur", "Le responsable hiérarchique", "La direction"].map((qui) => (
          <div key={qui} className="flex h-[24mm] flex-col border border-black/40 px-[2mm] py-[1.5mm]">
            <p className="font-bold">{qui}</p>
            <p className="text-[7.5pt] text-black/60">{qui === "La direction" ? "Visa" : "Date et signature"}</p>
          </div>
        ))}
      </div>
    </FeuilleA4>
  );
}

import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import type { IdentiteEntreprise } from "@/lib/identite";
import type { TacheEnRetard } from "@/modules/taches/rapports";
import { formatDuree, heuresArrondies, moisLisible, pourcent, type ActiviteNotee, type Attendu, type LigneService, type Periode } from "@/modules/taches/rapports-regles";

const court = (iso: string) => iso.split("-").reverse().join("/").slice(0, 5);
const fmt = (n: number) => new Intl.NumberFormat("fr-FR").format(n).replace(/\u202f/g, " ");

export interface DonneesRapportPeriode {
  periode: Periode;
  joursOuvres: number;
  services: LigneService[];
  total: LigneService;
  creees: number;
  terminees: ActiviteNotee[];
  bloquees: ActiviteNotee[];
  retards: TacheEnRetard[];
  /** Semestre : le récap mois par mois. */
  mois?: { mois: string; rendus: number; terminees: number; minutes: number }[];
  /** Jour : qui n'a pas rendu son rapport. */
  sansRapport?: Attendu[];
  /** Lundi qui suit : la réunion de direction où le rapport se présente. */
  reunion?: string | null;
}

const TITRES: Record<Periode["genre"], string> = {
  jour: "Récapitulatif journalier des tâches",
  semaine: "Rapport hebdomadaire des tâches",
  semestre: "Rapport semestriel des tâches",
};

/**
 * Le récap des tâches d'une période sur papier à en-tête, pour la réunion de
 * direction : chiffres, détail par service (et par mois pour un semestre),
 * principales tâches terminées, ce qui bloque ou est en retard, puis une case
 * pour les décisions et les visas.
 */
export function DocumentRapportPeriode({ identite, d }: { identite: IdentiteEntreprise; d: DonneesRapportPeriode }) {
  const cellule = "border border-black/40 px-[2mm] py-[1.2mm] align-top";
  const entete = `${cellule} bg-black/[0.04] font-semibold`;
  const titre = "mb-[2mm] mt-[5mm] text-[9.5pt] font-bold uppercase tracking-wide";
  const t = d.total;
  const avecJour = d.periode.genre !== "jour";

  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">{TITRES[d.periode.genre]}</p>
        <p className="text-[9pt] font-semibold">{d.periode.libelle}</p>
        {d.reunion && <p className="text-[9pt]">Réunion de direction du {d.reunion}</p>}
      </TitreDocument>

      <p className={titre} style={{ color: identite.couleur }}>
        En chiffres
      </p>
      <table className="w-full table-fixed border-collapse text-center text-[8.5pt]">
        <thead>
          <tr>
            {["Rapports rendus", "Validés", "Lignes terminées", "Tâches créées", "Blocages signalés", "Temps déclaré"].map((x) => (
              <th key={x} className={entete}>
                {x}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="text-[10pt]">
            <td className={cellule}>
              <span className="font-bold">
                {fmt(t.rendus)} / {fmt(t.attendus)}
              </span>
              <span className="block text-[8pt]">{pourcent(t.rendus, t.attendus)} %</span>
            </td>
            <td className={`${cellule} font-bold`}>{fmt(t.valides)}</td>
            <td className={`${cellule} font-bold`}>{fmt(t.terminees)}</td>
            <td className={`${cellule} font-bold`}>{fmt(d.creees)}</td>
            <td className={`${cellule} font-bold`}>{fmt(t.bloquees)}</td>
            <td className={`${cellule} font-bold`}>{fmt(heuresArrondies(t.minutes))} h</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-[1mm] text-[7.5pt] text-black/60">
        Rapports attendus : collaborateurs en poste ayant un compte × {d.joursOuvres} jour(s) ouvré(s), du lundi au samedi.
      </p>

      <p className={titre} style={{ color: identite.couleur }}>
        Par service
      </p>
      <table className="w-full table-fixed border-collapse text-[8.5pt]">
        <thead>
          <tr>
            <th className={`${entete} w-[52mm] text-left`}>Service</th>
            <th className={`${entete} text-center`}>Rendus</th>
            <th className={`${entete} text-center`}>Validés</th>
            <th className={`${entete} text-center`}>Terminées</th>
            <th className={`${entete} text-center`}>Blocages</th>
            <th className={`${entete} text-center`}>Temps</th>
          </tr>
        </thead>
        <tbody>
          {[...d.services, t].map((s) => (
            <tr key={s.service} className={s === t ? "font-bold" : ""}>
              <td className={cellule}>{s.service}</td>
              <td className={`${cellule} text-center`}>
                {fmt(s.rendus)} / {fmt(s.attendus)}
              </td>
              <td className={`${cellule} text-center`}>{fmt(s.valides)}</td>
              <td className={`${cellule} text-center`}>{fmt(s.terminees)}</td>
              <td className={`${cellule} text-center`}>{fmt(s.bloquees)}</td>
              <td className={`${cellule} text-center`}>{d.periode.genre === "jour" ? formatDuree(s.minutes) : `${fmt(heuresArrondies(s.minutes))} h`}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {d.mois && (
        <div className="[break-inside:avoid]">
          <p className={titre} style={{ color: identite.couleur }}>
            Mois par mois
          </p>
          <table className="w-full table-fixed border-collapse text-[8.5pt]">
            <thead>
              <tr>
                <th className={`${entete} text-left`}>Mois</th>
                <th className={`${entete} text-center`}>Rapports rendus</th>
                <th className={`${entete} text-center`}>Lignes terminées</th>
                <th className={`${entete} text-center`}>Temps déclaré</th>
              </tr>
            </thead>
            <tbody>
              {d.mois.map((m) => (
                <tr key={m.mois}>
                  <td className={cellule}>{moisLisible(m.mois)}</td>
                  <td className={`${cellule} text-center`}>{fmt(m.rendus)}</td>
                  <td className={`${cellule} text-center`}>{fmt(m.terminees)}</td>
                  <td className={`${cellule} text-center`}>{fmt(heuresArrondies(m.minutes))} h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className={titre} style={{ color: identite.couleur }}>
        Principales tâches terminées
      </p>
      <table className="w-full table-fixed border-collapse text-[8.5pt]">
        <thead>
          <tr>
            <th className={`${entete} w-[28mm] text-left`}>N°</th>
            <th className={`${entete} text-left`}>Tâche</th>
            <th className={`${entete} w-[40mm] text-left`}>Responsable</th>
            {avecJour && <th className={`${entete} w-[14mm] text-center`}>Le</th>}
          </tr>
        </thead>
        <tbody>
          {d.terminees.length === 0 ? (
            <tr>
              <td className={cellule} colSpan={avecJour ? 4 : 3}>
                Aucune tâche terminée déclarée.
              </td>
            </tr>
          ) : (
            d.terminees.map((x, i) => (
              <tr key={i} className="[break-inside:avoid]">
                <td className={cellule}>{x.numero ?? "Hors tâche"}</td>
                <td className={cellule}>{x.libelle}</td>
                <td className={cellule}>{x.nom}</td>
                {avecJour && <td className={`${cellule} text-center`}>{court(x.jour)}</td>}
              </tr>
            ))
          )}
        </tbody>
      </table>

      <p className={titre} style={{ color: identite.couleur }}>
        Bloquées ou en retard : à traiter en réunion
      </p>
      <table className="w-full table-fixed border-collapse text-[8.5pt]">
        <thead>
          <tr>
            <th className={`${entete} text-left`}>Tâche</th>
            <th className={`${entete} w-[38mm] text-left`}>Responsable</th>
            <th className={`${entete} w-[18mm] text-center`}>Échéance</th>
            <th className={`${entete} w-[52mm] text-left`}>Motif</th>
          </tr>
        </thead>
        <tbody>
          {d.bloquees.length + d.retards.length === 0 ? (
            <tr>
              <td className={cellule} colSpan={4}>
                Rien de bloqué ni en retard.
              </td>
            </tr>
          ) : (
            <>
              {d.bloquees.map((x, i) => (
                <tr key={`b${i}`} className="[break-inside:avoid]">
                  <td className={cellule}>
                    {x.libelle}
                    {x.numero && <span className="block text-[7.5pt] text-black/60">{x.numero}</span>}
                  </td>
                  <td className={cellule}>{x.nom}</td>
                  <td className={`${cellule} text-center`}>—</td>
                  <td className={cellule}>Bloquée le {court(x.jour)}{x.commentaire ? ` : ${x.commentaire}` : ""}</td>
                </tr>
              ))}
              {d.retards.map((x) => (
                <tr key={x.numero} className="[break-inside:avoid]">
                  <td className={cellule}>
                    {x.titre}
                    <span className="block text-[7.5pt] text-black/60">{x.numero}</span>
                  </td>
                  <td className={cellule}>{x.responsable}</td>
                  <td className={`${cellule} text-center`}>{court(x.echeance)}</td>
                  <td className={cellule}>Échéance dépassée</td>
                </tr>
              ))}
            </>
          )}
        </tbody>
      </table>

      {d.sansRapport && (
        <>
          <p className={titre} style={{ color: identite.couleur }}>
            Sans rapport ({d.sansRapport.length})
          </p>
          <p className="text-[8.5pt]">{d.sansRapport.length ? d.sansRapport.map((a) => a.nom).join(", ") : "Tout le monde a rendu son rapport."}</p>
        </>
      )}

      <div className="[break-inside:avoid]">
        <p className={titre} style={{ color: identite.couleur }}>
          Décisions de la réunion
        </p>
        <div className="h-[26mm] border border-black/40" />
      </div>

      <div className="mt-[6mm] grid grid-cols-3 gap-[5mm] text-[8.5pt] [break-inside:avoid]">
        {[
          ["Établi par", "Nom, date et signature"],
          ["Le Gérant", "Date et signature"],
          ["La direction générale", "Visa"],
        ].map(([qui, sous]) => (
          <div key={qui} className="flex h-[24mm] flex-col border border-black/40 px-[2mm] py-[1.5mm]">
            <p className="font-bold">{qui}</p>
            <p className="text-[7.5pt] text-black/60">{sous}</p>
          </div>
        ))}
      </div>
    </FeuilleA4>
  );
}

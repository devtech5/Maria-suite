import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import { GrilleVisas } from "@/components/signatures/grille-visas";
import type { CaseImprimee } from "@/modules/documents/visas/regles";
import { fmt, fmtDateIso } from "@/lib/format";
import type { IdentiteEntreprise } from "@/lib/identite";
import { dateLocale, symboleCourt } from "@/lib/reglages";
import type { OrdreComplet } from "@/modules/ordres-mission/ordres";
import { TRANSPORTS, joursMission } from "@/modules/ordres-mission/regles";

const JOUR = dateLocale({ dateStyle: "long" });

/** L'ordre de mission validé, sur papier à en-tête : qui part, où, quand, comment, et les visas à recueillir sur place. */
export function DocumentOrdreMission({ identite, complet, cases }: { identite: IdentiteEntreprise; complet: OrdreComplet; cases: CaseImprimee[] }) {
  const { ordre: o, missionnaires, noms } = complet;
  const jours = joursMission(o.depart, o.retour);
  const cellule = "border border-black/40 px-[2.5mm] py-[1.6mm] align-top";
  const libelle = "w-[42mm] bg-black/[0.04] font-semibold";
  const titre = "mb-[1.5mm] mt-[4.5mm] text-[9.5pt] font-bold uppercase tracking-wide";
  const lignes: [string, React.ReactNode][] = [
    ["Département", o.departement],
    ["Objet", o.objet],
    ["Destination", o.destination],
    ["Durée", `Du ${fmtDateIso(o.depart)} au ${fmtDateIso(o.retour)}, soit ${jours} jour${jours > 1 ? "s" : ""}`],
    ["Transport", [TRANSPORTS[o.transport], o.transportPrecision].filter(Boolean).join(", ")],
    ...(o.hebergement ? [["Hébergement", o.hebergement] as [string, string]] : []),
    ...(o.instructions ? [["Instructions", <span key="i" className="whitespace-pre-line">{o.instructions}</span>] as [string, React.ReactNode]] : []),
  ];
  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">Ordre de mission</p>
        <p className="text-[9pt]">
          N° <span className="font-semibold">{o.numero}</span>
        </p>
        {o.valideLe && <p className="text-[9pt]">Validé le {JOUR.format(o.valideLe)}</p>}
      </TitreDocument>

      <p className={titre} style={{ color: identite.couleur }}>
        {missionnaires.length > 1 ? "Les personnes en mission" : "La personne en mission"}
      </p>
      <table className="w-full border-collapse text-[9pt]">
        <tbody>
          {missionnaires.map((m, i) => (
            <tr key={m.employeeId}>
              <td className={`${cellule} font-semibold`}>
                {m.nom}
                {i === 0 && missionnaires.length > 1 && <span className="font-normal"> (chef de mission)</span>}
              </td>
              <td className={`${cellule} w-[75mm]`}>{m.fonction ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className={titre} style={{ color: identite.couleur }}>
        La mission
      </p>
      <table className="w-full table-fixed border-collapse text-[9pt]">
        <tbody>
          {lignes.map(([nom, valeur]) => (
            <tr key={nom}>
              <td className={`${cellule} ${libelle}`}>{nom}</td>
              <td className={cellule}>{valeur}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {o.total > 0 && (
        <>
          <p className={titre} style={{ color: identite.couleur }}>
            Prise en charge
          </p>
          <table className="w-full border-collapse text-[9pt]">
            <tbody>
              {o.montantJournalier !== null && (
                <tr>
                  <td className={cellule}>
                    Perdiem {o.baremeLibelle} : {fmt(o.montantJournalier)} {symboleCourt()} par jour, {jours} jour{jours > 1 ? "s" : ""}, {missionnaires.length} personne{missionnaires.length > 1 ? "s" : ""}
                  </td>
                  <td className={`${cellule} w-[40mm] text-right`}>
                    {fmt(o.totalPerdiem)} {symboleCourt()}
                  </td>
                </tr>
              )}
              {o.frais.map((f, i) => (
                <tr key={i}>
                  <td className={cellule}>{f.libelle}</td>
                  <td className={`${cellule} w-[40mm] text-right`}>
                    {fmt(f.montant)} {symboleCourt()}
                  </td>
                </tr>
              ))}
              <tr className="bg-black/[0.04] font-bold">
                <td className={cellule}>Total</td>
                <td className={`${cellule} text-right`}>
                  {fmt(o.total)} {symboleCourt()}
                </td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      <p className="mt-[4mm] text-[9pt]">Les autorités civiles et militaires sont priées de faciliter l&apos;accomplissement de cette mission.</p>
      <p className="mt-[1mm] text-[9pt]">Au retour, un rapport écrit est remis au supérieur direct dans les cinq (5) jours ouvrables.</p>
      <p className="mt-[1mm] text-[8pt] text-black/70">
        Demandé par {noms.soumis}, révisé par {noms.revise ?? noms.valide}, validé par {noms.valide}.
      </p>

      <GrilleVisas cases={cases} hauteur="24mm" className="mt-[4mm]" />

      <table className="mt-[4mm] w-full table-fixed border-collapse text-[8.5pt]">
        <tbody>
          <tr>
            {["Visa d'arrivée à destination", "Visa de départ de destination"].map((v) => (
              <td key={v} className={`${cellule} h-[22mm]`}>
                <span className="font-semibold">{v}</span>
                <span className="block text-black/60">Date, cachet et signature</span>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </FeuilleA4>
  );
}

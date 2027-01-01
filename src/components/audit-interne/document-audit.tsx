import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import { fmt, fmtDateIso } from "@/lib/format";
import type { IdentiteEntreprise } from "@/lib/identite";
import { symboleCourt } from "@/lib/reglages";
import { GRAVITES, LIBELLES_VERIFICATION, ORGANISMES, comparerAudits, ligneEnDefaut, type LigneArretee } from "@/modules/audit-interne/regles";
import type { AuditArrete } from "@/modules/audit-interne/requetes";

const CELLULE = "border border-black/30 px-[1.4mm] py-[1mm] align-top";
const TITRE = "mb-[1.5mm] mt-[5mm] text-[10pt] font-bold uppercase tracking-wide [break-after:avoid]";

function Table({ colonnes, lignes }: { colonnes: string[]; lignes: { cle: string; cases: React.ReactNode[] }[] }) {
  if (lignes.length === 0) return <p className="text-[9pt]">Néant.</p>;
  return (
    <table className="w-full border-collapse text-[8.5pt]">
      <thead>
        <tr className="bg-black/[0.05]">
          {colonnes.map((c) => (
            <th key={c} className={`${CELLULE} text-left font-semibold`}>{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lignes.map((l) => (
          <tr key={l.cle} className="[break-inside:avoid]">
            {l.cases.map((v, i) => (
              <td key={i} className={CELLULE}>{v}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Detail({ l }: { l: LigneArretee }) {
  const reste = l.nombre - l.exemples.length;
  return (
    <>
      <p className="font-semibold">{l.titre}</p>
      {l.precision && <p translate="no">{l.precision}</p>}
      {l.exemples.map((e, i) => (
        <p key={i} translate="no">{`– ${e}`}</p>
      ))}
      {l.exemples.length > 0 && reste > 0 && <p>{`et ${reste} autre${reste > 1 ? "s" : ""}.`}</p>}
      <p className="italic">{`À faire : ${l.remede}`}</p>
    </>
  );
}

/** Le rapport d'un audit arrêté : ce qu'il a figé, jamais l'état du jour. */
export function DocumentAudit({ identite, audit, precedent }: { identite: IdentiteEntreprise; audit: AuditArrete; precedent: AuditArrete | null }) {
  const { synthese: s, lignes, corrections } = audit.contenu;
  const couleur = { color: identite.couleur };
  const defauts = lignes.filter(ligneEnDefaut);
  const ecart = precedent && comparerAudits(precedent.contenu, audit.contenu);
  const titres = (etats: string[]) => lignes.filter((l) => etats.includes(l.etat)).map((l) => l.titre);
  const aVerifier = titres(["a_verifier"]);
  const nonJuges = titres(["impossible", "panne"]);
  // Le titre d'un contrôle nomme le défaut, celui d'un point affirme que tout va bien : on ne les mêle pas.
  const sains = (genre: LigneArretee["genre"]) => lignes.filter((l) => l.genre === genre && l.etat === "conforme").map((l) => l.titre);
  const justifies = lignes.flatMap((l) => l.justifiees.map((j, i) => ({ cle: `${l.cle}-${i}`, cases: [l.titre, j.libelle, `${j.motif}${j.par ? ` (${j.par})` : ""}`] })));
  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">Rapport d&apos;audit interne</p>
        <p className="text-[11pt] font-semibold">{audit.numero}</p>
        <p className="text-[9pt]">{`Arrêté le ${fmtDateIso(audit.jour)} par ${audit.arreteParNom}. Document confidentiel.`}</p>
      </TitreDocument>
      <p className="mt-[4mm] text-[9.5pt]">
        {`${defauts.length} point${defauts.length > 1 ? "s" : ""} à corriger : ${s.critique} critique${s.critique > 1 ? "s" : ""}, ${s.important} important${s.important > 1 ? "s" : ""}, ${s.a_surveiller} à surveiller. ${s.conformes} conforme${s.conformes > 1 ? "s" : ""}, ${s.aVerifier} à vérifier sur place, ${s.nonJuges} non contrôlé${s.nonJuges > 1 ? "s" : ""}.`}
      </p>
      {ecart && (
        <p className="mt-[1.5mm] text-[9pt]">{`Depuis ${precedent.numero} du ${fmtDateIso(precedent.jour)}. Réglé : ${ecart.resolus.join(" ; ") || "aucun point"}. Nouveau : ${ecart.nouveaux.join(" ; ") || "aucun point"}.`}</p>
      )}
      {audit.conclusion && (
        <section>
          <p className={TITRE} style={couleur}>Conclusion</p>
          <p className="whitespace-pre-line text-[9.5pt]" translate="no">{audit.conclusion}</p>
        </section>
      )}
      <p className={TITRE} style={couleur}>Points à corriger</p>
      <Table
        colonnes={["Gravité", "Organisme", "Constat", "Nombre", "Montant"]}
        lignes={defauts
          .sort((a, b) => Object.keys(GRAVITES).indexOf(a.gravite) - Object.keys(GRAVITES).indexOf(b.gravite))
          .map((l) => ({ cle: l.cle, cases: [GRAVITES[l.gravite], ORGANISMES[l.organisme], <Detail key="d" l={l} />, l.nombre, l.montant === null ? "—" : <span key="m" className="whitespace-nowrap">{`${fmt(l.montant)} ${symboleCourt()}`}</span>] }))}
      />
      <p className={TITRE} style={couleur}>Corrections confiées</p>
      <Table colonnes={["N°", "Correction", "Confiée à", "Avant le", "État"]} lignes={corrections.map((c) => ({ cle: c.numero, cases: [c.numero, c.texte, c.responsable ?? "—", c.echeance ? fmtDateIso(c.echeance) : "—", LIBELLES_VERIFICATION[c.etat]] }))} />
      {justifies.length > 0 && (
        <>
          <p className={TITRE} style={couleur}>Éléments justifiés</p>
          <Table colonnes={["Constat", "Élément", "Justification"]} lignes={justifies} />
        </>
      )}
      {[["À vérifier sur place", aVerifier], ["Non contrôlés", nonJuges], ["Contrôles sans anomalie", sains("controle")], ["Points déclarés conformes", sains("declaration")]].map(
        ([titre, liste]) =>
          liste.length > 0 && (
            <section key={titre as string}>
              <p className={TITRE} style={couleur}>{titre as string}</p>
              <p className="text-[9pt]">{(liste as string[]).join(" ; ")}.</p>
            </section>
          ),
      )}
      <p className="mt-[6mm] text-[8pt] italic">Rapport établi sur les seules données de l&apos;application et sur les réponses de ses utilisateurs. Il ne remplace pas l&apos;avis du comptable ou d&apos;un conseil fiscal, et ne garantit pas l&apos;absence de redressement.</p>
    </FeuilleA4>
  );
}

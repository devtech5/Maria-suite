import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import { fmtDateIso } from "@/lib/format";
import type { IdentiteEntreprise } from "@/lib/identite";
import { DOMAINES, GENRES_PIECE, GENRES_RENCONTRE, PRIORITES, STATUTS_MISSION, STATUTS_RECOMMANDATION, enRetard } from "@/modules/consultants/regles";
import type { cabinetPour } from "@/modules/consultants/requetes";

const CELLULE = "border border-black/30 px-[1.4mm] py-[1mm] align-top";
const TITRE = "mb-[1.5mm] mt-[5mm] text-[10pt] font-bold uppercase tracking-wide [break-after:avoid]";

function Liste({ titre, couleur, colonnes, lignes }: { titre: string; couleur: string; colonnes: string[]; lignes: { cle: string; cases: (string | null)[] }[] }) {
  return (
    <section>
      <p className={TITRE} style={{ color: couleur }}>{titre}</p>
      {lignes.length === 0 ? (
        <p className="text-[9pt]">Néant.</p>
      ) : (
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
                  <td key={i} className={`${CELLULE} whitespace-pre-line`}>{v || "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Le suivi à remettre au cabinet ou à la direction. Ni honoraires ni contrat : la feuille circule. */
export function DocumentSuivi({ identite, fiche, aujourdhui }: { identite: IdentiteEntreprise; fiche: NonNullable<Awaited<ReturnType<typeof cabinetPour>>>; aujourdhui: string }) {
  const { cabinet: c, contacts, missions, recommandations, pieces, rencontres } = fiche;
  const couleur = identite.couleur;
  const date = (d: string | null) => d && fmtDateIso(d);
  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">Suivi du cabinet consultant</p>
        <p className="text-[11pt] font-semibold" translate="no">{c.nom}</p>
        <p className="text-[9pt]">{`${DOMAINES[c.domaine]}. Établi le ${fmtDateIso(aujourdhui)}.`}</p>
      </TitreDocument>
      <p className="mt-[4mm] text-[9pt]">
        {[c.objet, contacts[0] && `Interlocuteur : ${contacts[0].nom}${contacts[0].fonction ? `, ${contacts[0].fonction}` : ""}`, c.suiviPar && `Suivi par ${c.suiviPar}`].filter(Boolean).join(". ")}
      </p>
      <Liste
        titre="Recommandations"
        couleur={couleur}
        colonnes={["Recommandation", "Priorité", "Confiée à", "Avant le", "État"]}
        lignes={recommandations.map((r) => ({ cle: r.id, cases: [r.texte, PRIORITES[r.priorite].replace("Priorité ", ""), r.responsable, date(r.echeance), `${enRetard(r.echeance, r.statut === "a_faire", aujourdhui) ? "En retard" : STATUTS_RECOMMANDATION[r.statut]}${r.reponse ? `\n${r.reponse}` : ""}`] }))}
      />
      <Liste titre="Missions" couleur={couleur} colonnes={["N°", "Objet", "Début", "Échéance", "État"]} lignes={missions.map((m) => ({ cle: m.id, cases: [m.numero, m.objet, date(m.debut), date(m.echeance), STATUTS_MISSION[m.statut]] }))} />
      <Liste titre="Rapports reçus" couleur={couleur} colonnes={["Reçu le", "Pièce", "Type"]} lignes={pieces.filter((p) => p.genre !== "contrat").map((p) => ({ cle: p.id, cases: [date(p.recueLe), p.nom, GENRES_PIECE[p.genre]] }))} />
      <Liste titre="Visites et réunions" couleur={couleur} colonnes={["Date", "Type", "Participants", "Compte rendu"]} lignes={rencontres.map((r) => ({ cle: r.id, cases: [date(r.jour), GENRES_RENCONTRE[r.genre], r.participants, r.compteRendu] }))} />
    </FeuilleA4>
  );
}

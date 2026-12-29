import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import { GrilleVisas } from "@/components/signatures/grille-visas";
import { fmtDateIso } from "@/lib/format";
import type { IdentiteEntreprise } from "@/lib/identite";
import { finSemaine } from "@/modules/activite-commerciale/regles";
import type { CaseImprimee } from "@/modules/documents/visas/regles";
import { avancementTravaux } from "@/modules/projets/journal-fiche";
import { afficherQuantite } from "@/modules/projets/journal-regles";
import { ETAPES, LIBELLE_AVIS, LIBELLE_ETAT_MATERIEL, LIBELLE_FAMILLE, LIBELLE_NATURE, LIBELLE_PHASE, LIBELLE_RESULTAT, MATERIEL, PHASES, conclusion, echeances } from "@/modules/technicien/regles";
import type { ControleVu, HebdoVu, PlanVu } from "@/modules/technicien/requetes";

interface Chantier {
  code: string;
  nom: string;
}
interface Commun {
  identite: IdentiteEntreprise;
  projet: Chantier;
  cases: CaseImprimee[];
}

const CELLULE = "border border-black/40 px-[2mm] py-[1.2mm] align-top";
const TABLE = "w-full table-fixed border-collapse text-[9pt]";

function Feuille({ identite, projet, cases, titre, sousTitre, children }: Commun & { titre: string; sousTitre: string; children: React.ReactNode }) {
  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">{titre}</p>
        <p className="text-[9pt]">{sousTitre}</p>
        <p className="text-[9pt]">
          Chantier <span className="font-semibold">{projet.nom}</span> ({projet.code})
        </p>
      </TitreDocument>
      {children}
      <GrilleVisas cases={cases} hauteur="26mm" className="mt-[6mm]" />
    </FeuilleA4>
  );
}

function Titre({ identite, children }: { identite: IdentiteEntreprise; children: React.ReactNode }) {
  return (
    <p className="mb-[2mm] mt-[5mm] text-[9.5pt] font-bold uppercase tracking-wide" style={{ color: identite.couleur }}>
      {children}
    </p>
  );
}

function Rubrique({ identite, titre, texte }: { identite: IdentiteEntreprise; titre: string; texte: string | null }) {
  return (
    <div>
      <Titre identite={identite}>{titre}</Titre>
      <div className="min-h-[9mm] whitespace-pre-line border border-black/40 px-[2mm] py-[1.5mm] text-[9pt]">{texte ?? ""}</div>
    </div>
  );
}

const Entete = ({ colonnes }: { colonnes: readonly (readonly [string, string])[] }) => (
  <thead>
    <tr className="bg-black/[0.04]">
      {colonnes.map(([l, classe]) => (
        <th key={l} className={`${CELLULE} ${classe}`}>
          {l}
        </th>
      ))}
    </tr>
  </thead>
);

export function DocumentPlan({ plan: p, ...commun }: Commun & { plan: PlanVu }) {
  const { identite } = commun;
  const dates = echeances(p.debut);
  return (
    <Feuille {...commun} titre="Plan de travail du technicien" sousTitre={`N° ${p.numero} · études à partir du ${fmtDateIso(p.debut)}${p.pretLe ? "" : " · en préparation"}`}>
      <Rubrique identite={identite} titre="Objectifs du chantier" texte={p.objectifs} />
      <Rubrique identite={identite} titre={`Faisabilité : ${p.avis ? LIBELLE_AVIS[p.avis] : "avis à donner"}`} texte={p.contraintes} />
      <Titre identite={identite}>Travaux à effectuer</Titre>
      <table className={TABLE}>
        <Entete colonnes={[["Étape", "text-left"], ["Faite le", "w-[24mm]"], ["Par", "w-[45mm]"]]} />
        <tbody>
          {PHASES.flatMap((phase) => [
            <tr key={phase} className="bg-black/[0.04]">
              <td className={`${CELLULE} font-semibold`} colSpan={3}>
                {LIBELLE_PHASE[phase]}
                {(phase === "etudes" || phase === "planification") && `, à finir le ${fmtDateIso(dates[phase])}`}
              </td>
            </tr>,
            ...ETAPES.filter((e) => e.phase === phase).map((e) => {
              const f = p.etapes.find((x) => x.cle === e.cle);
              return (
                <tr key={e.cle}>
                  <td className={CELLULE}>{e.libelle}</td>
                  <td className={`${CELLULE} text-center`}>{f ? fmtDateIso(f.faiteLe) : ""}</td>
                  <td className={CELLULE}>{f?.par}</td>
                </tr>
              );
            }),
          ])}
        </tbody>
      </table>
      <div className="[break-inside:avoid]">
        <Titre identite={identite}>Moyens matériels</Titre>
        <div className="grid grid-cols-2 gap-[4mm]">
          {(["protection", "controle"] as const).map((famille) => (
            <table key={famille} className={TABLE}>
              <Entete colonnes={[[LIBELLE_FAMILLE[famille], "text-left"], ["État", "w-[24mm]"]]} />
              <tbody>
                {MATERIEL.filter((m) => m.famille === famille).map((m) => (
                  <tr key={m.cle}>
                    <td className={CELLULE}>{m.libelle}</td>
                    <td className={`${CELLULE} text-center`}>{LIBELLE_ETAT_MATERIEL[p.materiel[m.cle] ?? "manquant"]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      </div>
    </Feuille>
  );
}

export function DocumentHebdo({ rapport: r, ...commun }: Commun & { rapport: HebdoVu }) {
  const { identite } = commun;
  const c = r.chiffres;
  if (!c) return null;
  const lignes = [
    ["Jours tenus", String(c.joursTenus)],
    ["Jours d'intempéries", String(c.joursIntemperies)],
    ["Jours sans fiche", c.joursSansFiche.map((j) => fmtDateIso(j)).join(", ") || "Aucun"],
    ["Journées d'ouvrier", `${c.journeesHomme} (${c.effectifMax} personnes au plus)`],
    ["Avancement", c.avancement === null ? "Non renseigné" : `${c.avancement} %`],
    ["Contrôles", `${c.controles}, dont ${c.nonConformites} point${c.nonConformites > 1 ? "s" : ""} non conforme${c.nonConformites > 1 ? "s" : ""}`],
    ["Réserves", `${c.reservesOuvertes} ouverte${c.reservesOuvertes > 1 ? "s" : ""}, ${c.reservesLevees} levée${c.reservesLevees > 1 ? "s" : ""} dans la semaine`],
    ["Livraisons", c.approvisionnements.join(" ; ") || "Aucune"],
    ["Incidents", c.incidents.map((i) => `${fmtDateIso(i.jour)} : ${i.texte}`).join("\n") || "Aucun"],
  ];
  return (
    <Feuille {...commun} titre="Rapport hebdomadaire de chantier" sousTitre={`N° ${r.numero} · semaine du ${fmtDateIso(r.semaine)} au ${fmtDateIso(finSemaine(r.semaine))}${r.redacteur ? ` · ${r.redacteur}` : ""}`}>
      <Titre identite={identite}>La semaine</Titre>
      <table className={TABLE}>
        <tbody>
          {lignes.map(([l, v]) => (
            <tr key={l}>
              <td className={`${CELLULE} w-[45mm] bg-black/[0.04] font-semibold`}>{l}</td>
              <td className={`${CELLULE} whitespace-pre-line`}>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {c.travaux.length > 0 && (
        <>
          <Titre identite={identite}>Travaux exécutés</Titre>
          <table className={TABLE}>
            <Entete colonnes={[["Désignation", "text-left"], ["Unité", "w-[16mm]"], ["Prévu", "w-[22mm]"], ["Semaine", "w-[22mm]"], ["Cumul", "w-[22mm]"], ["Av.", "w-[16mm]"]]} />
            <tbody>
              {c.travaux.map((t) => {
                const av = avancementTravaux(t.cumul, t.prevue);
                return (
                  <tr key={`${t.designation}|${t.unite}`}>
                    <td className={CELLULE}>{t.designation}</td>
                    <td className={`${CELLULE} text-center`}>{t.unite}</td>
                    <td className={`${CELLULE} text-right`}>{t.prevue === null ? "" : afficherQuantite(t.prevue)}</td>
                    <td className={`${CELLULE} text-right`}>{afficherQuantite(t.semaine)}</td>
                    <td className={`${CELLULE} text-right`}>{afficherQuantite(t.cumul)}</td>
                    <td className={`${CELLULE} text-right`}>{av === null ? "" : `${av} %`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
      <Rubrique identite={identite} titre="Bilan de la semaine" texte={r.bilan} />
      <Rubrique identite={identite} titre="Difficultés" texte={r.difficultes} />
      <Rubrique identite={identite} titre="Besoins et approvisionnements" texte={r.besoins} />
      <Rubrique identite={identite} titre="Semaine prochaine" texte={r.semaineProchaine} />
      {r.commentaire && <Rubrique identite={identite} titre="Observations du responsable des travaux" texte={r.commentaire} />}
    </Feuille>
  );
}

export function DocumentControle({ controle: c, ...commun }: Commun & { controle: ControleVu }) {
  const { identite } = commun;
  return (
    <Feuille {...commun} titre={c.nature === "reception" ? "Procès-verbal de réception" : LIBELLE_NATURE[c.nature]} sousTitre={`N° ${c.numero} · ${c.ouvrage} · le ${fmtDateIso(c.jour)}${c.controleur ? ` · ${c.controleur}` : ""}`}>
      {c.presents && <p className="mt-[4mm] text-[9pt]">Présents : {c.presents}</p>}
      <Titre identite={identite}>Points contrôlés</Titre>
      <table className={TABLE}>
        <Entete colonnes={[["Point", "text-left"], ["Résultat", "w-[30mm]"], ["Observation", "w-[70mm] text-left"]]} />
        <tbody>
          {c.points.map((p) => (
            <tr key={p.libelle}>
              <td className={CELLULE}>{p.libelle}</td>
              <td className={`${CELLULE} text-center ${p.resultat === "non_conforme" ? "font-bold" : ""}`}>{LIBELLE_RESULTAT[p.resultat]}</td>
              <td className={CELLULE}>{p.observation}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-[4mm] border border-black/40 px-[2mm] py-[2mm] text-center text-[11pt] font-bold">{conclusion(c.nature, c.points)}</p>
      {c.reserves.length > 0 && (
        <>
          <Titre identite={identite}>Réserves</Titre>
          <table className={TABLE}>
            <Entete colonnes={[["Réserve", "text-left"], ["À corriger par", "w-[36mm] text-left"], ["Avant le", "w-[24mm]"], ["Levée", "w-[48mm] text-left"]]} />
            <tbody>
              {c.reserves.map((r) => (
                <tr key={r.id}>
                  <td className={CELLULE}>
                    {r.point} : {r.description}
                  </td>
                  <td className={CELLULE}>{r.chargeDe}</td>
                  <td className={`${CELLULE} text-center`}>{r.echeance && fmtDateIso(r.echeance)}</td>
                  <td className={CELLULE}>{r.leveeLe && `Le ${fmtDateIso(r.leveeLe)} : ${r.leveeNote}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <Rubrique identite={identite} titre="Observations" texte={c.observations} />
    </Feuille>
  );
}

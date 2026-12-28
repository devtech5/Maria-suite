import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import type { IdentiteEntreprise } from "@/lib/identite";
import { effectifFiche, avancementTravaux, type FicheJournal } from "@/modules/projets/journal-fiche";
import type { PageJournal } from "@/modules/projets/journal";
import { LIBELLE_METEO, LIBELLE_SENS_MATERIEL, LIBELLE_STATUT_JOURNAL, afficherQuantite, estMeteo } from "@/modules/projets/journal-regles";

const CELLULE = "border border-black/50 px-[1.8mm] py-[1mm] align-top";
const BANDE = "border border-black/50 bg-black/[0.08] px-[1.8mm] py-[1mm] text-left font-bold uppercase";
const quantite = (v: number | null | undefined) => (v === null || v === undefined ? "" : afficherQuantite(v));
const HORODATE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Abidjan" });

interface Colonne {
  titre: string;
  largeur?: string;
  droite?: boolean;
}

/** Un tableau numéroté de la fiche, complété de lignes vides jusqu'à `minimum` pour qu'on puisse y ajouter à la main. */
function TableauFiche({ titre, colonnes, lignes, minimum, total }: { titre: string; colonnes: Colonne[]; lignes: string[][]; minimum: number; total?: string[] }) {
  const completes = [...lignes, ...Array.from({ length: Math.max(0, minimum - lignes.length) }, () => colonnes.map(() => ""))];
  return (
    <table className={`mt-[3mm] w-full table-fixed border-collapse text-[8.5pt] ${completes.length <= 12 ? "[break-inside:avoid]" : ""}`}>
      <colgroup>
        <col style={{ width: "8mm" }} />
        {colonnes.map((c) => (
          <col key={c.titre} style={c.largeur ? { width: c.largeur } : undefined} />
        ))}
      </colgroup>
      <tbody>
        <tr className="[break-after:avoid]">
          <th colSpan={colonnes.length + 1} className={BANDE}>
            {titre}
          </th>
        </tr>
        <tr className="text-[7.5pt] uppercase [break-after:avoid]">
          <th className={`${CELLULE} text-left`}>N°</th>
          {colonnes.map((c) => (
            <th key={c.titre} className={`${CELLULE} ${c.droite ? "text-right" : "text-left"}`}>
              {c.titre}
            </th>
          ))}
        </tr>
        {completes.map((l, i) => (
          <tr key={i} className="[break-inside:avoid]">
            <td className={`${CELLULE} h-[5.4mm]`}>{i < lignes.length ? i + 1 : ""}</td>
            {l.map((v, k) => (
              <td key={k} className={`${CELLULE} break-words ${colonnes[k].droite ? "text-right tabular-nums" : ""}`}>
                {v}
              </td>
            ))}
          </tr>
        ))}
        {total && (
          <tr className="font-bold [break-inside:avoid]">
            <td className={CELLULE} />
            {total.map((v, k) => (
              <td key={k} className={`${CELLULE} ${colonnes[k].droite ? "text-right tabular-nums" : ""}`}>
                {v}
              </td>
            ))}
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** Une rubrique en texte libre : un bandeau, puis un cadre haut d'au moins `hauteur`. */
function Rubrique({ titre, texte, hauteur }: { titre: string; texte: string | null | undefined; hauteur: string }) {
  return (
    <div className="mt-[3mm] text-[8.5pt] [break-inside:avoid]">
      <p className={BANDE}>{titre}</p>
      <p className={`${CELLULE} whitespace-pre-line border-t-0`} style={{ minHeight: hauteur }}>
        {texte}
      </p>
    </div>
  );
}

interface PropsDocument {
  identite: IdentiteEntreprise;
  projet: { code: string; nom: string };
  /** Nulle : la fiche vierge, à remplir à la main. */
  page: PageJournal | null;
  fiche: FicheJournal;
}

const LIBELLE = "font-bold uppercase text-[7.5pt]";
const dateDe = (page: PageJournal | null) => (page ? page.jour.split("-").reverse().join("/") : "......... / ......... / ................");
const climatDe = (page: PageJournal | null) => [page?.meteo && estMeteo(page.meteo) ? LIBELLE_METEO[page.meteo] : null, page?.arretIntemperies ? "chantier arrêté" : null].filter(Boolean).join(", ");
const redigeePar = (page: PageJournal | null) => (page?.soumisLe && page.redacteur ? `${page.redacteur}, soumise le ${HORODATE.format(page.soumisLe)}` : null);
const valideePar = (page: PageJournal | null) => (page?.valideLe && page.valideur ? `${page.valideur}, validée le ${HORODATE.format(page.valideLe)}` : null);

function Titre({ identite, projet, page, sousTitre }: Pick<PropsDocument, "identite" | "projet" | "page"> & { sousTitre?: string }) {
  return (
    <TitreDocument identite={identite}>
      <p className="text-[14pt] font-bold uppercase tracking-wide">Journal de chantier</p>
      {sousTitre && <p className="text-[9pt] font-semibold uppercase">{sousTitre}</p>}
      <p className="text-[9pt]">
        {projet.code} · {projet.nom}
        {page && page.statut !== "valide" ? ` · ${LIBELLE_STATUT_JOURNAL[page.statut]}` : ""}
      </p>
    </TitreDocument>
  );
}

function Signatures({ cases }: { cases: [string, string | null][] }) {
  return (
    <div className="mt-[5mm] grid gap-[3mm] text-[8pt] [break-inside:avoid]" style={{ gridTemplateColumns: `repeat(${cases.length}, 1fr)` }}>
      {cases.map(([qui, trace]) => (
        <div key={qui} className="flex h-[30mm] flex-col border border-black/50 px-[2mm] py-[1.5mm]">
          <p className="font-bold leading-tight">{qui}</p>
          {trace && <p className="mt-auto text-[6.5pt] text-black/70">{trace}</p>}
        </div>
      ))}
    </div>
  );
}

/**
 * « Fiche journalière de suivi des travaux », d'après le modèle papier du pôle
 * BTP, sur papier à en-tête : quatre rubriques en tableaux, trois signatures.
 */
export function DocumentSuiviChantier({ identite, projet, page, fiche }: PropsDocument) {
  const vierge = page === null;
  const effectif = effectifFiche(fiche.personnel);
  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <Titre identite={identite} projet={projet} page={page} sousTitre="Fiche journalière de suivi des travaux" />

      <table className="mt-[3mm] w-full table-fixed border-collapse text-[8.5pt]">
        <tbody>
          <tr>
            <td className={CELLULE}>
              <span className={LIBELLE}>Tronçon / site : </span>
              {fiche.site}
            </td>
            <td className={CELLULE}>
              <span className={LIBELLE}>Exécutant : </span>
              {fiche.executant}
            </td>
            <td className={CELLULE}>
              <span className={LIBELLE}>Bailleur de fonds : </span>
              {fiche.bailleur}
            </td>
          </tr>
          <tr>
            <td className={CELLULE}>
              <span className={LIBELLE}>Date : </span>
              {dateDe(page)}
            </td>
            <td className={CELLULE} colSpan={2}>
              <span className={LIBELLE}>Conditions climatiques : </span>
              {climatDe(page)}
            </td>
          </tr>
        </tbody>
      </table>

      <TableauFiche
        titre="1. Personnel"
        colonnes={[{ titre: "Fonction" }, { titre: "Homme", largeur: "18mm", droite: true }, { titre: "Femme", largeur: "18mm", droite: true }, { titre: "Total", largeur: "18mm", droite: true }, { titre: "Observation", largeur: "55mm" }]}
        lignes={fiche.personnel.map((l) => [l.fonction, String(l.hommes), String(l.femmes), String(l.hommes + l.femmes), l.observation ?? ""])}
        minimum={vierge ? 8 : 3}
        total={fiche.personnel.length ? ["Total", String(effectif.hommes), String(effectif.femmes), String(effectif.total), ""] : undefined}
      />
      <TableauFiche
        titre="2. Approvisionnement ou matériaux"
        colonnes={[{ titre: "Désignation" }, { titre: "État", largeur: "26mm" }, { titre: "Affectation", largeur: "34mm" }, { titre: "Observation", largeur: "44mm" }]}
        lignes={(page?.materiels ?? []).map((m) => [designationMateriau(m), m.etat ?? "", m.affectation ?? "", m.observation ?? ""])}
        minimum={vierge ? 7 : 3}
      />
      <TableauFiche
        titre="2.2 Matériels"
        colonnes={[{ titre: "Désignation" }, { titre: "Q. stock", largeur: "18mm", droite: true }, { titre: "Q. approv.", largeur: "24mm", droite: true }, { titre: "Affectation", largeur: "34mm" }, { titre: "Observation", largeur: "44mm" }]}
        lignes={fiche.equipements.map((l) => [l.designation, quantite(l.stock), quantite(l.approvisionnee), l.affectation ?? "", l.observation ?? ""])}
        minimum={vierge ? 7 : 3}
      />
      <TableauFiche
        titre="3. Travaux exécutés"
        colonnes={[
          { titre: "Désignation" },
          { titre: "Q. prévue", largeur: "25mm", droite: true },
          { titre: "Q. exécutée", largeur: "25mm", droite: true },
          { titre: "Cumul Q. ex.", largeur: "25mm", droite: true },
          { titre: "Avanc. (%)", largeur: "20mm", droite: true },
        ]}
        lignes={fiche.travaux.map((l) => {
          const avancement = avancementTravaux(l.cumul ?? 0, l.prevue);
          return [`${l.designation}${l.unite ? ` (${l.unite})` : ""}`, quantite(l.prevue), afficherQuantite(l.executee), afficherQuantite(l.cumul ?? 0), avancement === null ? "" : `${avancement} %`];
        })}
        minimum={vierge ? 8 : 3}
      />
      <Rubrique titre="4. Observations" texte={page?.observations} hauteur={vierge ? "50mm" : "30mm"} />
      <Signatures
        cases={[
          ["Signature du chef de chantier", redigeePar(page)],
          ["Signature du responsable du volet construction", valideePar(page)],
          ["Signature du bailleur", null],
        ]}
      />
    </FeuilleA4>
  );
}

const designationMateriau = (m: PageJournal["materiels"][number]) => `${m.designation} : ${afficherQuantite(m.quantite)} ${m.unite}, ${LIBELLE_SENS_MATERIEL[m.sens].toLowerCase()}${m.reference ? ` (${m.reference})` : ""}`;

/**
 * « Journal de chantier », d'après le second modèle papier du pôle BTP :
 * conditions, moyens, travaux, contrôles, incidents, observations et visas.
 * Les effectifs et les matériaux comptés dans l'application se rangent sous
 * les moyens ; sécurité et décisions ne s'impriment que si elles sont remplies.
 */
export function DocumentJournalChantier({ identite, projet, page, fiche }: PropsDocument) {
  const vierge = page === null;
  const effectifs = page
    ? (
        [
          ["Ouvriers", page.effectifOuvriers],
          ["Encadrement", page.effectifEncadrement],
          ["Sous-traitants", page.effectifSousTraitants],
        ] as const
      )
        .filter(([, n]) => n > 0)
        .map(([f, n]) => `${f} : ${n}`)
    : [];
  const humains = [fiche.moyensHumains, ...effectifs].filter(Boolean).join("\n");
  const materiels = [fiche.moyensMateriels, ...(page?.materiels ?? []).map(designationMateriau)].filter(Boolean).join("\n");
  const travaux = [page?.travauxRealises, page && page.avancement !== null ? `Avancement global : ${page.avancement} %` : null].filter(Boolean).join("\n");

  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <Titre identite={identite} projet={projet} page={page} />

      <table className="mt-[3mm] w-full table-fixed border-collapse text-[8.5pt]">
        <tbody>
          <tr>
            <td className={CELLULE} colSpan={2}>
              <span className={LIBELLE}>Site : </span>
              {fiche.site}
            </td>
            <td className={CELLULE} colSpan={2}>
              <span className={LIBELLE}>Centre d&apos;exploitation : </span>
              {fiche.centreExploitation}
            </td>
          </tr>
          <tr>
            <td className={CELLULE} colSpan={4}>
              <span className={LIBELLE}>Entreprise : </span>
              {fiche.executant}
            </td>
          </tr>
          <tr>
            <td className={CELLULE} colSpan={4}>
              <span className={LIBELLE}>Journal de chantier du : </span>
              {dateDe(page)}
            </td>
          </tr>
          <tr>
            {["Conditions atmosphériques", "Température", "Vent", "Pluie"].map((t) => (
              <th key={t} className={`${CELLULE} ${LIBELLE} text-center`}>
                {t}
              </th>
            ))}
          </tr>
          <tr>
            {[climatDe(page), fiche.temperature, fiche.vent, fiche.pluie].map((v, i) => (
              <td key={i} className={`${CELLULE} h-[7mm] text-center`}>
                {v}
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      <div className="grid grid-cols-2 gap-[3mm]">
        <Rubrique titre="Moyens matériels" texte={materiels} hauteur={vierge ? "34mm" : "22mm"} />
        <Rubrique titre="Moyens humains" texte={humains} hauteur={vierge ? "34mm" : "22mm"} />
      </div>
      <Rubrique titre="Travaux réalisés" texte={travaux} hauteur={vierge ? "40mm" : "26mm"} />
      <Rubrique titre="Contrôles effectués" texte={fiche.controles} hauteur="10mm" />
      <div className="grid grid-cols-2 gap-[3mm]">
        <Rubrique titre="Contrôle interne" texte={fiche.controleInterne} hauteur="20mm" />
        <Rubrique titre="Contrôle extérieur" texte={fiche.controleExterieur} hauteur="20mm" />
      </div>
      <Rubrique titre="Incidents, arrêt de chantier" texte={page?.incidents} hauteur={vierge ? "24mm" : "16mm"} />
      {page && (page.securite || page.epiConformes !== null) && (
        <Rubrique titre="Sécurité" texte={[page.epiConformes === null ? null : page.epiConformes ? "EPI portés par tous." : "Manquements au port des EPI.", page.securite].filter(Boolean).join("\n")} hauteur="8mm" />
      )}
      {page?.decisions && <Rubrique titre="Décisions" texte={page.decisions} hauteur="8mm" />}
      <Rubrique titre="Observations faites à l'entreprise" texte={fiche.observationsEntreprise} hauteur={vierge ? "40mm" : "20mm"} />
      <Rubrique titre="Observations diverses sur le déroulement des travaux" texte={page?.observations} hauteur={vierge ? "40mm" : "20mm"} />
      <Signatures
        cases={[
          ["Visa d'entreprise", redigeePar(page)],
          ["Visa du maître d'œuvre", valideePar(page)],
        ]}
      />
    </FeuilleA4>
  );
}

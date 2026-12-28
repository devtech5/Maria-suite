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

/**
 * Journal de chantier, « fiche journalière de suivi des travaux », sur papier
 * à en-tête : les deux modèles papier du pôle BTP et immobilier réunis en une
 * fiche. Remplie depuis la page du jour, ou vierge (`page` nulle) pour qui la
 * remplit à la main.
 */
export function DocumentJournalChantier({ identite, projet, page, fiche }: { identite: IdentiteEntreprise; projet: { code: string; nom: string }; page: PageJournal | null; fiche: FicheJournal }) {
  const vierge = page === null;
  const effectif = effectifFiche(fiche.personnel);
  // Sans tableau du personnel, les totaux de la page du journal en tiennent lieu.
  const personnel = fiche.personnel.length
    ? fiche.personnel.map((l) => [l.fonction, String(l.hommes), String(l.femmes), String(l.hommes + l.femmes), l.observation ?? ""])
    : page
      ? [
          ["Ouvriers", page.effectifOuvriers],
          ["Encadrement", page.effectifEncadrement],
          ["Sous-traitants", page.effectifSousTraitants],
        ]
          .filter(([, n]) => Number(n) > 0)
          .map(([f, n]) => [String(f), "", "", String(n), ""])
      : [];
  const climat = [page?.meteo && estMeteo(page.meteo) ? LIBELLE_METEO[page.meteo] : null, page?.arretIntemperies ? "chantier arrêté" : null].filter(Boolean).join(", ");
  const libelle = "font-bold uppercase text-[7.5pt]";

  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">Journal de chantier</p>
        <p className="text-[9pt] font-semibold uppercase">Fiche journalière de suivi des travaux</p>
        <p className="text-[9pt]">
          {projet.code} · {projet.nom}
        </p>
        {page && page.statut !== "valide" && <p className="text-[9pt] font-semibold">{LIBELLE_STATUT_JOURNAL[page.statut]}</p>}
      </TitreDocument>

      <table className="mt-[4mm] w-full table-fixed border-collapse text-[8.5pt]">
        <tbody>
          <tr>
            <td className={CELLULE} colSpan={2}>
              <span className={libelle}>Tronçon / site : </span>
              {fiche.site}
            </td>
            <td className={CELLULE} colSpan={2}>
              <span className={libelle}>Centre d&apos;exploitation : </span>
              {fiche.centreExploitation}
            </td>
          </tr>
          <tr>
            <td className={CELLULE} colSpan={2}>
              <span className={libelle}>Entreprise / exécutant : </span>
              {fiche.executant}
            </td>
            <td className={CELLULE} colSpan={2}>
              <span className={libelle}>Bailleur de fonds : </span>
              {fiche.bailleur}
            </td>
          </tr>
          <tr>
            <td className={CELLULE} colSpan={2}>
              <span className={libelle}>Date : </span>
              {page ? page.jour.split("-").reverse().join("/") : "......... / ......... / ................"}
            </td>
            <td className={CELLULE} colSpan={2}>
              <span className={libelle}>Avancement global : </span>
              {page && page.avancement !== null ? `${page.avancement} %` : ""}
            </td>
          </tr>
          <tr>
            {[
              ["Conditions climatiques", climat],
              ["Température", fiche.temperature],
              ["Vent", fiche.vent],
              ["Pluie", fiche.pluie],
            ].map(([titre, valeur]) => (
              <td key={titre} className={`${CELLULE} h-[11mm]`}>
                <span className={`${libelle} block`}>{titre}</span>
                {valeur}
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      <TableauFiche
        titre="1. Personnel"
        colonnes={[{ titre: "Fonction" }, { titre: "Homme", largeur: "18mm", droite: true }, { titre: "Femme", largeur: "18mm", droite: true }, { titre: "Total", largeur: "18mm", droite: true }, { titre: "Observation", largeur: "55mm" }]}
        lignes={personnel}
        minimum={vierge ? 7 : 3}
        total={fiche.personnel.length && !vierge ? ["Total", String(effectif.hommes), String(effectif.femmes), String(effectif.total), ""] : undefined}
      />
      <TableauFiche
        titre="2. Approvisionnement ou matériaux"
        colonnes={[{ titre: "Désignation" }, { titre: "État", largeur: "26mm" }, { titre: "Affectation", largeur: "34mm" }, { titre: "Observation", largeur: "44mm" }]}
        lignes={(page?.materiels ?? []).map((m) => [
          `${m.designation} : ${afficherQuantite(m.quantite)} ${m.unite}, ${LIBELLE_SENS_MATERIEL[m.sens].toLowerCase()}${m.reference ? ` (${m.reference})` : ""}`,
          m.etat ?? "",
          m.affectation ?? "",
          m.observation ?? "",
        ])}
        minimum={vierge ? 6 : 3}
      />
      <TableauFiche
        titre="2.2 Matériels"
        colonnes={[{ titre: "Désignation" }, { titre: "Q. stock", largeur: "18mm", droite: true }, { titre: "Q. approv.", largeur: "24mm", droite: true }, { titre: "Affectation", largeur: "34mm" }, { titre: "Observation", largeur: "44mm" }]}
        lignes={fiche.equipements.map((l) => [l.designation, quantite(l.stock), quantite(l.approvisionnee), l.affectation ?? "", l.observation ?? ""])}
        minimum={vierge ? 6 : 3}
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
        minimum={vierge ? 7 : 3}
      />
      {(vierge || page.travauxRealises) && <Rubrique titre="Travaux réalisés" texte={page?.travauxRealises} hauteur={vierge ? "14mm" : "10mm"} />}

      <div className="grid grid-cols-2 gap-[3mm]">
        <Rubrique titre="Contrôle interne" texte={fiche.controleInterne} hauteur="13mm" />
        <Rubrique titre="Contrôle extérieur" texte={fiche.controleExterieur} hauteur="13mm" />
      </div>
      {page && (page.securite || page.epiConformes !== null) && (
        <Rubrique titre="Sécurité" texte={[page.epiConformes === null ? null : page.epiConformes ? "EPI portés par tous." : "Manquements au port des EPI.", page.securite].filter(Boolean).join("\n")} hauteur="8mm" />
      )}
      <Rubrique titre="Incidents, arrêt de chantier" texte={page?.incidents} hauteur="11mm" />
      {page?.decisions && <Rubrique titre="Décisions" texte={page.decisions} hauteur="8mm" />}
      <Rubrique titre="4. Observations faites à l'entreprise" texte={fiche.observationsEntreprise} hauteur="13mm" />
      <Rubrique titre="Observations diverses sur le déroulement des travaux" texte={page?.observations} hauteur="13mm" />

      <div className="mt-[5mm] grid grid-cols-4 gap-[3mm] text-[8pt] [break-inside:avoid]">
        {[
          ["Le chef de chantier", "Visa de l'entreprise", page?.soumisLe && page.redacteur ? `${page.redacteur}, soumise le ${HORODATE.format(page.soumisLe)}` : null],
          ["Le responsable du volet construction", "Signature", page?.valideLe && page.valideur ? `${page.valideur}, validée le ${HORODATE.format(page.valideLe)}` : null],
          ["Le maître d'œuvre", "Visa", null],
          ["Le bailleur", "Signature", null],
        ].map(([qui, geste, trace]) => (
          <div key={qui} className="flex h-[26mm] flex-col border border-black/50 px-[2mm] py-[1.5mm]">
            <p className="font-bold leading-tight">{qui}</p>
            <p className="text-[7pt] text-black/60">{geste}</p>
            {trace && <p className="mt-auto text-[6.5pt] text-black/70">{trace}</p>}
          </div>
        ))}
      </div>
    </FeuilleA4>
  );
}

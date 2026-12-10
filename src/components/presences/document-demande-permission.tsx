import { PapierEnTete, TitreDocument, PiedDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import type { IdentiteEntreprise } from "@/lib/identite";
import { formatJours } from "@/modules/presences/calcul";
import { formatDuree, GENRES_PERMISSION, MOTIFS_PERMISSION, TRAITEMENTS_PERMISSION, type GenrePermission, type MotifPermission, type TraitementPermission } from "@/modules/presences/permissions";
import type { PermissionAImprimer } from "@/modules/presences/requetes";

const JOUR = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Abidjan" });
const date = (iso: string) => iso.split("-").reverse().join("/");

const DECISIONS: Record<PermissionAImprimer["statut"], string> = { demande: "En attente", approuve: "Accordée", refuse: "Refusée", annule: "Annulée" };

/** Une case à cocher, cochée quand `coche` est vrai. */
function Case({ coche = false, children }: { coche?: boolean; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-[1.5mm]">
      <span className="inline-flex size-[3.2mm] shrink-0 items-center justify-center border border-black/60 text-[7pt] font-bold leading-none">{coche ? "✕" : ""}</span>
      {children}
    </span>
  );
}

/**
 * La demande de permission sur papier à en-tête : remplie depuis une demande
 * saisie dans l'application (`permission`), ou vierge (`permission` nulle)
 * pour qui la remplit à la main. Même feuille dans les deux cas, sur le
 * modèle de la demande de congé : permission de quelques heures ou absence
 * d'une ou plusieurs journées, motif, durée, décision, traitement du temps
 * et visas.
 */
export function DocumentDemandePermission({ identite, permission }: { identite: IdentiteEntreprise; permission: PermissionAImprimer | null }) {
  const p = permission;
  const cellule = "border border-black/40 px-[2.5mm] py-[2mm] align-top";
  const libelle = "w-[48mm] bg-black/[0.04] font-semibold";
  const vide = <span className="inline-block min-h-[5mm]">&nbsp;</span>;
  const titre = "mb-[2mm] mt-[6mm] text-[9.5pt] font-bold uppercase tracking-wide";
  const heures = p?.genre === "heures";

  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">Demande de permission</p>
        <p className="text-[9pt]">
          N° {p ? <span className="font-semibold">{p.numero}</span> : <span className="inline-block min-w-[32mm] border-b border-dotted border-black/50">&nbsp;</span>}
        </p>
        {p && <p className="text-[9pt]">Demandée le {JOUR.format(p.creeLe)}</p>}
      </TitreDocument>

      <p className={titre} style={{ color: identite.couleur }}>
        Le demandeur
      </p>
      <table className="w-full table-fixed border-collapse text-[9pt]">
        <tbody>
          <tr>
            <td className={`${cellule} ${libelle}`}>Nom et prénoms</td>
            <td className={cellule} colSpan={3}>
              {p ? <span className="font-semibold">{p.nom}</span> : vide}
            </td>
          </tr>
          <tr>
            <td className={`${cellule} ${libelle}`}>Matricule</td>
            <td className={cellule}>{p?.matricule ?? vide}</td>
            <td className={`${cellule} ${libelle} w-[30mm]`}>Service</td>
            <td className={cellule}>{p ? (p.service ?? "—") : vide}</td>
          </tr>
          <tr>
            <td className={`${cellule} ${libelle}`}>Fonction</td>
            <td className={cellule} colSpan={3}>
              {p?.poste ?? vide}
            </td>
          </tr>
        </tbody>
      </table>

      <p className={titre} style={{ color: identite.couleur }}>
        La permission demandée
      </p>
      <table className="w-full table-fixed border-collapse text-[9pt]">
        <tbody>
          <tr>
            <td className={`${cellule} ${libelle}`}>Nature</td>
            <td className={cellule} colSpan={3}>
              <span className="flex flex-wrap gap-x-[8mm] gap-y-[1.5mm]">
                {(Object.keys(GENRES_PERMISSION) as GenrePermission[]).map((g) => (
                  <Case key={g} coche={p?.genre === g}>
                    {GENRES_PERMISSION[g]}
                  </Case>
                ))}
              </span>
            </td>
          </tr>
          <tr>
            <td className={`${cellule} ${libelle}`}>Motif</td>
            <td className={cellule} colSpan={3}>
              <span className="grid grid-cols-3 gap-x-[4mm] gap-y-[1.5mm]">
                {(Object.keys(MOTIFS_PERMISSION) as MotifPermission[]).map((m) => (
                  <Case key={m} coche={p?.motif === m}>
                    {MOTIFS_PERMISSION[m]}
                  </Case>
                ))}
              </span>
            </td>
          </tr>
          <tr>
            <td className={`${cellule} ${libelle}`}>Précision</td>
            <td className={`${cellule} h-[14mm]`} colSpan={3}>
              {p?.precision ?? (p ? "—" : vide)}
            </td>
          </tr>
          {p ? (
            heures ? (
              <tr>
                <td className={`${cellule} ${libelle}`}>Le</td>
                <td className={cellule}>{date(p.debut)}</td>
                <td className={`${cellule} ${libelle} w-[30mm]`}>Horaire</td>
                <td className={cellule}>
                  de {p.heureDebut} à {p.heureFin}
                </td>
              </tr>
            ) : (
              <tr>
                <td className={`${cellule} ${libelle}`}>Du</td>
                <td className={cellule}>{date(p.debut)}</td>
                <td className={`${cellule} ${libelle} w-[30mm]`}>Au</td>
                <td className={cellule}>{date(p.fin)}</td>
              </tr>
            )
          ) : (
            <>
              <tr>
                <td className={`${cellule} ${libelle}`}>Le / du</td>
                <td className={cellule}>{vide}</td>
                <td className={`${cellule} ${libelle} w-[30mm]`}>Au</td>
                <td className={cellule}>{vide}</td>
              </tr>
              <tr>
                <td className={`${cellule} ${libelle}`}>De (heure de sortie)</td>
                <td className={cellule}>{vide}</td>
                <td className={`${cellule} ${libelle} w-[30mm]`}>À (retour)</td>
                <td className={cellule}>{vide}</td>
              </tr>
            </>
          )}
          <tr>
            <td className={`${cellule} ${libelle}`}>Durée</td>
            <td className={cellule} colSpan={3}>
              {p ? <span className="font-semibold">{heures ? formatDuree(p.minutes) : `${formatJours(p.jours)} travaillé(s)`}</span> : vide}
            </td>
          </tr>
          <tr>
            <td className={`${cellule} ${libelle}`}>Justificatif</td>
            <td className={cellule} colSpan={3}>
              <span className="flex gap-[8mm]">
                <Case coche={p?.aJustificatif === true}>Joint</Case>
                <Case coche={p?.aJustificatif === false}>Aucun</Case>
                <Case>À fournir au retour</Case>
              </span>
            </td>
          </tr>
        </tbody>
      </table>

      <p className={titre} style={{ color: identite.couleur }}>
        Décision du responsable
      </p>
      <table className="w-full table-fixed border-collapse text-[9pt]">
        <tbody>
          <tr>
            <td className={`${cellule} ${libelle}`}>Décision</td>
            <td className={cellule} colSpan={3}>
              {p && p.statut !== "demande" ? (
                <>
                  <span className="font-semibold">{DECISIONS[p.statut]}</span>
                  {p.decideParNom && ` par ${p.decideParNom}`}
                  {p.decideLe && ` le ${JOUR.format(p.decideLe)}`}
                  {p.commentaire && <span className="block text-black/70">{p.commentaire}</span>}
                </>
              ) : (
                <span className="flex gap-[8mm]">
                  <Case>Accordée</Case>
                  <Case>Refusée</Case>
                </span>
              )}
            </td>
          </tr>
          <tr>
            <td className={`${cellule} ${libelle}`}>Traitement du temps</td>
            <td className={cellule} colSpan={3}>
              {p?.statut === "approuve" && p.traitement ? (
                <>
                  <span className="font-semibold">{TRAITEMENTS_PERMISSION[p.traitement]}</span>
                  {p.centiemesDeduits > 0 && ` : ${formatJours(p.centiemesDeduits)} retiré(s) du solde`}
                </>
              ) : (
                <span className="grid grid-cols-2 gap-x-[4mm] gap-y-[1.5mm]">
                  {(Object.keys(TRAITEMENTS_PERMISSION) as TraitementPermission[]).map((t) => (
                    <Case key={t}>{TRAITEMENTS_PERMISSION[t]}</Case>
                  ))}
                </span>
              )}
            </td>
          </tr>
        </tbody>
      </table>

      <div className="mt-[7mm] grid grid-cols-3 gap-[5mm] text-[8.5pt] [break-inside:avoid]">
        {["Le demandeur", "Le responsable hiérarchique", "La direction / RH"].map((qui) => (
          <div key={qui} className="flex h-[28mm] flex-col border border-black/40 px-[2mm] py-[1.5mm]">
            <p className="font-bold">{qui}</p>
            <p className="text-[7.5pt] text-black/60">Date et signature</p>
          </div>
        ))}
      </div>
    </FeuilleA4>
  );
}

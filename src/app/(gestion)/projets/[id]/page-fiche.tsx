import Link from "next/link";
import { notFound } from "next/navigation";

import { AjoutPhotosJournal, ChoixJour, DecisionJournal, FormulaireJournal, RetraitPhotoJournal, type ValeursJournal } from "@/components/projets/journal-chantier";
import { Visionneuse } from "@/components/ui/fichiers";
import { EnTetePage, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { identiteEntreprise } from "@/lib/identite";
import { dqeDe } from "@/modules/projets/dqe";
import { UNITES, estUnite } from "@/modules/projets/dqe-regles";
import { accesChantier } from "@/modules/projets/journal-acces";
import { signerPhotosJournal } from "@/modules/projets/journal-actions";
import { aujourdhuiLocal, chantierOuvert, effectifPointe, fichePreparee, journauxDuProjet, pageDuJour } from "@/modules/projets/journal";
import { avancementTravaux, effectifFiche, type FicheJournal } from "@/modules/projets/journal-fiche";
import { FICHES, LIBELLE_METEO, LIBELLE_SENS_MATERIEL, LIBELLE_STATUT_JOURNAL, afficherQuantite, estMeteo, journalModifiable, type ModeleFiche, type StatutJournal } from "@/modules/projets/journal-regles";
import { ajouterJours } from "@/modules/presences/calcul";

import { OngletsChantier } from "./onglets";

const DATE = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const COURT = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const HORODATE = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" });

const TON: Record<StatutJournal, "neutre" | "marque" | "valide" | "alerte"> = { brouillon: "neutre", soumis: "marque", valide: "valide", a_reprendre: "alerte" };

const VIDE: ValeursJournal = {
  meteo: null,
  arretIntemperies: false,
  effectifOuvriers: 0,
  effectifEncadrement: 0,
  effectifSousTraitants: 0,
  travauxRealises: null,
  avancement: null,
  epiConformes: null,
  securite: null,
  materiels: [],
  incidents: null,
  decisions: null,
  observations: null,
};

/** La fiche du jour en lecture : seulement ce qui a été rempli. */
function LectureFiche({ fiche }: { fiche: FicheJournal }) {
  const quantite = (v: number | null) => (v === null ? "—" : afficherQuantite(v));
  const entete = [
    ["Tronçon / site", fiche.site],
    ["Centre d'exploitation", fiche.centreExploitation],
    ["Entreprise / exécutant", fiche.executant],
    ["Bailleur de fonds", fiche.bailleur],
    ["Température", fiche.temperature],
    ["Vent", fiche.vent],
    ["Pluie", fiche.pluie],
  ].filter(([, v]) => v);
  const titre = "mb-1 text-xs font-semibold text-[var(--encre-faible)]";
  return (
    <>
      {entete.length > 0 && (
        <dl className="grid gap-3 text-sm sm:grid-cols-4">
          {entete.map(([l, v]) => (
            <div key={l}>
              <dt className="text-xs text-[var(--encre-faible)]">{l}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {fiche.personnel.length > 0 && (
        <div>
          <h3 className={titre}>Personnel</h3>
          <Tableau>
            <thead>
              <tr>
                <Th>Fonction</Th>
                <Th aligne="droite">Hommes</Th>
                <Th aligne="droite">Femmes</Th>
                <Th aligne="droite">Total</Th>
                <Th>Observation</Th>
              </tr>
            </thead>
            <tbody>
              {fiche.personnel.map((l, i) => (
                <tr key={i}>
                  <Td>{l.fonction}</Td>
                  <Td aligne="droite" chiffres>{l.hommes}</Td>
                  <Td aligne="droite" chiffres>{l.femmes}</Td>
                  <Td aligne="droite" chiffres>{l.hommes + l.femmes}</Td>
                  <Td>{l.observation ?? "—"}</Td>
                </tr>
              ))}
            </tbody>
          </Tableau>
        </div>
      )}
      {fiche.equipements.length > 0 && (
        <div>
          <h3 className={titre}>Matériels</h3>
          <Tableau>
            <thead>
              <tr>
                <Th>Désignation</Th>
                <Th aligne="droite">Q. stock</Th>
                <Th aligne="droite">Q. approvisionnée</Th>
                <Th>Affectation</Th>
                <Th>Observation</Th>
              </tr>
            </thead>
            <tbody>
              {fiche.equipements.map((l, i) => (
                <tr key={i}>
                  <Td>{l.designation}</Td>
                  <Td aligne="droite" chiffres>{quantite(l.stock)}</Td>
                  <Td aligne="droite" chiffres>{quantite(l.approvisionnee)}</Td>
                  <Td>{l.affectation ?? "—"}</Td>
                  <Td>{l.observation ?? "—"}</Td>
                </tr>
              ))}
            </tbody>
          </Tableau>
        </div>
      )}
      <Bloc titre="Moyens matériels" texte={fiche.moyensMateriels} />
      <Bloc titre="Moyens humains" texte={fiche.moyensHumains} />
      <Bloc titre="Contrôles effectués" texte={fiche.controles} />
      <Bloc titre="Contrôle interne" texte={fiche.controleInterne} />
      <Bloc titre="Contrôle extérieur" texte={fiche.controleExterieur} />
      <Bloc titre="Observations faites à l'entreprise" texte={fiche.observationsEntreprise} />
    </>
  );
}

/** Avancement de chaque ouvrage au soir : cumul des fiches sur la quantité prévue. */
function AvancementOuvrages({ travaux }: { travaux: FicheJournal["travaux"] }) {
  return (
    <div>
      <h3 className="mb-1 text-xs font-semibold text-[var(--encre-faible)]">Travaux exécutés</h3>
      <Tableau>
        <thead>
          <tr>
            <Th>Désignation</Th>
            <Th aligne="droite">Q. prévue</Th>
            <Th aligne="droite">Q. exécutée</Th>
            <Th aligne="droite">Cumul</Th>
            <Th aligne="droite">Avancement</Th>
          </tr>
        </thead>
        <tbody>
          {travaux.map((l, i) => {
            const avancement = avancementTravaux(l.cumul ?? 0, l.prevue);
            return (
              <tr key={i}>
                <Td>
                  {l.designation}
                  {l.unite ? ` (${l.unite})` : ""}
                </Td>
                <Td aligne="droite" chiffres>{l.prevue === null ? "—" : afficherQuantite(l.prevue)}</Td>
                <Td aligne="droite" chiffres>{afficherQuantite(l.executee)}</Td>
                <Td aligne="droite" chiffres>{afficherQuantite(l.cumul ?? 0)}</Td>
                <Td aligne="droite" chiffres>{avancement === null ? "—" : `${avancement} %`}</Td>
              </tr>
            );
          })}
        </tbody>
      </Tableau>
    </div>
  );
}

function Bloc({ titre, texte }: { titre: string; texte: string | null }) {
  if (!texte) return null;
  return (
    <div>
      <h3 className="text-xs font-semibold text-[var(--encre-faible)]">{titre}</h3>
      <p className="mt-1 whitespace-pre-line text-sm">{texte}</p>
    </div>
  );
}

export interface ParamsFiche {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ jour?: string }>;
}

/**
 * La fiche d'un chantier pour un jour, suivi des travaux ou journal selon
 * `modele` : rédigée par l'équipe, validée par le conducteur de travaux.
 * Validée, elle se lit seulement.
 */
export async function PageFiche({ modele, params, searchParams }: ParamsFiche & { modele: ModeleFiche }) {
  const { titre, segment } = FICHES[modele];
  const suivi = modele === "suivi";
  const { id } = await params;
  const acces = await accesChantier(id);
  if (!acces || !acces.voir) notFound();
  const { session, projet } = acces;
  const aujourdhui = aujourdhuiLocal();
  const demande = (await searchParams).jour;
  const jour = demande && /^\d{4}-\d{2}-\d{2}$/.test(demande) && demande <= aujourdhui ? demande : aujourdhui;

  const [page, pages, pointes] = await Promise.all([
    pageDuJour(session.organizationId, id, jour, modele),
    journauxDuProjet(session.organizationId, id, 60, modele),
    effectifPointe(session.organizationId, id, jour),
  ]);
  const ouvert = chantierOuvert(projet.statut);
  const statut: StatutJournal = page?.statut ?? "brouillon";
  const saisie = ouvert && acces.rediger && journalModifiable(statut);
  // La fiche déjà tenue, sinon une fiche reprise de la précédente ; et les postes du DQE à proposer.
  const [fiche, ouvrages] = saisie
    ? await Promise.all([
        page?.fiche ?? identiteEntreprise(session.organizationId).then((i) => fichePreparee(session.organizationId, id, jour, i.nom, modele)),
        !suivi ? [] : dqeDe(session.organizationId, id).then((d) => d.postes.map((p) => ({ designation: p.designation, unite: estUnite(p.unite) ? UNITES[p.unite] : p.unite, prevue: p.quantiteMilliemes }))),
      ])
    : [null, []];
  const chemin = `/projets/${id}/${segment}`;
  const impression = `/imprimer/${suivi ? "suivi-chantier" : "journal-chantier"}/${id}`;
  const suivant = ajouterJours(jour, 1);

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/projets" className="text-marque-600 hover:underline">
          ← Projets
        </Link>
      </p>
      <EnTetePage titre={projet.nom} sousTitre={`${projet.code} · ${titre}`} />
      <OngletsChantier projetId={id} actif={modele} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={`${chemin}?jour=${ajouterJours(jour, -1)}`} className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3 text-sm hover:bg-[var(--surface-creuse)]" aria-label="Jour précédent">
          ←
        </Link>
        <ChoixJour jour={jour} max={aujourdhui} chemin={chemin} />
        {suivant <= aujourdhui && (
          <Link href={`${chemin}?jour=${suivant}`} className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3 text-sm hover:bg-[var(--surface-creuse)]" aria-label="Jour suivant">
            →
          </Link>
        )}
        <span className="ml-1 text-sm font-semibold first-letter:uppercase">{DATE.format(new Date(`${jour}T00:00:00Z`))}</span>
        {page && <Pastille ton={TON[statut]}>{LIBELLE_STATUT_JOURNAL[statut]}</Pastille>}
        <span className="flex flex-wrap gap-2 sm:ml-auto">
          {page && (
            <Link href={`${impression}?jour=${jour}`} className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
              Imprimer la fiche
            </Link>
          )}
          <Link href={impression} className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3 text-sm hover:bg-[var(--surface-creuse)]">
            Fiche vierge
          </Link>
        </span>
      </div>

      {page?.statut === "a_reprendre" && page.commentaire && (
        <p className="mb-4 rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-4 py-3 text-sm">
          <span className="font-semibold text-alerte-600">À reprendre : </span>
          {page.commentaire}
        </p>
      )}

      {page?.statut === "soumis" && acces.valider && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-4 py-3">
          <p className="text-sm">
            Soumise {page.soumisLe ? `le ${HORODATE.format(page.soumisLe)}` : ""} {page.redacteur ? `par ${page.redacteur}` : ""} : à valider.
          </p>
          <DecisionJournal projetId={id} journalId={page.id} />
        </div>
      )}

      {saisie && fiche ? (
        <FormulaireJournal modele={modele} key={`${modele}-${jour}-${page?.id ?? "neuf"}-${statut}`} projetId={id} jour={jour} valeurs={page ?? VIDE} fiche={fiche} ouvrages={ouvrages} effectifPointe={pointes} />
      ) : page ? (
        <section className="space-y-4 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4">
          <dl className="grid gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-[var(--encre-faible)]">Météo</dt>
              <dd>
                {page.meteo && estMeteo(page.meteo) ? LIBELLE_METEO[page.meteo] : "—"}
                {page.arretIntemperies && <span className="block text-xs font-semibold text-alerte-600">Arrêt pour intempéries</span>}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--encre-faible)]">Effectifs</dt>
              <dd className="chiffres">
                {suivi
                  ? `${effectifFiche(page.fiche?.personnel ?? []).total} présents`
                  : `${page.effectifOuvriers} ouvriers · ${page.effectifEncadrement} encadrement · ${page.effectifSousTraitants} sous-traitants`}
              </dd>
            </div>
            {!suivi && (
              <>
                <div>
                  <dt className="text-xs text-[var(--encre-faible)]">Avancement</dt>
                  <dd className="chiffres">{page.avancement === null ? "—" : `${page.avancement} %`}</dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--encre-faible)]">EPI</dt>
                  <dd>{page.epiConformes === null ? "Non contrôlé" : page.epiConformes ? "Portés par tous" : "Manquements"}</dd>
                </div>
              </>
            )}
          </dl>
          {page.fiche && <LectureFiche fiche={page.fiche} />}
          {page.fiche && page.fiche.travaux.length > 0 && <AvancementOuvrages travaux={page.fiche.travaux} />}
          <Bloc titre="Travaux réalisés" texte={page.travauxRealises} />
          <Bloc titre="Sécurité" texte={page.securite} />
          {page.materiels.length > 0 && (
            <div>
              <h3 className="mb-1 text-xs font-semibold text-[var(--encre-faible)]">Matériel et matériaux</h3>
              <Tableau>
                <thead>
                  <tr>
                    <Th>Mouvement</Th>
                    <Th>Désignation</Th>
                    <Th aligne="droite">Quantité</Th>
                    <Th>Référence</Th>
                  </tr>
                </thead>
                <tbody>
                  {page.materiels.map((m, i) => (
                    <tr key={i}>
                      <Td>{LIBELLE_SENS_MATERIEL[m.sens]}</Td>
                      <Td>
                        {m.designation}
                        {[m.etat, m.affectation, m.observation].some(Boolean) && <span className="block text-xs text-[var(--encre-faible)]">{[m.etat, m.affectation, m.observation].filter(Boolean).join(" · ")}</span>}
                      </Td>
                      <Td aligne="droite" chiffres>
                        {afficherQuantite(m.quantite)} {m.unite}
                      </Td>
                      <Td>{m.reference ?? "—"}</Td>
                    </tr>
                  ))}
                </tbody>
              </Tableau>
            </div>
          )}
          <Bloc titre="Incidents" texte={page.incidents} />
          <Bloc titre="Décisions" texte={page.decisions} />
          <Bloc titre="Observations" texte={page.observations} />
          <p className="text-xs text-[var(--encre-faible)]">
            {page.redacteur ? `Rédigée par ${page.redacteur}` : "Rédacteur inconnu"}
            {page.valideLe ? ` · validée le ${HORODATE.format(page.valideLe)}${page.valideur ? ` par ${page.valideur}` : ""}` : ""}
            {page.statut === "valide" && page.commentaire ? ` · « ${page.commentaire} »` : ""}
          </p>
        </section>
      ) : (
        <p className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] px-4 py-6 text-sm text-[var(--encre-faible)]">
          Aucune fiche pour ce jour.{!ouvert ? " Le chantier est clos." : !acces.rediger ? " Seule l'équipe du chantier tient cette fiche." : ""}
        </p>
      )}

      {saisie && page?.fiche && page.fiche.travaux.length > 0 && (
        <section className="mt-6">
          <AvancementOuvrages travaux={page.fiche.travaux} />
        </section>
      )}

      {!suivi && (
      <section className="mt-6">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">Photos du jour ({page?.photos.length ?? 0})</h2>
          {saisie && <AjoutPhotosJournal projetId={id} jour={jour} />}
        </div>
        {page && page.photos.length > 0 ? (
          <Visionneuse
            taille="grande"
            signer={signerPhotosJournal.bind(null, id)}
            elements={page.photos.map((p) => ({ id: p.id, typeMime: p.typeMime, nomFichier: p.nomFichier, titre: p.legende ?? p.nomFichier, sousTitre: HORODATE.format(p.depose) }))}
            pieds={saisie ? Object.fromEntries(page.photos.map((p) => [p.id, <RetraitPhotoJournal key={p.id} projetId={id} photoId={p.id} />])) : undefined}
          />
        ) : (
          <p className="text-sm text-[var(--encre-faible)]">Aucune photo : la photo datée est la meilleure preuve de l&apos;avancement.</p>
        )}
      </section>
      )}

      <section className="mt-8">
        <h2 className="mb-2 text-sm font-semibold">Fiches tenues ({pages.length})</h2>
        {pages.length === 0 ? (
          <p className="text-sm text-[var(--encre-faible)]">Ce chantier n&apos;a pas encore de fiche.</p>
        ) : (
          <Tableau>
            <thead>
              <tr>
                <Th>Jour</Th>
                <Th>Météo</Th>
                <Th aligne="droite">Effectif</Th>
                {!suivi && <Th aligne="droite">Avancement</Th>}
                <Th>Rédacteur</Th>
                <Th>Statut</Th>
              </tr>
            </thead>
            <tbody>
              {pages.map((p) => (
                <tr key={p.id} className={p.jour === jour ? "bg-[var(--surface-creuse)]" : undefined}>
                  <Td fort>
                    <Link href={`${chemin}?jour=${p.jour}`} className="text-marque-600 hover:underline">
                      {COURT.format(new Date(`${p.jour}T00:00:00Z`))}
                    </Link>
                    {p.incidents && <span className="ml-2 text-xs font-normal text-alerte-600">incident</span>}
                  </Td>
                  <Td>
                    {p.meteo && estMeteo(p.meteo) ? LIBELLE_METEO[p.meteo] : "—"}
                    {p.arretIntemperies ? " · arrêt" : ""}
                  </Td>
                  <Td aligne="droite" chiffres>
                    {p.effectif}
                  </Td>
                  {!suivi && (
                    <Td aligne="droite" chiffres>
                      {p.avancement === null ? "—" : `${p.avancement} %`}
                    </Td>
                  )}
                  <Td>{p.redacteur ?? "—"}</Td>
                  <Td>
                    <Pastille ton={TON[p.statut]}>{LIBELLE_STATUT_JOURNAL[p.statut]}</Pastille>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Tableau>
        )}
      </section>
    </>
  );
}

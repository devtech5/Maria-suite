import type { Metadata } from "next";
import Link from "next/link";

import { EnTeteImpression, PiedImpression } from "@/components/impression/impression-ecran";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { Avatar } from "@/components/ui/courrier";
import { CarteIndicateur, CLASSE_CHAMP_COMPACT, EnTetePage, EtatVide, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmtEntier } from "@/lib/format";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesPlanning } from "@/modules/planning/acces";
import { bornesMois, bornesSemaine, formaterEcheance, moisAffiche, moisDe, moisVoisin, titreJour, titreMois } from "@/modules/planning/affichage";
import { blocsDuJour, etatActuel, lundiDe, STATUTS, type Bloc } from "@/modules/planning/calcul";
import { disponibilite, disponibiliteDuJour, echelle, GROUPES, groupeConnu, heuresDuBloc, plagesParDefaut, titreDuBloc, type GroupeDisponibilite } from "@/modules/planning/commun-regles";
import { jourReel } from "@/modules/planning/departement-regles";
import { equipePlanning, feriesSur, horairesDe, planningSur, type CollaborateurPlanning } from "@/modules/planning/requetes";
import { ajouterJours, heureLocale, instantLocal, jourLocal, jourSemaine, minutesDe } from "@/modules/presences/calcul";
import { reglagesDe } from "@/modules/presences/creation";
import { presencesDuJour } from "@/modules/presences/requetes";

import { Affecter } from "./affecter";
import { CarteBloc, EchelleHeures, FriseJour, precisionDuBloc } from "./commun";
import { PastilleStatut } from "./composants";

export const metadata: Metadata = { title: "Planning commun" };

const VUES = { jour: "Jour", semaine: "Semaine", mois: "Mois" } as const;
type Vue = keyof typeof VUES;
const sansAccent = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const TON_GROUPE: Partial<Record<GroupeDisponibilite, "valide" | "alerte" | "marque">> = { disponible: "valide", occupe: "alerte", dehors: "marque" };
const COULEUR_GROUPE: Record<GroupeDisponibilite, string> = { disponible: "#1f8a5c", occupe: "#c0392b", dehors: "#0f766e", absent: "#6b7f87", hors: "#94a5ab" };

/**
 * Le planning commun, ouvert à tous les comptes : qui fait quoi, qui est
 * sorti, qui est disponible et peut être envoyé ailleurs. Il ne se saisit
 * pas : tâches, missions, congés, permissions, perdiem, réunions, rendez-vous
 * et plannings de département s'y inscrivent dès qu'ils sont validés.
 */
export default async function PagePlanningCommun({ searchParams }: PageProps<"/planning">) {
  const { session, droits, titulaire } = await accesPlanning();
  const { vue: vueDemandee, jour: jourDemande, service: serviceDemande, q: recherche, filtre: filtreDemande } = await searchParams;
  const org = session.organizationId;
  const [reglages, equipe, identite] = await Promise.all([reglagesDe(org), equipePlanning(org), identiteEntreprise(org)]);
  const { fuseau } = reglages;
  const maintenant = new Date();
  const aujourdhui = jourLocal(maintenant, fuseau);
  const vue: Vue = typeof vueDemandee === "string" && Object.hasOwn(VUES, vueDemandee) ? (vueDemandee as Vue) : "jour";
  const jour = typeof jourDemande === "string" && jourReel(jourDemande) ? jourDemande : aujourdhui;
  const q = typeof recherche === "string" ? recherche.trim().slice(0, 80) : "";
  const services = [...new Set(equipe.flatMap((m) => (m.service ? [m.service] : [])))].sort((a, b) => a.localeCompare(b, "fr"));
  const service = typeof serviceDemande === "string" && services.includes(serviceDemande) ? serviceDemande : "";
  const filtre = vue === "jour" && groupeConnu(filtreDemande) ? filtreDemande : null;

  const mot = sansAccent(q);
  const personnes = equipe.filter((m) => (!service || m.service === service) && (!mot || sansAccent(`${m.nom} ${m.poste ?? ""} ${m.service ?? ""}`).includes(mot)));
  const ids = personnes.map((m) => m.userId);

  const lundi = lundiDe(jour);
  const mois = moisDe(jour);
  const { du, au } = vue === "jour" ? { du: instantLocal(jour, "00:00", fuseau), au: instantLocal(ajouterJours(jour, 1), "00:00", fuseau) } : vue === "semaine" ? bornesSemaine(lundi, fuseau) : bornesMois(mois, fuseau);
  const suiviPresence = moduleOuvert("presences") && reglages.pointageAuto;
  const [creneaux, horaires, feries, pointages] = await Promise.all([
    planningSur(org, du, au, ids, { userId: session.userId, droits }, fuseau, maintenant),
    horairesDe(org, ids),
    feriesSur(org, jourLocal(du, fuseau), jourLocal(au, fuseau)),
    vue === "jour" && jour === aujourdhui && suiviPresence ? presencesDuJour(org, aujourdhui, fuseau) : Promise.resolve([]),
  ]);
  const parDefaut = plagesParDefaut(reglages);
  const creneauxPar = Map.groupBy(creneaux, (c) => c.userId);
  const plagesDe = (userId: string) => horaires.get(userId) ?? parDefaut;
  const blocsDe = (userId: string, j: string) => blocsDuJour(j, creneauxPar.get(userId) ?? [], fuseau);

  const lien = (p: { vue?: Vue; jour?: string; filtre?: GroupeDisponibilite | null }) => {
    const parametres = new URLSearchParams();
    const v = p.vue ?? vue;
    const j = p.jour ?? jour;
    const f = p.filtre === undefined ? filtre : p.filtre;
    if (v !== "jour") parametres.set("vue", v);
    if (j !== aujourdhui) parametres.set("jour", j);
    if (service) parametres.set("service", service);
    if (q) parametres.set("q", q);
    if (f && v === "jour") parametres.set("filtre", f);
    const texte = parametres.toString();
    return texte ? `/planning?${texte}` : "/planning";
  };

  const [precedent, suivant] =
    vue === "jour" ? [ajouterJours(jour, -1), ajouterJours(jour, 1)] : vue === "semaine" ? [ajouterJours(lundi, -7), ajouterJours(lundi, 7)] : [`${moisVoisin(mois, -1)}-01`, `${moisVoisin(mois, 1)}-01`];
  const periode = vue === "jour" ? titreLong(jour) : vue === "semaine" ? `Du ${titreJour(lundi)} au ${titreJour(ajouterJours(lundi, 6))}` : titreMois(mois);
  const bouton = "flex h-10 items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 text-sm hover:bg-[var(--surface-creuse)]";

  const urgents = vue === "jour" ? creneaux.filter((c) => c.urgent && c.userId === titulaire?.userId && (jour !== aujourdhui || c.fin > maintenant)) : [];

  return (
    <>
      <EnTeteImpression identite={identite} />
      <EnTetePage
        titre="Planning commun"
        sousTitre={vue === "jour" && jour === aujourdhui ? `Il est ${heureLocale(maintenant, fuseau)} : qui fait quoi, qui est sorti, qui est disponible.` : "Qui fait quoi, qui est sorti, qui est disponible."}
        actions={
          <span className="flex items-center gap-2 print:hidden">
            <span role="group" aria-label="Affichage" className="flex rounded-lg border border-[var(--filet)] bg-[var(--surface)] p-0.5 text-sm">
              {(Object.keys(VUES) as Vue[]).map((v) => (
                <Link key={v} href={lien({ vue: v })} aria-current={vue === v ? "page" : undefined} className={`rounded-md px-3 py-1.5 ${vue === v ? "bg-marque-600 font-semibold text-white" : "hover:bg-[var(--surface-creuse)]"}`}>
                  {VUES[v]}
                </Link>
              ))}
            </span>
            <BoutonImprimer />
          </span>
        }
      />

      {urgents.map((u) => (
        <Link key={u.id} href={u.origine?.lien ?? "/planning/agenda"} className="mb-4 block rounded-xl border border-l-[6px] border-danger-500 bg-danger-50 px-4 py-3 text-danger-600">
          <span className="block text-sm font-bold">
            URGENT · {heureLocale(u.debut, fuseau)} à {heureLocale(u.fin, fuseau)} · {titulaire?.nom}
          </span>
          <span className="text-sm">{[u.origine?.titre ?? "Occupée", u.lieu].filter(Boolean).join(", ")}</span>
        </Link>
      ))}

      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Link href={lien({ jour: precedent })} className={bouton} aria-label="Période précédente">
          ‹
        </Link>
        <Link href={lien({ jour: aujourdhui })} className={bouton}>
          Aujourd&apos;hui
        </Link>
        <Link href={lien({ jour: suivant })} className={bouton} aria-label="Période suivante">
          ›
        </Link>
        <span className="px-1 text-sm font-semibold first-letter:uppercase">{periode}</span>
        <form action="/planning" className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
          {vue !== "jour" && <input type="hidden" name="vue" value={vue} />}
          {jour !== aujourdhui && <input type="hidden" name="jour" value={jour} />}
          {filtre && <input type="hidden" name="filtre" value={filtre} />}
          <select name="service" defaultValue={service} aria-label="Service" className={`${CLASSE_CHAMP_COMPACT} min-w-0 flex-1 sm:flex-none`}>
            <option value="">Tous les services</option>
            {services.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <input name="q" defaultValue={q} placeholder="Nom ou poste" aria-label="Rechercher une personne" className={`${CLASSE_CHAMP_COMPACT} min-w-0 flex-1 sm:w-40 sm:flex-none`} />
          <button type="submit" className={bouton}>
            Filtrer
          </button>
        </form>
      </div>
      <p className="mb-3 hidden text-sm font-semibold print:block">{periode}</p>

      {personnes.length === 0 ? <EtatVide titre="Personne ne correspond" message="Changez de service ou de recherche." /> : vue === "jour" ? <VueJour /> : vue === "semaine" ? <VueSemaine /> : <VueMois />}
      <PiedImpression identite={identite} />
    </>
  );

  function VueJour() {
    const cEstAujourdhui = jour === aujourdhui;
    const lignes = personnes.map((m) => {
      const plages = plagesDe(m.userId);
      const blocs = blocsDe(m.userId, jour);
      if (!cEstAujourdhui) {
        const groupe = disponibiliteDuJour(blocs, !feries.has(jour) && plages.some((p) => p.jour === jourSemaine(jour)));
        return { ...m, blocs, groupe, libelle: LIBELLE_JOUR[groupe], couleur: COULEUR_GROUPE[groupe], precision: null };
      }
      const etat = etatActuel(maintenant, creneauxPar.get(m.userId) ?? [], feries.has(jour) ? [] : plages, fuseau);
      const pointage = pointages.find((p) => p.userId === m.userId || (m.employeeId !== null && p.employeeId === m.employeeId)) ?? null;
      const d = disponibilite(etat, pointage, suiviPresence);
      const jusqua = etat.creneau || d.groupe === "disponible" ? formaterEcheance(etat.jusqua, maintenant, fuseau) : null;
      return { ...m, blocs, groupe: d.groupe, libelle: feries.has(jour) && !etat.creneau ? "Jour férié" : d.libelle, couleur: d.couleur, precision: jusqua && `Jusqu'à ${jusqua}` };
    });
    const visibles = filtre ? lignes.filter((l) => l.groupe === filtre) : lignes;
    const { debut, fin } = echelle(visibles.flatMap((l) => l.blocs));
    const minute = cEstAujourdhui ? minutesDe(heureLocale(maintenant, fuseau)) : null;
    // La titulaire de l'agenda en tête ; ensuite les services, puis les comptes sans service.
    const tete = visibles.filter((l) => l.userId === titulaire?.userId);
    const sections = [
      { nom: null, lignes: tete },
      ...[...services, null].map((s) => ({ nom: s ?? "Sans service", lignes: visibles.filter((l) => l.service === s && l.userId !== titulaire?.userId) })),
    ].filter((s) => s.lignes.length > 0);
    const peutAffecter = droits.has("planning.gerer") && jour >= aujourdhui;
    const heureProposee = cEstAujourdhui ? `${String(Math.min(16, Math.max(8, Number(heureLocale(maintenant, fuseau).slice(0, 2)) + 1))).padStart(2, "0")}:00` : "08:00";
    const action = (l: (typeof lignes)[number]) => peutAffecter && l.groupe === "disponible" && l.userId !== titulaire?.userId && <Affecter userId={l.userId} nom={l.nom} jour={jour} debut={heureProposee} services={services} />;

    return (
      <>
        <section className="mb-5 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
          {(["disponible", "occupe", "dehors", "absent"] as const).map((g) => (
            <CarteIndicateur
              key={g}
              libelle={GROUPES[g]}
              valeur={fmtEntier(lignes.filter((l) => l.groupe === g).length)}
              ton={TON_GROUPE[g]}
              precision={filtre === g ? "Afficher tout le monde" : cEstAujourdhui ? "En ce moment" : "Ce jour-là"}
              href={lien({ filtre: filtre === g ? null : g })}
            />
          ))}
        </section>

        {visibles.length === 0 && <EtatVide titre={`${GROUPES[filtre!]} : personne`} message="Touchez à nouveau l'indicateur pour revoir toute l'équipe." />}

        {visibles.length > 0 && (
          <>
            <div className="hidden overflow-x-auto rounded-xl border border-[var(--filet)] bg-[var(--surface)] md:block print:block">
              <div className="min-w-[58rem]">
                <div className="grid grid-cols-[13rem_1fr_10rem] border-b border-[var(--filet)] py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--encre-faible)]">
                  <span className="px-3">Collaborateur</span>
                  <EchelleHeures debut={debut} fin={fin} />
                  <span className="px-3">{cEstAujourdhui ? "Maintenant" : "Ce jour"}</span>
                </div>
                {sections.map((s) => (
                  <section key={s.nom ?? "titulaire"}>
                    {s.nom && <h2 className="border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-or-700">{s.nom}</h2>}
                    {s.lignes.map((l) => (
                      <div key={l.userId} className="grid grid-cols-[13rem_1fr_10rem] border-b border-[var(--filet)] last:border-b-0 print:break-inside-avoid">
                        <div className="min-w-0 self-center px-3 py-2">
                          <Nom personne={l} />
                        </div>
                        <FriseJour blocs={l.blocs} debut={debut} fin={fin} maintenant={minute} />
                        <div className="self-center border-l border-[var(--filet)] px-3 py-2">
                          <PastilleStatut libelle={l.libelle} couleur={l.couleur} petite />
                          {l.precision && <span className="mt-0.5 block text-[11px] text-[var(--encre-faible)]">{l.precision}</span>}
                          <div className="mt-1 flex print:hidden">{action(l)}</div>
                        </div>
                      </div>
                    ))}
                  </section>
                ))}
              </div>
            </div>

            <div className="space-y-4 md:hidden print:hidden">
              {sections.map((s) => (
                <section key={s.nom ?? "titulaire"}>
                  {s.nom && <h2 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-or-700">{s.nom}</h2>}
                  <ul className="space-y-2">
                    {s.lignes.map((l) => (
                      <li key={l.userId} className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <Nom personne={l} />
                          </div>
                          <PastilleStatut libelle={l.libelle} couleur={l.couleur} petite />
                        </div>
                        {l.blocs.length > 0 && (
                          <ul className="mt-2 space-y-1">
                            {l.blocs.map((b) => (
                              <li key={b.id}>
                                <CarteBloc bloc={b} />
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className="mt-2 flex justify-end empty:hidden">{action(l)}</div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </>
    );
  }

  function VueSemaine() {
    const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i));
    return (
      <Tableau>
        <thead>
          <tr>
            <Th>Collaborateur</Th>
            {jours.map((j) => (
              <Th key={j}>
                <Link href={lien({ vue: "jour", jour: j })} className={`hover:underline ${j === aujourdhui ? "text-marque-600" : ""}`}>
                  {titreJour(j)}
                </Link>
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {personnes.map((m) => (
            <tr key={m.userId} className="align-top">
              <Td>
                <Nom personne={m} />
              </Td>
              {jours.map((j) => {
                const blocs = blocsDe(m.userId, j);
                return (
                  <td key={j} className={`min-w-36 max-w-48 border-b border-[var(--filet)] px-1.5 py-2 ${j === aujourdhui ? "bg-[var(--surface-creuse)]" : ""}`}>
                    <ul className="space-y-1">
                      {blocs.slice(0, 5).map((b) => (
                        <li key={b.id}>
                          <CarteBloc bloc={b} />
                        </li>
                      ))}
                    </ul>
                    {blocs.length > 5 && (
                      <Link href={lien({ vue: "jour", jour: j })} className="mt-1 block text-[11px] font-medium text-marque-600 hover:underline">
                        + {blocs.length - 5} autre{blocs.length > 6 ? "s" : ""}
                      </Link>
                    )}
                    {feries.has(j) && blocs.length === 0 && <span className="text-[11px] text-[var(--encre-faible)]">Férié</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </Tableau>
    );
  }

  function VueMois() {
    const semaines = moisAffiche(mois, aujourdhui, [], [], fuseau);
    return (
      <div className="overflow-x-auto rounded-xl border border-[var(--filet)] bg-[var(--surface)]">
        <div className="grid min-w-[56rem] grid-cols-7">
          {["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."].map((e) => (
            <div key={e} className="border-b border-[var(--filet)] px-2 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--encre-douce)]">
              {e}
            </div>
          ))}
          {semaines.flat().map((c, i) => {
            const bordure = `border-b border-[var(--filet)] ${i % 7 !== 6 ? "border-r" : ""}`;
            if (!c) return <div key={`vide-${i}`} aria-hidden className={`${bordure} min-h-28 bg-[var(--surface-creuse)]/40`} />;
            // Une ligne par personne : ce qui la sort de l'ordinaire. La semaine type, elle, se répète chaque semaine.
            const faits = personnes
              .flatMap((m): { nom: string; bloc: Bloc }[] => {
                const blocs = blocsDe(m.userId, c.jour).filter((b) => b.origine?.source !== "semaine");
                return blocs.length ? [{ nom: m.nom, bloc: blocs.find((b) => b.urgent) ?? blocs.find((b) => !b.sansHeure) ?? blocs[0] }] : [];
              })
              .sort((a, b) => Number(b.bloc.urgent) - Number(a.bloc.urgent) || Number(a.bloc.sansHeure) - Number(b.bloc.sansHeure) || a.bloc.debutMinutes - b.bloc.debutMinutes);
            return (
              <div key={c.jour} className={`${bordure} flex min-h-28 min-w-0 flex-col p-1.5 ${c.finDeSemaine ? "bg-[var(--surface-creuse)]/40" : ""}`}>
                <Link href={lien({ vue: "jour", jour: c.jour })} aria-label={`Voir le ${titreLong(c.jour)}`} className={`chiffres mb-1 flex size-7 items-center justify-center rounded-full text-sm ${c.aujourdhui ? "bg-marque-600 font-semibold text-white" : "font-medium hover:bg-[var(--surface-creuse)]"}`}>
                  {c.numero}
                </Link>
                {feries.has(c.jour) && <p className="text-[11px] text-[var(--encre-faible)]">Férié</p>}
                <ul className="space-y-0.5">
                  {faits.slice(0, 4).map((f) => (
                    <li
                      key={f.nom}
                      className="flex items-center gap-1 text-[11px]"
                      title={[f.nom, titreDuBloc(f.bloc, STATUTS[f.bloc.statut].libelle), heuresDuBloc(f.bloc), precisionDuBloc(f.bloc)].filter(Boolean).join(" · ")}
                    >
                      <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: f.bloc.urgent ? "#c0392b" : STATUTS[f.bloc.statut].couleur }} />
                      <span className="truncate">
                        <strong className="font-semibold">{f.nom.split(" ")[0]}</strong> {titreDuBloc(f.bloc, STATUTS[f.bloc.statut].libelle)}
                      </span>
                    </li>
                  ))}
                </ul>
                {faits.length > 4 && (
                  <Link href={lien({ vue: "jour", jour: c.jour })} className="mt-auto pt-0.5 text-[11px] font-medium text-marque-600 hover:underline">
                    + {faits.length - 4} personne{faits.length > 5 ? "s" : ""}
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  function Nom({ personne }: { personne: CollaborateurPlanning }) {
    const contenu = (
      <span className="flex items-center gap-2">
        <Avatar nom={personne.nom} className="size-8 shrink-0 text-[11px]" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{personne.nom}</span>
          {personne.poste && <span className="block truncate text-[11px] text-[var(--encre-faible)]">{personne.poste}</span>}
        </span>
      </span>
    );
    return droits.has("planning.gerer") ? (
      <Link href={`/planning/moi?pour=${personne.userId}`} className="block hover:underline" title={`Ouvrir le planning de ${personne.nom}`}>
        {contenu}
      </Link>
    ) : (
      contenu
    );
  }
}

const LIBELLE_JOUR: Record<GroupeDisponibilite, string> = { disponible: "Disponible", occupe: "Occupé une partie", dehors: "Sorti ou en mission", absent: "Absent", hors: "Ne travaille pas" };

const LONG = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
function titreLong(jour: string): string {
  return LONG.format(new Date(`${jour}T00:00:00Z`));
}

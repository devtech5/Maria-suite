import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EnTeteImpression, PiedImpression } from "@/components/impression/impression-ecran";
import { CourbeAvancement } from "@/components/projets/planificateur/courbe";
import { GanttImprime } from "@/components/projets/planificateur/dessin";
import { AjouterLigne, FigerReference, GenererPlanning, ImporterProject, ReglerCalendrier } from "@/components/projets/planificateur/formulaires";
import { Gantt } from "@/components/projets/planificateur/gantt";
import { versAffichage } from "@/components/projets/planificateur/modele";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { CarteIndicateur, EnTetePage, EtatVide, Tableau, Td, Th } from "@/components/ui/primitives";
import { db } from "@/db";
import { fmtDateIso } from "@/lib/format";
import { identiteEntreprise } from "@/lib/identite";
import { dqeDe } from "@/modules/projets/dqe";
import { aujourdhuiDe, planningDe, type PlanningProjet } from "@/modules/projets/planificateur";
import { accesPlanificateur } from "@/modules/projets/planificateur-acces";
import { JOURS_OUVRES_DEFAUT, chargeParRessource, courbeAvancement, ponderation, prevuAu } from "@/modules/projets/planificateur-regles";
import { projets } from "@/modules/projets/schema";
import { ajouterJours, ecartJours, lundiDe } from "@/modules/taches/vues";

import { OngletsChantier } from "../onglets";

export const metadata: Metadata = { title: "Planning du projet" };

const VUES = [
  { cle: "gantt", libelle: "Gantt" },
  { cle: "courbe", libelle: "Courbe d'avancement" },
  { cle: "charge", libelle: "Charge des équipes" },
] as const;
type Vue = (typeof VUES)[number]["cle"];

/**
 * Le planificateur d'un projet, façon MS Project : phases, tâches et jalons
 * reliés, dates calculées, chemin critique, référence, avancement et charge.
 * Le chef de projet et l'encadrement le bâtissent ; l'équipe relève.
 */
export default async function PagePlanning({ params, searchParams }: PageProps<"/projets/[id]/planning">) {
  const { id } = await params;
  const acces = await accesPlanificateur(id);
  if (!acces || !acces.voir) notFound();
  const { session, projet, planifier, avancer } = acces;
  const org = session.organizationId;
  const aujourdhui = await aujourdhuiDe(org);
  const [planning, identite, dqe, [dates]] = await Promise.all([
    planningDe(org, id, aujourdhui),
    identiteEntreprise(org),
    planifier ? dqeDe(org, id) : null,
    db
      .select({ debut: projets.debut, fin: projets.fin })
      .from(projets)
      .where(and(eq(projets.id, id), eq(projets.organizationId, org))),
  ]);
  const demandee = (await searchParams).vue;
  const vue: Vue = VUES.find((v) => v.cle === demandee)?.cle ?? "gantt";

  const lignes = planning?.calcul.lignes.map(versAffichage) ?? [];
  const vide = lignes.length === 0;
  const equipe = acces.equipe.filter((m) => m.actif).map((m) => ({ id: m.id, nom: m.nom }));
  // Un membre parti du projet garde ses tâches : il reste proposé là où il est déjà.
  for (const a of planning?.affectations ?? []) if (a.membreId && !equipe.some((m) => m.id === a.membreId)) equipe.push({ id: a.membreId, nom: a.nom });
  const contexte = { lignes, liens: planning?.liens ?? [], affectations: planning?.affectations ?? [], equipe };
  const depuisDqe = dqe !== null && dqe.postes.length > 0;
  const referenceLe = planning?.referenceLe ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeZone: "Africa/Abidjan" }).format(planning.referenceLe) : null;

  return (
    <>
      {/* Le papier à en-tête et les cartes sont resserrés pour qu'un planning courant tienne sur une feuille. */}
      <style>{"@page { size: A4 landscape; margin: 8mm; } @media print { html, body, #coque-gestion { background: #fff !important; } body { zoom: 0.72; } }"}</style>
      <EnTeteImpression identite={identite} />
      <p className="mb-2 text-sm print:hidden">
        <Link href={`/projets/${id}`} className="text-marque-600 hover:underline">
          ← {projet.code} — {projet.nom}
        </Link>
      </p>
      <OngletsChantier projetId={id} actif="planning" />
      <EnTetePage
        titre="Planning du projet"
        sousTitre={`Projet ${projet.code} — ${projet.nom}${referenceLe ? ` · référence figée le ${referenceLe}` : ""}`}
        actions={
          vide ? undefined : (
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <a href={`/projets/${id}/planning/export`} download className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
                Exporter vers MS Project
              </a>
              <BoutonImprimer />
            </div>
          )
        }
      />

      {planifier && (
        <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
          <AjouterLigne projetId={id} contexte={contexte} />
          {depuisDqe && <GenererPlanning projetId={id} existe={!vide} />}
          <ImporterProject projetId={id} existe={!vide} />
          <ReglerCalendrier projetId={id} debut={planning?.debut ?? dates?.debut ?? aujourdhui} joursOuvres={planning?.joursOuvres ?? JOURS_OUVRES_DEFAUT} />
          {!vide && <FigerReference projetId={id} figee={referenceLe} />}
        </div>
      )}

      {vide || !planning ? (
        <EtatVide
          titre="Pas encore de planning"
          message={
            planifier
              ? `Ajoutez une première ligne${depuisDqe ? ", partez du DQE" : ""} ou importez un planning MS Project. Les dates se calculent des durées et des dépendances.`
              : "Le chef de projet n'a pas encore bâti le planning de ce projet."
          }
        />
      ) : (
        <>
          <Indicateurs planning={planning} finProjet={dates?.fin ?? null} />
          <nav className="mb-4 flex flex-wrap gap-1.5 print:hidden" aria-label="Lectures du planning">
            {VUES.map((v) => (
              <Link
                key={v.cle}
                href={v.cle === "gantt" ? `/projets/${id}/planning` : `/projets/${id}/planning?vue=${v.cle}`}
                aria-current={v.cle === vue ? "page" : undefined}
                className={`rounded-full px-3 py-1.5 text-sm font-semibold ${v.cle === vue ? "bg-marque-600 text-white" : "border border-[var(--filet)] hover:bg-[var(--surface-creuse)]"}`}
              >
                {v.libelle}
              </Link>
            ))}
          </nav>
          {vue === "gantt" && <VueGantt planning={planning} projetId={id} contexte={contexte} planifier={planifier} avancer={avancer} />}
          {vue === "courbe" && <VueCourbe planning={planning} reference={referenceLe !== null} />}
          {vue === "charge" && <VueCharge planning={planning} />}
        </>
      )}
      <PiedImpression identite={identite} />
    </>
  );
}

function Indicateurs({ planning, finProjet }: { planning: PlanningProjet; finProjet: string | null }) {
  const { calcul, calendrier, aujourdhui } = planning;
  const taches = calcul.lignes.filter((l) => !l.phase);
  const prevu = prevuAu(calcul, calendrier, aujourdhui);
  const ecart = calcul.avancement * 100 - prevu;
  const retards = taches.filter((t) => t.enRetard).length;
  const critiques = taches.filter((t) => t.critique).length;
  const fin = calcul.fin!;
  const depasse = finProjet !== null && fin > finProjet ? ecartJours(finProjet, fin) : 0;
  return (
    <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
      <CarteIndicateur
        libelle="Fin calculée"
        valeur={fmtDateIso(fin)}
        ton={depasse > 0 ? "danger" : "neutre"}
        precision={depasse > 0 ? `${depasse} jour${depasse > 1 ? "s" : ""} après la fin prévue du projet` : `${calcul.duree} jours travaillés`}
      />
      <CarteIndicateur
        libelle="Avancement"
        valeur={`${calcul.avancement}`}
        unite="%"
        ton={ecart < -500 ? "danger" : ecart < 0 ? "alerte" : "valide"}
        precision={`Prévu à ce jour : ${Math.round(prevu / 100)} %`}
      />
      <CarteIndicateur libelle="Tâches en retard" valeur={String(retards)} ton={retards > 0 ? "danger" : "valide"} precision={`sur ${taches.length} tâche${taches.length > 1 ? "s" : ""} et jalons`} />
      <CarteIndicateur libelle="Tâches critiques" valeur={String(critiques)} ton={critiques > 0 ? "alerte" : "neutre"} precision="Tout retard y repousse la fin" />
    </div>
  );
}

function VueGantt({ planning, projetId, contexte, planifier, avancer }: { planning: PlanningProjet; projetId: string; contexte: React.ComponentProps<typeof AjouterLigne>["contexte"]; planifier: boolean; avancer: boolean }) {
  const { calcul, aujourdhui } = planning;
  const bornes = calcul.lignes.flatMap((l) => [l.debut, l.fin, l.ligne.refDebut, l.ligne.refFin]).filter((d): d is string => d !== null);
  const premier = bornes.reduce((a, b) => (a < b ? a : b));
  const dernier = bornes.reduce((a, b) => (a > b ? a : b));
  // De l'air autour : les flèches et le dernier jalon débordent des barres.
  const debut = lundiDe(ajouterJours(premier, -3));
  const jours = ecartJours(debut, dernier) + 15;
  const fin = ajouterJours(debut, jours);
  return (
    <>
      <Gantt
        projetId={projetId}
        lignes={[...contexte.lignes]}
        liens={[...contexte.liens]}
        affectations={[...contexte.affectations]}
        equipe={[...contexte.equipe]}
        joursOuvres={planning.joursOuvres}
        feries={[...planning.feries.keys()].filter((j) => j >= debut && j <= fin)}
        debut={debut}
        jours={jours}
        aujourdhui={aujourdhui}
        planifier={planifier}
        avancer={avancer}
      />
      <GanttImprime lignes={contexte.lignes} liens={contexte.liens} debut={debut} jours={jours} aujourdhui={aujourdhui} />
      {(planifier || avancer) && <p className="mt-2 text-xs text-[var(--encre-faible)] print:hidden">Touchez une ligne pour relever son avancement{planifier ? ", la modifier ou la déplacer" : ""}.</p>}
    </>
  );
}

function VueCourbe({ planning, reference }: { planning: PlanningProjet; reference: boolean }) {
  const points = courbeAvancement(planning.calcul, planning.calendrier, planning.releves, planning.aujourdhui);
  const { par } = ponderation(planning.calcul.lignes.filter((l) => !l.phase));
  if (points.length === 0) return null;
  return (
    <>
      <CourbeAvancement points={points} reference={reference} />
      <p className="mt-2 text-xs text-[var(--encre-faible)]">
        {par === "cout" ? "Chaque tâche pèse son montant prévu." : "Chaque tâche pèse sa durée ; donnez un montant à toutes les tâches pour une courbe en valeur."} Le réel suit les relevés, au jour où ils ont été saisis.
      </p>
    </>
  );
}

const SEMAINES_MAX = 16;

function VueCharge({ planning }: { planning: PlanningProjet }) {
  const charges = chargeParRessource(planning.calcul, planning.affectations, planning.calendrier);
  if (charges.length === 0) {
    return <EtatVide titre="Personne n'est encore affecté" message="Dans la fiche d'une tâche, « Modifier la ligne » puis « Personne ou équipe » : la charge de chacun s'affiche ici, semaine par semaine." />;
  }
  const lundi = lundiDe(planning.aujourdhui);
  const toutes = [...new Set(charges.flatMap((c) => [...c.semaines.keys()]))].sort();
  const aVenir = toutes.filter((s) => s >= lundi);
  const semaines = (aVenir.length ? aVenir : toutes).slice(0, SEMAINES_MAX);
  const jours = (centiemes: number) => (centiemes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
  return (
    <>
      <Tableau>
        <thead>
          <tr>
            <Th>Personne ou équipe</Th>
            <Th aligne="droite">Tâches</Th>
            <Th aligne="droite">Jours</Th>
            {semaines.map((s) => (
              <Th key={s} aligne="droite">
                {s.slice(8)}/{s.slice(5, 7)}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {charges.map((c) => (
            <tr key={c.cle}>
              <Td fort>
                {c.nom}
                {c.joursSurcharge > 0 && <span className="ml-2 whitespace-nowrap text-xs font-normal text-danger-600">surcharge sur {c.joursSurcharge} j</span>}
              </Td>
              <Td aligne="droite" chiffres>
                {c.taches}
              </Td>
              <Td aligne="droite" chiffres>
                {jours(c.joursCentiemes)}
              </Td>
              {semaines.map((s) => {
                const v = c.semaines.get(s) ?? 0;
                return (
                  <Td key={s} aligne="droite" chiffres>
                    {v === 0 ? <span className="text-[var(--encre-faible)]">·</span> : <span className={`rounded px-1.5 py-0.5 ${v > c.capacite ? "bg-danger-50 font-semibold text-danger-600" : v * 10 > c.capacite * 8 && c.capacite === 100 ? "bg-alerte-50 text-alerte-600" : "bg-valide-50 text-valide-600"}`}>{v} %</span>}
                  </Td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </Tableau>
      <p className="mt-2 text-xs text-[var(--encre-faible)]">
        Par semaine (date du lundi), le jour le plus chargé. En rouge : la personne est prise à plus de 100 %, ou l&apos;équipe au-delà de son plus gros effectif, parce que des tâches se chevauchent. Pour une équipe, 300 % vaut trois ouvriers. Les tâches finies ne comptent plus.
      </p>
    </>
  );
}

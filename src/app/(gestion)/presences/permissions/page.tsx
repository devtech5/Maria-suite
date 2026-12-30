import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { ActionsPermission, FormulairePermission } from "@/components/presences/permissions";
import { CarteIndicateur, EnTetePage, Pastille, Tableau, Td, Th, type TonPastille } from "@/components/ui/primitives";
import { Recherche } from "@/components/ui/recherche";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { fmtEntier } from "@/lib/format";
import { lireFiltresListe } from "@/lib/recherche";
import { ajouterJours, formatJours, heureLocale, jourLocal, STATUTS_CONGE } from "@/modules/presences/calcul";
import { equipeDe } from "@/modules/personnes/equipe";
import { reglagesDe, salarieDuCompte } from "@/modules/presences/creation";
import { formatDuree, gestesPermission, regularisationJours, TRAITEMENTS_PERMISSION } from "@/modules/presences/permissions";
import { listerPermissions, salariesSur, type LignePermission } from "@/modules/presences/requetes";

export const metadata: Metadata = { title: "Permissions et absences" };

const TON: Record<LignePermission["statut"], TonPastille> = { demande: "alerte", approuve: "valide", refuse: "danger", annule: "neutre" };
const LIBELLE_STATUT: Record<LignePermission["statut"], string> = { ...STATUTS_CONGE, approuve: "Accordée", refuse: "Refusée", annule: "Annulée" };

const date = (j: string) => j.split("-").reverse().join("/");

function quand(p: LignePermission): string {
  if (p.genre === "heures") return `${date(p.debut)}, ${p.heureDebut} → ${p.heureFin}`;
  return p.debut === p.fin ? date(p.debut) : `${date(p.debut)} → ${date(p.fin)}`;
}

function duree(p: LignePermission): string {
  return p.genre === "heures" ? formatDuree(p.minutes) : formatJours(p.jours);
}

/** Instant dans le fuseau de l'entreprise : « 03/12/2026 à 14:05 ». */
function instant(d: Date, fuseau: string): string {
  return `${date(jourLocal(d, fuseau))} à ${heureLocale(d, fuseau)}`;
}

/** Le détail d'une demande, ouvert par « Afficher ». */
function FichePermission({ p, fuseau }: { p: LignePermission; fuseau: string }) {
  const lignes: [string, ReactNode][] = [
    ["Collaborateur", p.nom],
    ["Nature", p.genre === "heures" ? "Permission (quelques heures)" : "Absence (journées entières)"],
    ["Motif", p.precision ? `${p.libelleMotif} · ${p.precision}` : p.libelleMotif],
    ["Quand", quand(p)],
    ["Durée", p.genre === "heures" ? formatDuree(p.minutes) : `${formatJours(p.jours)} travaillé(s)`],
    ["Statut", <Pastille key="statut" ton={TON[p.statut]}>{LIBELLE_STATUT[p.statut]}</Pastille>],
  ];
  if (p.statut === "approuve" && p.traitement) {
    lignes.push(["Traitement", `${TRAITEMENTS_PERMISSION[p.traitement]}${p.centiemesDeduits > 0 ? ` : ${formatJours(p.centiemesDeduits)} retiré(s) du solde` : ""}`]);
  }
  if (p.commentaire) lignes.push([p.statut === "refuse" ? "Motif du refus" : "Note", p.commentaire]);
  lignes.push(["Justificatif", p.aJustificatif ? "Joint" : "Aucun"]);
  lignes.push(["Demandée", `${instant(p.creeLe, fuseau)}${p.demandeParNom ? `, par ${p.demandeParNom}` : ""}`]);
  if (p.decideLe) lignes.push([p.statut === "refuse" ? "Refusée" : "Décidée", `${instant(p.decideLe, fuseau)}${p.decideParNom ? `, par ${p.decideParNom}` : ""}`]);
  if (p.modifieLe.getTime() - (p.decideLe ?? p.creeLe).getTime() > 1000) lignes.push(["Dernière écriture", instant(p.modifieLe, fuseau)]);
  return (
    <>
      <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-[10rem_1fr]">
        {lignes.map(([terme, valeur]) => (
          <div key={terme} className="contents">
            <dt className="text-[var(--encre-faible)]">{terme}</dt>
            <dd className="font-medium">{valeur}</dd>
          </div>
        ))}
      </dl>
      <Link href={`/imprimer/demande-permission/${p.id}`} className="mt-4 inline-block text-sm font-semibold text-marque-700 hover:underline">
        Imprimer la demande sur papier à en-tête
      </Link>
    </>
  );
}

function TablePermissions({
  lignes,
  avecNom,
  peutDecider,
  droits,
  userId,
  aujourdhui,
  fuseau,
}: {
  lignes: LignePermission[];
  avecNom: boolean;
  /** Accorder et refuser se proposent dans « À décider », pas dans « Mes demandes ». */
  peutDecider: boolean;
  /** `equipe` : les fiches dont il est le supérieur, à qui il accorde sans le droit général. */
  droits: { valider: boolean; administrer: boolean; equipe: ReadonlySet<string> };
  userId: string;
  aujourdhui: string;
  fuseau: string;
}) {
  return (
    <Tableau>
      <thead>
        <tr>
          <Th>N°</Th>
          {avecNom && <Th>Collaborateur</Th>}
          <Th>Motif</Th>
          <Th>Quand</Th>
          <Th aligne="droite">Durée</Th>
          <Th>Statut</Th>
          <Th aligne="droite"> </Th>
        </tr>
      </thead>
      <tbody>
        {lignes.map((p) => {
          const gestes = gestesPermission({ statut: p.statut, debut: p.debut, sienne: p.salarieUserId === userId }, { ...droits, valider: droits.valider || droits.equipe.has(p.employeeId) }, aujourdhui);
          return (
            <tr key={p.id}>
              <Td chiffres>{p.numero}</Td>
              {avecNom && <Td fort>{p.nom}</Td>}
              <Td>
                {p.libelleMotif}
                <span className="block text-xs text-[var(--encre-faible)]">
                  {p.genre === "heures" ? "Permission" : "Absence"}
                  {p.precision && ` · ${p.precision}`}
                </span>
              </Td>
              <Td chiffres>{quand(p)}</Td>
              <Td aligne="droite" chiffres>
                {duree(p)}
              </Td>
              <Td>
                <Pastille ton={TON[p.statut]}>{LIBELLE_STATUT[p.statut]}</Pastille>
                {p.statut === "approuve" && p.traitement && (
                  <span className="block text-xs text-[var(--encre-douce)]">
                    {TRAITEMENTS_PERMISSION[p.traitement]}
                    {p.centiemesDeduits > 0 && ` (${formatJours(p.centiemesDeduits)})`}
                  </span>
                )}
                {p.commentaire && <span className="block text-xs text-[var(--encre-faible)]">{p.commentaire}</span>}
              </Td>
              <Td aligne="droite">
                <ActionsPermission
                  valeurs={{
                    id: p.id,
                    numero: p.numero,
                    statut: p.statut,
                    genre: p.genre,
                    debut: p.debut,
                    fin: p.fin,
                    heureDebut: p.heureDebut,
                    heureFin: p.heureFin,
                    motif: p.motif,
                    precision: p.precision,
                    traitement: p.traitement,
                    aJustificatif: p.aJustificatif,
                  }}
                  gestes={{ ...gestes, decider: peutDecider && gestes.decider }}
                  fiche={<FichePermission p={p} fuseau={fuseau} />}
                  aujourdhui={aujourdhui}
                />
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Tableau>
  );
}

/**
 * Permissions (quelques heures) et absences (journées entières) : chacun
 * demande pour soi ; le responsable décide et dit comment ce temps est traité.
 * Qui administre les permissions (`conges.permission.administrer`) voit
 * celles de l'équipe et les modifie, les annule ou les supprime.
 */
export default async function PagePermissions({ searchParams }: PageProps<"/presences/permissions">) {
  const session = await exigerEntreprise();
  const filtres = lireFiltresListe(await searchParams);
  const cherche = filtres.actif ? filtres : undefined;
  const droits = await droitsActifs();
  const r = await reglagesDe(session.organizationId);
  const aujourdhui = jourLocal(new Date(), r.fuseau);
  const valideur = droits.has("conges.valider");
  const administrateur = droits.has("conges.permission.administrer");
  const siens = (await equipeDe(session.organizationId, session.userId)).fiches;
  const accorde = valideur || siens.size > 0;
  const equipe = accorde || administrateur;
  // Sans droit sur toute l'entreprise, un supérieur ne voit que son équipe.
  const fiches = valideur || administrateur ? undefined : siens;
  const droitsLigne = { valider: valideur, administrer: administrateur, equipe: siens };
  const moi = await salarieDuCompte(session.organizationId, session.userId);

  const [miennes, aDecider, historique, salaries] = await Promise.all([
    moi ? listerPermissions(session.organizationId, { employeeId: moi.id, filtres: cherche }) : Promise.resolve([]),
    equipe ? listerPermissions(session.organizationId, { fiches, statuts: ["demande"], filtres: cherche }) : Promise.resolve([]),
    equipe ? listerPermissions(session.organizationId, { fiches, statuts: ["approuve", "refuse", "annule"], limite: 100, filtres: cherche }) : Promise.resolve([]),
    equipe ? salariesSur(session.organizationId, aujourdhui, aujourdhui) : Promise.resolve([]),
  ]);
  const trouvees = new Set([...aDecider, ...miennes, ...historique].map((p) => p.id)).size;

  // Mon année : ce qui a été accordé depuis le 1er janvier.
  const annee = aujourdhui.slice(0, 4);
  const accordeesAnnee = miennes.filter((p) => p.statut === "approuve" && p.debut.startsWith(annee));
  const heuresAnnee = accordeesAnnee.filter((p) => p.genre === "heures").reduce((t, p) => t + p.minutes, 0);
  const joursAnnee = accordeesAnnee.filter((p) => p.genre === "journees").reduce((t, p) => t + p.jours, 0);
  const enAttente = miennes.filter((p) => p.statut === "demande").length;

  return (
    <>
      <EnTetePage
        titre="Permissions et absences"
        sousTitre="Sortir quelques heures, ou s'absenter une ou plusieurs journées, avec l'accord de votre responsable"
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <BoutonImprimer />
            <Link
              href="/imprimer/demande-permission"
              className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)]"
            >
              Formulaire vierge
            </Link>
            {moi && droits.has("conges.demander") && <FormulairePermission aujourdhui={aujourdhui} debutMin={ajouterJours(aujourdhui, -regularisationJours())} />}
            {equipe && (
              <FormulairePermission accorde={accorde} salaries={salaries.filter((s) => !fiches || fiches.has(s.id)).map((s) => ({ id: s.id, nom: s.nom }))} aujourdhui={aujourdhui} debutMin={ajouterJours(aujourdhui, -regularisationJours())} />
            )}
          </div>
        }
      />

      {moi && (
        <div className="mb-6 grid gap-3 sm:grid-cols-3">
          <CarteIndicateur libelle={`Permissions accordées en ${annee}`} valeur={formatDuree(heuresAnnee)} precision={`${fmtEntier(accordeesAnnee.filter((p) => p.genre === "heures").length)} sortie(s)`} />
          <CarteIndicateur libelle={`Absences accordées en ${annee}`} valeur={formatJours(joursAnnee)} />
          <CarteIndicateur libelle="En attente de décision" valeur={fmtEntier(enAttente)} ton={enAttente ? "alerte" : "neutre"} />
        </div>
      )}
      {!moi && !equipe && (
        <p className="mb-6 rounded-xl border border-dashed border-[var(--filet)] bg-[var(--surface)] p-5 text-sm text-[var(--encre-douce)]">
          Votre compte n&apos;est rattaché à aucune fiche collaborateur : demandez à votre responsable de vous rattacher depuis Personnel pour demander une permission.
        </p>
      )}

      {(moi || equipe) && (
        <Recherche
          chemin="/presences/permissions"
          valeur={filtres.q}
          placeholder="N°, collaborateur, motif, traitement…"
          periode={{ ...filtres.periode, libelle: "Permission" }}
          resultats={filtres.actif ? `${fmtEntier(trouvees)} demande${trouvees > 1 ? "s" : ""} trouvée${trouvees > 1 ? "s" : ""}` : undefined}
        />
      )}

      {equipe && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold">
            {accorde ? "À décider" : "En attente de décision"} <span className="chiffres font-normal text-[var(--encre-faible)]">{aDecider.length}</span>
          </h2>
          {aDecider.length ? (
            <TablePermissions lignes={aDecider} avecNom peutDecider droits={droitsLigne} userId={session.userId} aujourdhui={aujourdhui} fuseau={r.fuseau} />
          ) : (
            <p className="text-sm text-[var(--encre-faible)]">{cherche ? "Aucun résultat parmi les demandes en attente." : "Aucune demande en attente."}</p>
          )}
        </section>
      )}

      {moi && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold">Mes demandes</h2>
          {miennes.length ? (
            <TablePermissions lignes={miennes} avecNom={false} peutDecider={false} droits={droitsLigne} userId={session.userId} aujourdhui={aujourdhui} fuseau={r.fuseau} />
          ) : (
            <p className="text-sm text-[var(--encre-faible)]">{cherche ? "Aucun résultat parmi vos demandes." : "Aucune demande pour l'instant."}</p>
          )}
        </section>
      )}

      {equipe && (historique.length > 0 || cherche) && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">Historique de l&apos;équipe</h2>
          {historique.length ? (
            <TablePermissions lignes={historique} avecNom peutDecider droits={droitsLigne} userId={session.userId} aujourdhui={aujourdhui} fuseau={r.fuseau} />
          ) : (
            <p className="text-sm text-[var(--encre-faible)]">Aucun résultat dans l&apos;historique.</p>
          )}
        </section>
      )}
    </>
  );
}

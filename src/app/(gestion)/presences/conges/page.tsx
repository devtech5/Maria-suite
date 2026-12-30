import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { ActionsConge, FormulaireConge } from "@/components/presences/formulaires";
import { CarteIndicateur, EnTetePage, Pastille, Tableau, Td, Th, type TonPastille } from "@/components/ui/primitives";
import { Recherche } from "@/components/ui/recherche";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { fmtEntier } from "@/lib/format";
import { lireFiltresListe } from "@/lib/recherche";
import { NATURES_CONGE, STATUTS_CONGE, formatJours, gestesConge, heureLocale, jourLocal } from "@/modules/presences/calcul";
import { equipeDe } from "@/modules/personnes/equipe";
import { reglagesDe, salarieDuCompte } from "@/modules/presences/creation";
import { listerConges, salariesSur, soldesConges, type LigneConge } from "@/modules/presences/requetes";

export const metadata: Metadata = { title: "Congés" };

const TON: Record<LigneConge["statut"], TonPastille> = { demande: "alerte", approuve: "valide", refuse: "danger", annule: "neutre" };

function periode(c: LigneConge): string {
  const f = (j: string) => j.split("-").reverse().join("/");
  const d = `${f(c.debut)}${c.debutDemi ? " (après-midi)" : ""}`;
  return c.debut === c.fin ? d : `${d} → ${f(c.fin)}${c.finDemi ? " (matin)" : ""}`;
}

const date = (j: string) => j.split("-").reverse().join("/");

/** Instant dans le fuseau de l'entreprise : « 03/12/2026 à 14:05 ». */
function instant(d: Date, fuseau: string): string {
  return `${date(jourLocal(d, fuseau))} à ${heureLocale(d, fuseau)}`;
}

/** Le détail d'un congé, ouvert par « Afficher ». */
function FicheConge({ c, fuseau }: { c: LigneConge; fuseau: string }) {
  const lignes: [string, ReactNode][] = [
    ["Collaborateur", c.nom],
    ["Nature", `${c.libelleNature}${NATURES_CONGE[c.nature].decompteSolde ? " (entame le solde)" : ""}`],
    ["Période", periode(c)],
    ["Jours décomptés", formatJours(c.jours)],
    ["Statut", <Pastille key="statut" ton={TON[c.statut]}>{STATUTS_CONGE[c.statut]}</Pastille>],
  ];
  if (c.motif) lignes.push(["Motif", c.motif]);
  if (c.commentaire) lignes.push([c.statut === "refuse" ? "Motif du refus" : "Note", c.commentaire]);
  lignes.push(["Justificatif", c.aJustificatif ? "Joint" : "Aucun"]);
  lignes.push(["Demandé", `${instant(c.creeLe, fuseau)}${c.demandeParNom ? `, par ${c.demandeParNom}` : ""}`]);
  if (c.decideLe) lignes.push([c.statut === "refuse" ? "Refusé" : "Décidé", `${instant(c.decideLe, fuseau)}${c.decideParNom ? `, par ${c.decideParNom}` : ""}`]);
  if (c.modifieLe.getTime() - (c.decideLe ?? c.creeLe).getTime() > 1000) lignes.push(["Dernière écriture", instant(c.modifieLe, fuseau)]);
  return (
    <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-[10rem_1fr]">
      {lignes.map(([terme, valeur]) => (
        <div key={terme} className="contents">
          <dt className="text-[var(--encre-faible)]">{terme}</dt>
          <dd className="font-medium">{valeur}</dd>
        </div>
      ))}
    </dl>
  );
}

function TableConges({
  lignes,
  avecNom,
  peutDecider,
  droits,
  userId,
  aujourdhui,
  fuseau,
}: {
  lignes: LigneConge[];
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
          <Th>Nature</Th>
          <Th>Période</Th>
          <Th aligne="droite">Jours</Th>
          <Th>Statut</Th>
          <Th aligne="droite"> </Th>
        </tr>
      </thead>
      <tbody>
        {lignes.map((c) => {
          const gestes = gestesConge({ statut: c.statut, debut: c.debut, sien: c.salarieUserId === userId, impose: c.impose }, { ...droits, valider: droits.valider || droits.equipe.has(c.employeeId) }, aujourdhui);
          return (
            <tr key={c.id}>
              <Td chiffres>{c.numero}</Td>
              {avecNom && <Td fort>{c.nom}</Td>}
              <Td>
                {c.libelleNature}
                {c.motif && <span className="block text-xs text-[var(--encre-faible)]">{c.motif}</span>}
              </Td>
              <Td chiffres>{periode(c)}</Td>
              <Td aligne="droite" chiffres>
                {formatJours(c.jours)}
              </Td>
              <Td>
                <Pastille ton={TON[c.statut]}>{STATUTS_CONGE[c.statut]}</Pastille>
                {c.commentaire && <span className="block text-xs text-[var(--encre-faible)]">{c.commentaire}</span>}
              </Td>
              <Td aligne="droite">
                {!c.impose && (
                  <Link href={`/imprimer/demande-conge/${c.id}`} className="mb-1 inline-block text-xs font-semibold text-marque-700 hover:underline">
                    Imprimer
                  </Link>
                )}
                <ActionsConge
                  valeurs={{
                    id: c.id,
                    numero: c.numero,
                    statut: c.statut,
                    nature: c.nature,
                    debut: c.debut,
                    fin: c.fin,
                    debutDemi: c.debutDemi,
                    finDemi: c.finDemi,
                    motif: c.motif,
                    aJustificatif: c.aJustificatif,
                  }}
                  gestes={{ ...gestes, decider: peutDecider && gestes.decider }}
                  fiche={<FicheConge c={c} fuseau={fuseau} />}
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
 * Congés : chacun demande pour soi ; qui accorde décide. Qui administre les
 * congés (`conges.administrer`) voit ceux de l'équipe et les modifie, les
 * annule ou les supprime.
 */
export default async function PageConges({ searchParams }: PageProps<"/presences/conges">) {
  const session = await exigerEntreprise();
  const filtres = lireFiltresListe(await searchParams);
  // Recherche et période valent pour les trois listes ; le solde, lui, reste entier.
  const cherche = filtres.actif ? filtres : undefined;
  const droits = await droitsActifs();
  const r = await reglagesDe(session.organizationId);
  const aujourdhui = jourLocal(new Date(), r.fuseau);
  const valideur = droits.has("conges.valider");
  const administrateur = droits.has("conges.administrer");
  const siens = (await equipeDe(session.organizationId, session.userId)).fiches;
  const accorde = valideur || siens.size > 0;
  const equipe = accorde || administrateur;
  // Sans droit sur toute l'entreprise, un supérieur ne voit que son équipe.
  const fiches = valideur || administrateur ? undefined : siens;
  const droitsLigne = { valider: valideur, administrer: administrateur, equipe: siens };
  const moi = await salarieDuCompte(session.organizationId, session.userId);

  const [mesConges, [monSolde], aDecider, tous, salaries] = await Promise.all([
    moi ? listerConges(session.organizationId, { employeeId: moi.id, filtres: cherche }) : Promise.resolve([]),
    moi ? soldesConges(session.organizationId, r, aujourdhui, [moi.id]) : Promise.resolve([]),
    equipe ? listerConges(session.organizationId, { fiches, statuts: ["demande"], filtres: cherche }) : Promise.resolve([]),
    equipe ? listerConges(session.organizationId, { fiches, statuts: ["approuve", "refuse", "annule"], limite: 100, filtres: cherche }) : Promise.resolve([]),
    equipe ? salariesSur(session.organizationId, aujourdhui, aujourdhui) : Promise.resolve([]),
  ]);

  // Une demande à moi en attente figure dans deux listes : comptée une fois.
  const trouvees = new Set([...aDecider, ...mesConges, ...tous].map((c) => c.id)).size;

  return (
    <>
      <EnTetePage
        titre="Congés"
        sousTitre={`${formatJours(r.congesCentiemesParMois)} acquis par mois de service · décompte en jours ${r.decompte === "ouvrables" ? "ouvrables" : "travaillés"}`}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <BoutonImprimer />
            <Link
              href="/imprimer/demande-conge"
              className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)]"
            >
              Formulaire vierge
            </Link>
            {moi && droits.has("conges.demander") && <FormulaireConge aujourdhui={aujourdhui} pourMoi />}
            {equipe && <FormulaireConge accorde={accorde} salaries={salaries.filter((s) => !fiches || fiches.has(s.id)).map((s) => ({ id: s.id, nom: s.nom }))} aujourdhui={aujourdhui} pourMoi={false} />}
          </div>
        }
      />

      {moi && monSolde && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <CarteIndicateur libelle="Disponible" valeur={formatJours(monSolde.solde)} ton="marque" precision={`Depuis le ${monSolde.depuis.split("-").reverse().join("/")}`} />
          <CarteIndicateur libelle="Acquis" valeur={formatJours(monSolde.acquis)} />
          <CarteIndicateur libelle="Pris" valeur={formatJours(monSolde.pris)} />
          <CarteIndicateur libelle="En attente" valeur={formatJours(monSolde.enAttente)} ton={monSolde.enAttente ? "alerte" : "neutre"} />
        </div>
      )}
      {!moi && !equipe && (
        <p className="mb-6 rounded-xl border border-dashed border-[var(--filet)] bg-[var(--surface)] p-5 text-sm text-[var(--encre-douce)]">
          Votre compte n&apos;est rattaché à aucune fiche collaborateur : demandez à votre responsable de vous rattacher depuis Personnel pour demander vos congés.
        </p>
      )}

      {(moi || equipe) && (
        <Recherche
          chemin="/presences/conges"
          valeur={filtres.q}
          placeholder="N°, collaborateur, nature, motif…"
          periode={{ ...filtres.periode, libelle: "Congé" }}
          resultats={filtres.actif ? `${fmtEntier(trouvees)} demande${trouvees > 1 ? "s" : ""} trouvée${trouvees > 1 ? "s" : ""}` : undefined}
        />
      )}

      {equipe && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold">
            {accorde ? "À décider" : "En attente de décision"} <span className="chiffres font-normal text-[var(--encre-faible)]">{aDecider.length}</span>
          </h2>
          {aDecider.length ? (
            <TableConges lignes={aDecider} avecNom peutDecider droits={droitsLigne} userId={session.userId} aujourdhui={aujourdhui} fuseau={r.fuseau} />
          ) : (
            <p className="text-sm text-[var(--encre-faible)]">{cherche ? "Aucun résultat parmi les demandes en attente." : "Aucune demande en attente."}</p>
          )}
        </section>
      )}

      {moi && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold">Mes demandes</h2>
          {mesConges.length ? (
            <TableConges lignes={mesConges} avecNom={false} peutDecider={false} droits={droitsLigne} userId={session.userId} aujourdhui={aujourdhui} fuseau={r.fuseau} />
          ) : (
            <p className="text-sm text-[var(--encre-faible)]">{cherche ? "Aucun résultat parmi vos demandes." : "Aucune demande pour l'instant."}</p>
          )}
        </section>
      )}

      {equipe && (tous.length > 0 || cherche) && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">Historique de l&apos;équipe</h2>
          {tous.length ? (
            <TableConges lignes={tous} avecNom peutDecider droits={droitsLigne} userId={session.userId} aujourdhui={aujourdhui} fuseau={r.fuseau} />
          ) : (
            <p className="text-sm text-[var(--encre-faible)]">Aucun résultat dans l&apos;historique.</p>
          )}
        </section>
      )}
    </>
  );
}

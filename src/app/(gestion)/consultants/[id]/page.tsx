import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { FormulaireCabinet, FormulaireMission, FormulairePiece, FormulaireRecommandation, FormulaireRencontre, GestesMission } from "@/components/consultants/formulaires";
import { ListeRecommandations } from "@/components/consultants/recommandations";
import { OuvrirPiece } from "@/components/consultants/piece";
import { ContactsTiers } from "@/components/tiers/contacts";
import { ActionsFiche } from "@/components/ui/actions-fiche";
import { Pastille, type TonPastille } from "@/components/ui/primitives";
import { peut } from "@/lib/droits/garde";
import { fmt, fmtDateIso } from "@/lib/format";
import { parametre } from "@/lib/parametres";
import { symboleCourt } from "@/lib/reglages";
import { membresEntreprise } from "@/modules/archives/requetes";
import { accesConsultants } from "@/modules/consultants/acces";
import { DOMAINES, GENRES_PIECE, GENRES_RENCONTRE, PERIODICITES, STATUTS_MISSION, enRetard, etatContrat, type StatutMission } from "@/modules/consultants/regles";
import { cabinetPour } from "@/modules/consultants/requetes";
import { jourLocal } from "@/modules/presences/calcul";

export const metadata: Metadata = { title: "Cabinet consultant" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TON: Record<StatutMission, TonPastille> = { prevue: "neutre", en_cours: "marque", terminee: "valide", annulee: "neutre" };
const CARTE = "rounded-2xl border border-[var(--filet)] bg-[var(--surface)]";

function Section({ titre, action, vide, children }: { titre: string; action?: React.ReactNode; vide?: string | false; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{titre}</h2>
        {action}
      </div>
      {vide ? <p className={`${CARTE} px-4 py-5 text-sm text-[var(--encre-faible)]`}>{vide}</p> : children}
    </section>
  );
}

export default async function PageCabinet({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { session, acteur } = await accesConsultants();
  const org = session.organizationId;
  const fiche = await cabinetPour(org, acteur, id);
  if (!fiche) notFound();
  const { cabinet: c, contacts, missions, rencontres, pieces, recommandations } = fiche;
  const { gerer } = acteur;
  const [membres, contactsModifiables] = await Promise.all([gerer ? membresEntreprise(org) : [], peut("tiers.fiche.gerer")]);
  const aujourdhui = jourLocal(new Date());
  const contrat = etatContrat(c.contratFin, aujourdhui, parametre("termeCabinetJours"));
  const choix = missions.filter((m) => m.statut !== "annulee").map((m) => ({ id: m.id, libelle: `${m.numero} · ${m.objet}` }));
  const numero = (missionId: string | null) => missions.find((m) => m.id === missionId)?.numero;

  return (
    <>
      <Link href="/consultants" className="mb-3 inline-block text-sm text-[var(--encre-douce)] hover:underline">
        ← Cabinets
      </Link>
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-bold tracking-tight">
            <span translate="no">{c.nom}</span>
            <Pastille ton="marque">{DOMAINES[c.domaine]}</Pastille>
            {!c.actif && <Pastille>Suivi clos</Pastille>}
          </h1>
          {c.objet && <p className="mt-0.5 text-sm text-[var(--encre-douce)]">{c.objet}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/imprimer/consultant/${id}`} className="flex h-cible items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
            Imprimer le suivi
          </Link>
          {gerer && <FormulaireCabinet membres={membres} fournisseurs={[]} initial={c} />}
        </div>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_20rem]">
        <div className="min-w-0">
          <Section titre="Recommandations" action={gerer && <FormulaireRecommandation cabinetId={id} missions={choix} membres={membres} />} vide={recommandations.length === 0 && "Aucune recommandation pour l'instant."}>
            <ListeRecommandations liste={recommandations} acteur={acteur} aujourdhui={aujourdhui} />
          </Section>

          <Section titre="Missions" action={gerer && <FormulaireMission cabinetId={id} />} vide={missions.length === 0 && "Aucune mission confiée."}>
            <ul className={`${CARTE} divide-y divide-[var(--filet)]`}>
              {missions.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="font-medium" translate="no">{m.objet}</p>
                    <p className="chiffres text-xs text-[var(--encre-faible)]">{[m.numero, m.debut && `début ${fmtDateIso(m.debut)}`, m.echeance && `échéance ${fmtDateIso(m.echeance)}`].filter(Boolean).join(" · ")}</p>
                    {m.description && <p className="mt-1 whitespace-pre-line text-sm text-[var(--encre-douce)]">{m.description}</p>}
                    {m.motifAnnulation && <p className="mt-1 text-sm">« {m.motifAnnulation} »</p>}
                  </div>
                  {enRetard(m.echeance, m.statut === "prevue" || m.statut === "en_cours", aujourdhui) && <Pastille ton="danger">En retard</Pastille>}
                  <Pastille ton={TON[m.statut]}>{STATUTS_MISSION[m.statut]}</Pastille>
                  {gerer && (
                    <div className="actions-ligne flex flex-wrap gap-2">
                      <GestesMission id={m.id} numero={m.numero} statut={m.statut} />
                      {m.statut === "prevue" && <ActionsFiche type="mission_consultant" id={m.id} libelle={m.numero} peutGerer={false} peutSupprimer />}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Section>

          <Section titre="Rapports et pièces" action={gerer && <FormulairePiece cabinetId={id} missions={choix} aujourdhui={aujourdhui} />} vide={pieces.length === 0 && "Aucun rapport déposé."}>
            <ul className={`${CARTE} divide-y divide-[var(--filet)]`}>
              {pieces.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <OuvrirPiece id={p.id} titre={p.nom} nomFichier={p.nomFichier} />
                    <p className="chiffres text-xs text-[var(--encre-faible)]">{["Reçu le " + fmtDateIso(p.recueLe), numero(p.missionId)].filter(Boolean).join(" · ")}</p>
                  </div>
                  <Pastille ton={p.genre === "rapport" ? "valide" : "neutre"}>{GENRES_PIECE[p.genre]}</Pastille>
                  {gerer && <ActionsFiche type="piece_consultant" id={p.id} libelle={p.nom} peutGerer={false} peutSupprimer />}
                </li>
              ))}
            </ul>
          </Section>

          <Section titre="Visites et réunions" action={gerer && <FormulaireRencontre cabinetId={id} missions={choix} aujourdhui={aujourdhui} />} vide={rencontres.length === 0 && "Aucune visite ni réunion notée."}>
            <ul className={`${CARTE} divide-y divide-[var(--filet)]`}>
              {rencontres.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="font-medium">
                      {GENRES_RENCONTRE[r.genre]} <span className="chiffres">{`du ${fmtDateIso(r.jour)}`}</span>
                    </p>
                    <p className="text-xs text-[var(--encre-faible)]">{[r.participants, numero(r.missionId)].filter(Boolean).join(" · ")}</p>
                    {r.compteRendu && <p className="mt-1 whitespace-pre-line text-sm text-[var(--encre-douce)]">{r.compteRendu}</p>}
                  </div>
                  {gerer && <ActionsFiche type="rencontre_consultant" id={r.id} libelle={`${GENRES_RENCONTRE[r.genre]} du ${fmtDateIso(r.jour)}`} peutGerer={false} peutSupprimer />}
                </li>
              ))}
            </ul>
          </Section>
        </div>

        <aside className="space-y-4">
          <div className={`${CARTE} p-4`}>
            <h2 className="mb-2 text-sm font-semibold">Contrat</h2>
            <dl className="space-y-1.5 text-sm">
              {(
                [
                  ["Référence", c.contratReference],
                  ["Début", c.contratDebut && fmtDateIso(c.contratDebut)],
                  ["Fin", c.contratFin && fmtDateIso(c.contratFin)],
                  ["Honoraires", c.honoraires !== null && c.periodicite ? `${fmt(c.honoraires)} ${symboleCourt()} ${PERIODICITES[c.periodicite]}` : null],
                  ["Suivi par", c.suiviPar],
                ] as const
              ).map(([libelle, valeur]) =>
                valeur ? (
                  <div key={libelle} className="flex justify-between gap-3">
                    <dt className="text-[var(--encre-faible)]">{libelle}</dt>
                    <dd className="chiffres text-right font-medium">{valeur}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            {c.actif && contrat === "expire" && <p className="mt-2 text-sm font-semibold text-danger-600">Contrat terminé : à renouveler.</p>}
            {c.actif && contrat === "bientot" && <p className="mt-2 text-sm font-semibold text-alerte-600">Le contrat arrive à son terme.</p>}
            {c.notes && <p className="mt-3 whitespace-pre-line border-t border-[var(--filet)] pt-3 text-sm text-[var(--encre-douce)]">{c.notes}</p>}
            {gerer && <p className="mt-3 text-xs text-[var(--encre-faible)]">Ses factures se saisissent dans Achats, comme celles de tout fournisseur.</p>}
          </div>
          <div className={`${CARTE} p-4`}>
            <h2 className="mb-2 text-sm font-semibold">Interlocuteurs</h2>
            {(c.telephone || c.email || c.ville) && <p className="mb-3 text-sm text-[var(--encre-douce)]">{[c.telephone, c.email, c.ville].filter(Boolean).join(" · ")}</p>}
            <ContactsTiers tiersId={c.tiersId} contacts={contacts} modifiable={gerer && contactsModifiables} />
          </div>
          {gerer && missions.length + pieces.length + rencontres.length + recommandations.length === 0 && (
            <ActionsFiche type="cabinet_consultant" id={id} libelle={c.nom} peutGerer={false} peutSupprimer retour="/consultants" />
          )}
        </aside>
      </div>
    </>
  );
}

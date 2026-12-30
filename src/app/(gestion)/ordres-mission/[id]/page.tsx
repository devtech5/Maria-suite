import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DetailOrdre, StatutDeLOrdre } from "@/components/ordres-mission/apparence";
import { EditeurOrdre } from "@/components/ordres-mission/editeur";
import { DecisionsOrdre } from "@/components/ordres-mission/gestes";
import { EnTetePage, Pastille } from "@/components/ui/primitives";
import { droitsActifs } from "@/lib/droits/garde";
import { fmt, fmtPeriode } from "@/lib/format";
import { cheminMasque } from "@/lib/navigation";
import { fuseauEntreprise, symboleCourt } from "@/lib/reglages";
import { accesOrdres } from "@/modules/ordres-mission/acces";
import { caissesOuvertes, choixOrdre, examine, ordrePour } from "@/modules/ordres-mission/ordres";
import { ACTIONS_ORDRE, estUuid, estValide, gestesOrdre, type StatutOrdre } from "@/modules/ordres-mission/regles";
import { LIBELLE_STATUT as STATUTS_PERDIEM, type StatutPerdiem } from "@/modules/perdiem/regles";

export const metadata: Metadata = { title: "Ordre de mission" };

const quand = (d: Date) => d.toLocaleString("fr-FR", { timeZone: fuseauEntreprise(), dateStyle: "short", timeStyle: "short" });

/** Étapes franchies à chaque statut, sur les quatre du circuit. */
const FRANCHIES: Record<StatutOrdre, number> = { brouillon: 0, a_corriger: 0, rejete: 0, annule: 0, soumis: 1, revise: 2, valide: 3, regle: 4 };
const CIRCUIT = [
  ["Département", "Émis"],
  ["Révision", "Révisé"],
  ["Validation (PDG)", "Validé"],
  ["Comptabilité", "Mis en paiement"],
] as const;
const STATUTS_BON: Record<string, string> = { demande: "Demandé", approuve: "À décaisser", decaisse: "Décaissé", rejete: "Rejeté", annule: "Annulé" };

export default async function PageOrdreMission({ params, searchParams }: PageProps<"/ordres-mission/[id]">) {
  const { id } = await params;
  if (!estUuid(id)) notFound();
  const { session, acteur } = await accesOrdres();
  const org = session.organizationId;
  const complet = await ordrePour(org, acteur, id);
  if (!complet) notFound();
  const { ordre, missionnaires, etapes, bon, perdiems } = complet;
  const gestes = gestesOrdre(examine(ordre, missionnaires), acteur);
  const enCorrection = gestes.corriger && (await searchParams).corriger === "1";
  const saisie = gestes.modifier || enCorrection;
  const [choix, caisses, droits] = await Promise.all([saisie ? choixOrdre(org) : null, gestes.actions.includes("regler") ? caissesOuvertes(org) : [], droitsActifs()]);
  const ouvre = (droit: "perdiem.consulter" | "tresorerie.consulter", chemin: string) => droits.has(droit) && !cheminMasque(chemin, session.entreesMasquees);
  const franchies = FRANCHIES[ordre.statut];
  const clos = ordre.statut === "rejete" || ordre.statut === "annule";

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/ordres-mission" className="text-marque-600 hover:underline">
          ← Ordres de mission
        </Link>
      </p>
      <EnTetePage
        titre={`Mission à ${ordre.destination}`}
        sousTitre={[ordre.numero ?? "Pas encore soumis", ordre.departement, fmtPeriode(ordre.depart, ordre.retour)].join(" · ")}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <StatutDeLOrdre statut={ordre.statut} />
            {estValide(ordre.statut) && (
              <Link href={`/imprimer/ordre-mission/${id}`} className="inline-flex h-cible items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
                Signer et imprimer
              </Link>
            )}
          </div>
        }
      />

      <ol className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Circuit de validation">
        {CIRCUIT.map(([etape, fait], i) => {
          const encours = i === franchies && !clos;
          return (
            <li key={etape} aria-current={encours ? "step" : undefined} className={`border-t-4 pt-2 text-sm ${i < franchies ? "border-valide-600" : encours ? "border-or" : "border-[var(--filet)]"}`}>
              <span className="font-semibold">
                {i + 1}. {etape}
              </span>
              <span className="block text-xs text-[var(--encre-faible)]">{i < franchies ? fait : encours ? "En cours" : "—"}</span>
            </li>
          );
        })}
      </ol>

      {ordre.motif && (
        <p role="status" className="mb-5 rounded-xl border-l-4 border-danger-500 bg-danger-50 px-4 py-3 text-sm text-danger-600">
          <strong className="font-semibold">{ordre.statut === "rejete" ? "Rejeté : " : ordre.statut === "annule" ? "Annulé : " : "À corriger : "}</strong>
          <span translate="no">{ordre.motif}</span>
        </p>
      )}

      {!enCorrection && <DecisionsOrdre id={id} version={ordre.version} actions={gestes.actions} total={ordre.total} frais={ordre.totalFrais} caisses={caisses} corriger={gestes.corriger} />}

      {saisie && choix ? (
        // La version dans la clé : après un enregistrement, l'éditeur repart de ce qui est en base.
        <EditeurOrdre
          key={ordre.version}
          id={id}
          version={ordre.version}
          departements={[{ id: ordre.serviceId, libelle: ordre.departement }]}
          serviceId={ordre.serviceId}
          choix={{
            // Ce que l'ordre porte déjà reste au choix, même retiré du barème ou du Personnel depuis.
            collaborateurs: [...choix.collaborateurs, ...missionnaires.filter((m) => !choix.collaborateurs.some((c) => c.id === m.employeeId)).map((m) => ({ id: m.employeeId, nom: m.nom, poste: m.fonction ?? "" }))],
            bareme: ordre.baremeId && ordre.montantJournalier ? [...choix.bareme.filter((b) => b.id !== ordre.baremeId), { id: ordre.baremeId, libelle: ordre.baremeLibelle!, montant: ordre.montantJournalier }] : choix.bareme,
          }}
          initial={{ ...ordre, missionnaires: missionnaires.map((m) => m.employeeId) }}
          mode={enCorrection ? "corriger" : "emettre"}
          supprimable={gestes.supprimer}
        />
      ) : (
        <DetailOrdre ordre={ordre} missionnaires={missionnaires} />
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {ordre.statut === "regle" && (
          <section>
            <h2 className="mb-2 text-base font-semibold">Pièces à payer</h2>
            <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
              {perdiems.map((p) => (
                <LignePiece key={p.id} titre={`Perdiem ${p.numero}`} statut={STATUTS_PERDIEM[p.statut as StatutPerdiem]} montant={p.montant} lien={ouvre("perdiem.consulter", "/perdiem") ? "/perdiem" : null} />
              ))}
              {bon && <LignePiece titre={`Bon de caisse ${bon.numero}`} statut={STATUTS_BON[bon.statut] ?? bon.statut} montant={bon.montant} lien={ouvre("tresorerie.consulter", "/tresorerie/caisse") ? `/tresorerie/caisse/bons/${bon.id}` : null} />}
            </ul>
          </section>
        )}
        {etapes.length > 0 && (
          <section>
            <h2 className="mb-2 text-base font-semibold">Historique</h2>
            <ol className="divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
              {etapes.map((e) => (
                <li key={e.id} className="px-4 py-2.5 text-sm">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="font-semibold">{e.action === "corriger" ? "Corrigé" : ACTIONS_ORDRE[e.action]}</strong>
                    <Pastille>
                      {fmt(e.total)} {symboleCourt()}
                    </Pastille>
                  </span>
                  <span className="block text-xs text-[var(--encre-faible)]" translate="no">
                    {e.nom} · {quand(e.le)}
                  </span>
                  {e.commentaire && (
                    <span className="mt-1 block text-[var(--encre-douce)]" translate="no">
                      {e.commentaire}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </>
  );
}

function LignePiece({ titre, statut, montant, lien }: { titre: string; statut: string; montant: number; lien: string | null }) {
  return (
    <li className="flex items-start justify-between gap-4 px-4 py-2.5 text-sm">
      <span className="min-w-0">
        {lien ? (
          <Link href={lien} className="font-semibold text-marque-600 hover:underline">
            {titre}
          </Link>
        ) : (
          <span className="font-semibold">{titre}</span>
        )}
        <span className="block text-xs text-[var(--encre-faible)]">{statut}</span>
      </span>
      <span className="chiffres shrink-0 font-semibold">
        {fmt(montant)} {symboleCourt()}
      </span>
    </li>
  );
}

import type { Metadata } from "next";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { FormulaireRepliable } from "@/components/ui/operations";
import { CLASSE_CHAMP, EnTetePage, EtatVide } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { LIBELLE_PRIORITE, type Priorite } from "@/modules/taches/calcul";
import { listerRecurrences } from "@/modules/taches/recurrences";
import { creerRecurrence } from "@/modules/taches/recurrences-actions";
import { FREQUENCES, LIBELLE_FREQUENCE } from "@/modules/taches/recurrences-regles";
import { personnelActif } from "@/modules/taches/requetes";
import { aujourdhuiPour } from "@/modules/reglement/requetes";

import { ListeRecurrences } from "./liste";

export const metadata: Metadata = { title: "Tâches répétées" };

const LIBELLE = "mb-1 block text-xs font-semibold text-[var(--encre-faible)]";

/** Ce qui revient toujours : la paie, les déclarations, les contrôles. Chaque échéance crée sa tâche. */
export default async function PageRecurrentes() {
  const session = await exigerEntreprise();
  if (!(await peut("taches.executer"))) return <AccesRefuse droit="taches.executer" />;
  const attribue = await peut("taches.attribuer");
  const [liste, personnel, aujourdhui] = await Promise.all([
    listerRecurrences(session.organizationId, { userId: session.userId, attribue }),
    attribue ? personnelActif(session.organizationId) : Promise.resolve([]),
    aujourdhuiPour(session.organizationId),
  ]);

  return (
    <>
      <EnTetePage
        titre="Tâches répétées"
        sousTitre="À l'approche de chaque échéance, la tâche se crée d'elle-même dans la liste de la personne"
        actions={
          <FormulaireRepliable libelle="Nouvelle tâche répétée" titre="Nouvelle tâche répétée" action={creerRecurrence}>
            <div className="space-y-3">
              <label className="block">
                <span className={LIBELLE}>Ce qu&apos;il faut faire</span>
                <input name="titre" required minLength={3} maxLength={160} placeholder="Préparer la paie, déclarer la TVA…" className={CLASSE_CHAMP} />
              </label>
              <label className="block">
                <span className={LIBELLE}>Précisions (facultatif)</span>
                <textarea name="description" rows={3} maxLength={4000} className={CLASSE_CHAMP} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className={LIBELLE}>Fréquence</span>
                  <select name="frequence" defaultValue="mois" className={CLASSE_CHAMP}>
                    {FREQUENCES.map((f) => (
                      <option key={f} value={f}>
                        {LIBELLE_FREQUENCE[f]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className={LIBELLE}>Première échéance</span>
                  <input type="date" name="premiereEcheance" required defaultValue={aujourdhui} className={CLASSE_CHAMP} />
                </label>
                <label className="block">
                  <span className={LIBELLE}>Créer la tâche, en jours d&apos;avance</span>
                  <input type="number" name="avanceJours" min={0} max={60} defaultValue={3} className={CLASSE_CHAMP} />
                </label>
                <label className="block">
                  <span className={LIBELLE}>Jusqu&apos;au (facultatif)</span>
                  <input type="date" name="finLe" className={CLASSE_CHAMP} />
                </label>
                <label className="block">
                  <span className={LIBELLE}>Priorité</span>
                  <select name="priorite" defaultValue="normale" className={CLASSE_CHAMP}>
                    {(Object.keys(LIBELLE_PRIORITE) as Priorite[]).map((p) => (
                      <option key={p} value={p}>
                        {LIBELLE_PRIORITE[p]}
                      </option>
                    ))}
                  </select>
                </label>
                {attribue && (
                  <label className="block">
                    <span className={LIBELLE}>Exécutée par</span>
                    <select name="employeId" defaultValue="" className={CLASSE_CHAMP}>
                      <option value="">Moi</option>
                      {personnel
                        .filter((p) => p.userId !== session.userId)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nom} — {p.poste}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </div>
              <p className="text-xs text-[var(--encre-faible)]">La première échéance fixe le jour. Un 31 devient le dernier jour des mois plus courts.</p>
            </div>
          </FormulaireRepliable>
        }
      />
      {liste.length === 0 ? (
        <EtatVide titre="Aucune tâche répétée" message="Paie de fin de mois, déclaration de TVA, inventaire, contrôle des extincteurs : notez-les une fois, elles reviendront seules." />
      ) : (
        <ListeRecurrences liste={liste} />
      )}
    </>
  );
}

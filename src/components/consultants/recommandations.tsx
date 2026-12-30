"use client";

import Link from "next/link";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { Pastille } from "@/components/ui/primitives";
import { ActionsFiche } from "@/components/ui/actions-fiche";
import { fmtDateIso } from "@/lib/format";
import { repondreRecommandation } from "@/modules/consultants/actions";
import { PRIORITES, STATUTS_RECOMMANDATION, enRetard, peutRepondre, type ActeurConsultants } from "@/modules/consultants/regles";
import type { RecommandationVue } from "@/modules/consultants/requetes";

const BOUTON = "h-8 rounded-lg border border-[var(--filet)] px-2.5 text-xs font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";

function Ligne({ r, acteur, aujourdhui, avecCabinet }: { r: RecommandationVue; acteur: ActeurConsultants; aujourdhui: string; avecCabinet?: boolean }) {
  const op = useOperation();
  const ouverte = r.statut === "a_faire";
  const tard = enRetard(r.echeance, ouverte, aujourdhui);
  const appliquer = async () => {
    const mot = await saisir({ titre: "Recommandation appliquée ?", libelle: "Ce qui a été fait (facultatif)", minimum: 0, maximum: 1000, action: "Appliquée" });
    if (mot !== null) op.lancer(() => repondreRecommandation(r.id, "faite", mot));
  };
  const ecarter = async () => {
    const motif = await saisir({ titre: "Écarter cette recommandation ?", libelle: "Pourquoi", minimum: 3, maximum: 1000, action: "Écarter" });
    if (motif) op.lancer(() => repondreRecommandation(r.id, "ecartee", motif));
  };
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <p className={`whitespace-pre-line ${ouverte ? "font-medium" : "text-[var(--encre-douce)]"}`} translate="no">{r.texte}</p>
          <p className="mt-0.5 text-xs text-[var(--encre-faible)]">
            {avecCabinet && (acteur.consulter ? <Link href={`/consultants/${r.cabinetId}`} className="mr-1 font-semibold text-marque-600 hover:underline">{r.cabinet}</Link> : <span className="mr-1 font-semibold">{r.cabinet}</span>)}
            {[r.responsable ? `Confiée à ${r.responsable}` : "Sans responsable", r.echeance && `pour le ${fmtDateIso(r.echeance)}`, r.mission].filter(Boolean).join(" · ")}
          </p>
          {r.reponse && <p className="mt-1 text-sm">« {r.reponse} »</p>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {ouverte && r.priorite === "haute" && <Pastille ton="alerte">{PRIORITES.haute}</Pastille>}
          <Pastille ton={tard ? "danger" : r.statut === "faite" ? "valide" : "neutre"}>{tard ? "En retard" : STATUTS_RECOMMANDATION[r.statut]}</Pastille>
        </div>
        <div className="actions-ligne flex flex-wrap gap-2">
          {ouverte && peutRepondre(acteur, r.responsableUserId, "faite") && (
            <button type="button" disabled={op.enCours} onClick={appliquer} className="h-8 rounded-lg bg-marque-600 px-2.5 text-xs font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
              Appliquée
            </button>
          )}
          {ouverte && acteur.gerer && (
            <button type="button" disabled={op.enCours} onClick={ecarter} className={BOUTON}>
              Écarter
            </button>
          )}
          {!ouverte && acteur.gerer && (
            <button type="button" disabled={op.enCours} onClick={async () => (await confirmer("Rouvrir cette recommandation ?")) && op.lancer(() => repondreRecommandation(r.id, "a_faire", ""))} className={BOUTON}>
              Rouvrir
            </button>
          )}
          {ouverte && acteur.gerer && <ActionsFiche type="recommandation_consultant" id={r.id} libelle={r.texte.slice(0, 60)} peutGerer={false} peutSupprimer />}
        </div>
      </div>
      <Retour resultat={op.resultat} />
    </li>
  );
}

export function ListeRecommandations({ liste, ...reste }: { liste: RecommandationVue[]; acteur: ActeurConsultants; aujourdhui: string; avecCabinet?: boolean }) {
  return (
    <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)]">
      {liste.map((r) => (
        <Ligne key={r.id} r={r} {...reste} />
      ))}
    </ul>
  );
}

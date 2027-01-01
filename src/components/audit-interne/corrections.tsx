"use client";

import Link from "next/link";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { Pastille, type TonPastille } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { repondreCorrection } from "@/modules/audit-interne/actions";
import { LIBELLES_VERIFICATION, controleDe, peutRepondreCorrection, type Verification } from "@/modules/audit-interne/regles";
import type { ActeurAudit, CorrectionVue } from "@/modules/audit-interne/requetes";

import { FormulaireReplanifier, type Membre } from "./formulaires";
import { BOUTON } from "./justification";

const TONS: Record<Verification, TonPastille> = { en_cours: "neutre", en_retard: "danger", resolue: "valide", persiste: "danger", declaree: "valide", abandonnee: "neutre" };

function Ligne({ c, acteur, membres }: { c: CorrectionVue; acteur: ActeurAudit; membres: Membre[] }) {
  const op = useOperation();
  const ouverte = c.statut === "a_faire";
  const faite = async () => {
    const mot = await saisir({ titre: "Correction faite ?", libelle: "Ce qui a été fait (facultatif)", minimum: 0, maximum: 1000, action: "C'est fait" });
    if (mot !== null) op.lancer(() => repondreCorrection(c.id, "faite", mot));
  };
  const abandonner = async () => {
    const motif = await saisir({ titre: "Abandonner cette correction ?", libelle: "Pourquoi", minimum: 3, maximum: 1000, action: "Abandonner" });
    if (motif) op.lancer(() => repondreCorrection(c.id, "abandonnee", motif));
  };
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <p className={`whitespace-pre-line ${ouverte ? "font-medium" : "text-[var(--encre-douce)]"}`} translate="no">{c.texte}</p>
          <p className="mt-0.5 text-xs text-[var(--encre-faible)]">
            {c.titre && (acteur.auditer && c.sujet ? <Link href={controleDe(c.sujet) ? `/audit/controles/${c.sujet}` : "/audit/declarations"} className="mr-1 font-semibold text-marque-600 hover:underline">{c.titre}</Link> : <span className="mr-1 font-semibold">{c.titre}</span>)}
            {[c.numero, c.responsable ? `confiée à ${c.responsable}` : "sans responsable", c.echeance && `avant le ${fmtDateIso(c.echeance)}`].filter(Boolean).join(" · ")}
          </p>
          {c.reponse && <p className="mt-1 text-sm" translate="no">« {c.reponse} »</p>}
        </div>
        <Pastille ton={TONS[c.verification]}>{LIBELLES_VERIFICATION[c.verification]}</Pastille>
        <div className="actions-ligne flex flex-wrap gap-2 print:hidden">
          {ouverte && peutRepondreCorrection(acteur, c.responsableUserId, "faite") && (
            <button type="button" disabled={op.enCours} onClick={faite} className="h-8 rounded-lg bg-marque-600 px-2.5 text-xs font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
              C&apos;est fait
            </button>
          )}
          {ouverte && acteur.auditer && (
            <>
              <FormulaireReplanifier id={c.id} membres={membres} responsable={c.responsableUserId} echeance={c.echeance} />
              <button type="button" disabled={op.enCours} onClick={abandonner} className={BOUTON}>
                Abandonner
              </button>
            </>
          )}
          {!ouverte && acteur.auditer && (
            <button type="button" disabled={op.enCours} onClick={async () => (await confirmer("Rouvrir cette correction ?")) && op.lancer(() => repondreCorrection(c.id, "a_faire", ""))} className={BOUTON}>
              Rouvrir
            </button>
          )}
        </div>
      </div>
      <Retour resultat={op.resultat} />
    </li>
  );
}

export function ListeCorrections({ liste, acteur, membres }: { liste: CorrectionVue[]; acteur: ActeurAudit; membres: Membre[] }) {
  return (
    <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)]">
      {liste.map((c) => (
        <Ligne key={c.id} c={c} acteur={acteur} membres={membres} />
      ))}
    </ul>
  );
}

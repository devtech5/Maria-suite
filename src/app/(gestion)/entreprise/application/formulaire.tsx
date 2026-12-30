"use client";

import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { MENTION_MAX } from "@/lib/parametres";
import { modifierApplication } from "@/lib/reglages-actions";

interface Saisie {
  application: string;
  nomCourt: string;
  direction: string;
  organe: string;
  prefixeMatricule: string;
  domaines: string;
  mention: string;
}

const TITRES = ["la Présidente", "le Président", "la Directrice générale", "le Directeur général", "la Gérante", "le Gérant", "la Direction"];

export function FormulaireApplication({ initial, embleme, annee }: { initial: Saisie; embleme: string; annee: number }) {
  const op = useOperation();
  const [v, setV] = useState(initial);
  const champ = (cle: keyof Saisie) => ({
    value: v[cle],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const valeur = e.target.value;
      setV((p) => ({ ...p, [cle]: valeur }));
    },
    className: CLASSE_CHAMP,
  });
  const domaine = v.domaines.split(",")[0]?.trim().replace(/^@/, "") || "entreprise.com";
  const titres = TITRES.includes(v.direction) ? TITRES : [v.direction, ...TITRES];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          op.lancer(() => modifierApplication({ ...v, domaines: v.domaines.split(/[\s,;]+/).filter(Boolean) }));
        }}
        className="space-y-5 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 sm:p-6"
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <Champ libelle="Nom de l'application" precision="Sur l'écran de connexion, l'onglet et l'icône du téléphone.">
            <input required maxLength={40} {...champ("application")} />
          </Champ>
          <Champ libelle="Nom court de l'entreprise" precision="En haut du menu, à côté du logo.">
            <input required maxLength={24} {...champ("nomCourt")} />
          </Champ>
          <Champ libelle="Titre du dirigeant" precision="Pour l'agenda et le suivi de la direction.">
            <select {...champ("direction")}>
              {titres.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Champ>
          <Champ libelle="Début des matricules" precision="Les matricules déjà donnés ne changent pas.">
            <input required maxLength={6} {...champ("prefixeMatricule")} />
          </Champ>
        </div>
        <Champ libelle="Au-dessus du dirigeant" precision="En tête de l'organigramme. Vide : le dirigeant est au sommet.">
          <input maxLength={60} placeholder="Assemblée des associés" {...champ("organe")} />
        </Champ>
        <Champ libelle="Adresses qui peuvent se connecter" precision="La partie après le @. Plusieurs domaines : séparez-les par une virgule. Gmail et les autres messageries ouvertes à tous sont refusées.">
          <input required autoCapitalize="none" spellCheck={false} placeholder="entreprise.com, entreprise.ci" {...champ("domaines")} />
        </Champ>
        <Champ libelle="Mention en bas des écrans" precision="Vide : aucune mention.">
          <input maxLength={MENTION_MAX} {...champ("mention")} />
        </Champ>
        <Retour resultat={op.resultat} />
        <button type="submit" disabled={op.enCours} className="h-cible w-full rounded-lg bg-marque-600 px-5 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto">
          {op.enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
      </form>

      <section aria-label="Aperçu" className="space-y-4 self-start rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 sm:p-6">
        <h2 className="text-sm font-semibold">Ce que verra l&apos;équipe</h2>
        <div className="rounded-xl bg-nuit p-4">
          <div className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- logo servi par la base ou SVG en ligne */}
            <img src={embleme} alt="" className="size-9 shrink-0 object-contain" />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[13px] font-bold tracking-[0.12em] text-nuit">{v.nomCourt || "Nom court"}</span>
              <span className="mt-0.5 block truncate text-[10px] font-semibold uppercase tracking-[0.2em] text-[#5b6b7c]">{v.application || "Application"}</span>
            </span>
          </div>
        </div>
        <dl className="space-y-2.5 text-sm">
          <Ligne nom="Adresse d'un collaborateur" valeur={`prenom.nom@${domaine}`} />
          <Ligne nom="Prochain matricule" valeur={`${v.prefixeMatricule.toUpperCase() || "…"}-${String(annee).slice(2)}01-001`} />
          <Ligne nom="Menu Planning" valeur={`Agenda ${v.direction.startsWith("le ") ? `du ${v.direction.slice(3)}` : `de ${v.direction}`}`} />
        </dl>
      </section>
    </div>
  );
}

function Ligne({ nom, valeur }: { nom: string; valeur: string }) {
  return (
    <div>
      <dt className="text-xs text-[var(--encre-faible)]">{nom}</dt>
      <dd className="break-words font-medium">{valeur}</dd>
    </div>
  );
}

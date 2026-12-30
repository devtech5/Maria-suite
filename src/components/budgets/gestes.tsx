"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, CLASSE_CHAMP_COMPACT } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { clavierMontant, montantSaisi } from "@/lib/saisie-montant";
import { agirSurBudget, creerBudget, enregistrerBudget, rattacherDepense, supprimerBudget } from "@/modules/budgets/actions";
import { LIGNES_MAX, MOTIF_OBLIGATOIRE, ORDRE_POSTES_BUDGET, POSTES_BUDGET, type ActionBudget, type LigneBudget } from "@/modules/budgets/regles";

const BOUTON = "h-cible rounded-lg px-3.5 text-sm font-semibold disabled:opacity-50";
const PLEIN = `${BOUTON} bg-marque-600 text-white hover:bg-marque-700`;
const BORDE = `${BOUTON} border border-[var(--filet)] hover:bg-[var(--surface-creuse)]`;

/** Ouvre le budget d'un département pour l'exercice, puis mène à sa saisie. */
export function PreparerBudget({ departements, exercice }: { departements: { id: string; libelle: string }[]; exercice: number }) {
  const op = useOperation();
  const routeur = useRouter();
  const [choix, setChoix] = useState(departements[0]?.id ?? "");
  // Le département choisi vient peut-être de recevoir son budget : on retombe sur le premier qui reste.
  const service = departements.some((d) => d.id === choix) ? choix : (departements[0]?.id ?? "");
  if (departements.length === 0) return null;
  return (
    <div className="flex flex-col items-end">
      <div className="flex flex-wrap justify-end gap-2">
        {departements.length > 1 && (
          <select aria-label="Département" value={service} onChange={(e) => setChoix(e.target.value)} className={CLASSE_CHAMP_COMPACT}>
            {departements.map((d) => (
              <option key={d.id} value={d.id}>
                {d.libelle}
              </option>
            ))}
          </select>
        )}
        <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => creerBudget(service, exercice), (r) => r.ok && r.id && routeur.push(`/budgets/${r.id}`))} className={PLEIN}>
          Préparer le budget {exercice}
        </button>
      </div>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </div>
  );
}

interface LigneSaisie {
  cle: number;
  poste: string;
  libelle: string;
  montant: string;
  justification: string;
}

/** Saisie des lignes, total au fil de la frappe. Soumettre enregistre d'abord ce qui est à l'écran. */
export function EditeurBudget({ id, version, lignes, note, supprimable }: { id: string; version: number; lignes: LigneBudget[]; note: string | null; supprimable: boolean }) {
  const op = useOperation();
  const routeur = useRouter();
  const [suivante, setSuivante] = useState(lignes.length + 1);
  const [saisie, setSaisie] = useState<LigneSaisie[]>(() =>
    lignes.length > 0
      ? lignes.map((l, i) => ({ cle: i, poste: l.poste, libelle: l.libelle, montant: fmt(l.montant), justification: l.justification ?? "" }))
      : [{ cle: 0, poste: ORDRE_POSTES_BUDGET[0], libelle: "", montant: "", justification: "" }],
  );
  const [mot, setMot] = useState(note ?? "");
  const total = saisie.reduce((s, l) => s + (montantSaisi(l.montant) || 0), 0);
  const changer = (cle: number, champ: Partial<LigneSaisie>) => setSaisie((s) => s.map((l) => (l.cle === cle ? { ...l, ...champ } : l)));
  const enregistrer = () =>
    enregistrerBudget(
      id,
      version,
      saisie
        .filter((l) => l.libelle.trim() || l.montant.trim() || l.justification.trim())
        .map((l) => ({ poste: l.poste, libelle: l.libelle, montant: montantSaisi(l.montant), justification: l.justification })),
      mot,
    );

  return (
    <section className="mb-6 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm print:hidden">
      <ul className="divide-y divide-[var(--filet)]">
        {saisie.map((l, i) => (
          <li key={l.cle} className="grid gap-2 p-3 sm:grid-cols-[14rem_1fr_10rem_auto]">
            <select aria-label={`Poste, ligne ${i + 1}`} value={l.poste} onChange={(e) => changer(l.cle, { poste: e.target.value })} className={CLASSE_CHAMP}>
              {ORDRE_POSTES_BUDGET.map((p) => (
                <option key={p} value={p}>
                  {POSTES_BUDGET[p]}
                </option>
              ))}
            </select>
            <input aria-label={`Dépense prévue, ligne ${i + 1}`} value={l.libelle} maxLength={160} placeholder="Dépense prévue" onChange={(e) => changer(l.cle, { libelle: e.target.value })} className={CLASSE_CHAMP} />
            <input
              aria-label={`Montant annuel, ligne ${i + 1}`}
              value={l.montant}
              inputMode={clavierMontant()}
              placeholder="Montant annuel"
              onChange={(e) => changer(l.cle, { montant: e.target.value })}
              className={`${CLASSE_CHAMP} chiffres text-right`}
            />
            <button type="button" onClick={() => setSaisie((s) => s.filter((x) => x.cle !== l.cle))} aria-label={`Retirer la ligne ${i + 1}`} className={BORDE}>
              Retirer
            </button>
            <input
              aria-label={`Justification, ligne ${i + 1}`}
              value={l.justification}
              maxLength={500}
              placeholder="Pourquoi cette dépense (facultatif)"
              onChange={(e) => changer(l.cle, { justification: e.target.value })}
              className={`${CLASSE_CHAMP} sm:col-span-3`}
            />
          </li>
        ))}
      </ul>
      <div className="border-t border-[var(--filet)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={saisie.length >= LIGNES_MAX}
            onClick={() => {
              setSaisie((s) => [...s, { cle: suivante, poste: s.at(-1)?.poste ?? ORDRE_POSTES_BUDGET[0], libelle: "", montant: "", justification: "" }]);
              setSuivante((n) => n + 1);
            }}
            className={BORDE}
          >
            Ajouter une ligne
          </button>
          <p className="text-sm">
            Total de l&apos;année <strong className="chiffres ml-2 text-lg">{fmt(total)} {symboleCourt()}</strong>
          </p>
        </div>
        <label className="mt-3 block">
          <span className="mb-1.5 block text-sm font-medium">Note à la direction</span>
          <textarea value={mot} maxLength={2000} rows={3} onChange={(e) => setMot(e.target.value)} className="w-full rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-3.5 py-2.5 text-sm outline-none focus:border-marque-500" />
        </label>
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          {supprimable && (
            <button
              type="button"
              disabled={op.enCours}
              onClick={async () => {
                if (await confirmer("Supprimer ce brouillon ?")) op.lancer(() => supprimerBudget(id, version), () => routeur.push("/budgets"));
              }}
              className={`${BORDE} text-danger-600`}
            >
              Supprimer
            </button>
          )}
          <button type="button" disabled={op.enCours} onClick={() => op.lancer(enregistrer)} className={BORDE}>
            Enregistrer
          </button>
          <button
            type="button"
            disabled={op.enCours}
            onClick={async () => {
              if (!(await confirmer(`Soumettre ce budget de ${fmt(total)} ${symboleCourt()} ?`, { detail: "La direction l'examine d'abord, puis la comptabilité. Vous ne pourrez plus le modifier, sauf s'il vous est renvoyé.", action: "Soumettre" }))) return;
              op.lancer(async () => {
                const r = await enregistrer();
                if (!r.ok || r.version === undefined) return r;
                const suite = await agirSurBudget(id, r.version, "soumettre", null);
                // Les lignes sont enregistrées : l'écran doit prendre la nouvelle version, même si l'envoi est refusé.
                if (!suite.ok) routeur.refresh();
                return suite;
              });
            }}
            className={PLEIN}
          >
            {op.enCours ? "Envoi…" : "Soumettre à la direction"}
          </button>
        </div>
        <Retour resultat={op.resultat} />
      </div>
    </section>
  );
}

const LIBELLE_ACTION: Record<Exclude<ActionBudget, "soumettre">, string> = {
  valider_direction: "Valider pour la direction",
  valider_comptabilite: "Valider pour la comptabilité",
  renvoyer: "Renvoyer pour correction",
  rejeter: "Rejeter",
  rouvrir: "Rouvrir pour révision",
};

/** Les décisions ouvertes à cette étape. Renvoyer, rejeter et rouvrir demandent un motif. */
export function DecisionsBudget({ id, version, actions, total }: { id: string; version: number; actions: ActionBudget[]; total: number }) {
  const op = useOperation();
  const decisions = actions.filter((a) => a !== "soumettre");
  if (decisions.length === 0) return null;
  return (
    <div className="mb-6 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm print:hidden">
      <div className="flex flex-wrap gap-2">
        {decisions.map((action) => (
          <button
            key={action}
            type="button"
            disabled={op.enCours}
            onClick={async () => {
              const motive = MOTIF_OBLIGATOIRE.has(action);
              const mot = await saisir({
                titre: `${LIBELLE_ACTION[action]} ?`,
                detail: `Budget de ${fmt(total)} ${symboleCourt()}.${motive ? " Le département lira votre motif." : ""}`,
                libelle: motive ? "Motif" : "Observation (facultatif)",
                minimum: motive ? 3 : 0,
                maximum: 1000,
                action: LIBELLE_ACTION[action],
              });
              if (mot !== null) op.lancer(() => agirSurBudget(id, version, action, mot));
            }}
            className={action.startsWith("valider") ? PLEIN : action === "rejeter" ? `${BORDE} text-danger-600` : BORDE}
          >
            {LIBELLE_ACTION[action]}
          </button>
        ))}
      </div>
      <Retour resultat={op.resultat} />
    </div>
  );
}

const CLASSE_SELECT = "h-9 w-full rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-2 text-xs sm:w-60";

/** Département et poste d'une dépense ; chaque choix s'enregistre aussitôt. */
export function RattacherDepense({
  source,
  sourceId,
  exercice,
  serviceId,
  poste,
  corrigee,
  departements,
}: {
  source: string;
  sourceId: string;
  exercice: number;
  serviceId: string | null;
  poste: string;
  corrigee: boolean;
  departements: { id: string; libelle: string }[];
}) {
  const op = useOperation();
  // « attente » n'est pas « hors budget » : la première attend un choix, le second en est un.
  const [service, setService] = useState(serviceId ?? (corrigee ? "" : "attente"));
  const [nature, setNature] = useState(poste);
  const envoyer = (s: string, p: string) => op.lancer(() => rattacherDepense(source, sourceId, exercice, s, p));
  return (
    <span className="flex flex-col gap-1.5">
      <select
        aria-label="Département"
        value={service}
        disabled={op.enCours}
        onChange={(e) => {
          setService(e.target.value);
          envoyer(e.target.value, nature);
        }}
        className={CLASSE_SELECT}
      >
        {service === "attente" && (
          <option value="attente" disabled>
            À rattacher
          </option>
        )}
        <option value="">Hors budget</option>
        {departements.map((d) => (
          <option key={d.id} value={d.id}>
            {d.libelle}
          </option>
        ))}
      </select>
      <select
        aria-label="Poste"
        value={nature}
        disabled={op.enCours}
        onChange={(e) => {
          setNature(e.target.value);
          if (service !== "attente") envoyer(service, e.target.value);
        }}
        className={CLASSE_SELECT}
      >
        {ORDRE_POSTES_BUDGET.map((p) => (
          <option key={p} value={p}>
            {POSTES_BUDGET[p]}
          </option>
        ))}
      </select>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </span>
  );
}

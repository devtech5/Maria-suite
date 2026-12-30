"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { confirmer } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie, montantSaisi } from "@/lib/saisie-montant";
import { agirSurOrdre, enregistrerOrdre, supprimerOrdre } from "@/modules/ordres-mission/actions";
import { FRAIS_MAX, MISSIONNAIRES_MAX, TRANSPORTS, montantsOrdre, type SaisieOrdre, type Transport } from "@/modules/ordres-mission/regles";

const BOUTON = "h-cible rounded-lg px-3.5 text-sm font-semibold disabled:opacity-50";
const PLEIN = `${BOUTON} bg-marque-600 text-white hover:bg-marque-700`;
const BORDE = `${BOUTON} border border-[var(--filet)] hover:bg-[var(--surface-creuse)]`;
const ZONE = "w-full rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-3.5 py-2.5 text-sm outline-none focus:border-marque-500";

/**
 * Saisie d'un ordre de mission, montants au fil de la frappe. « emettre » : le
 * département prépare et soumet, l'envoi enregistre d'abord ce qui est à
 * l'écran. « corriger » : le réviseur rectifie, puis revient décider.
 */
export function EditeurOrdre({
  id,
  version,
  departements,
  serviceId,
  choix,
  initial,
  mode,
  supprimable,
}: {
  id: string | null;
  version: number;
  departements: { id: string; libelle: string }[];
  serviceId: string;
  choix: { collaborateurs: { id: string; nom: string; poste: string }[]; bareme: { id: string; libelle: string; montant: number }[] };
  initial: SaisieOrdre;
  mode: "emettre" | "corriger";
  supprimable: boolean;
}) {
  const op = useOperation();
  const routeur = useRouter();
  const [service, setService] = useState(serviceId);
  const [s, setS] = useState(initial);
  const [frais, setFrais] = useState(() => initial.frais.map((f, cle) => ({ cle, libelle: f.libelle, montant: montantEnSaisie(f.montant) })));
  const [suivante, setSuivante] = useState(initial.frais.length);
  const poser = (champs: Partial<SaisieOrdre>) => setS((avant) => ({ ...avant, ...champs }));

  const ligne = choix.bareme.find((b) => b.id === s.baremeId);
  const datesBonnes = s.depart !== "" && s.retour >= s.depart;
  const m = datesBonnes
    ? montantsOrdre({ depart: s.depart, retour: s.retour, montantJournalier: ligne?.montant ?? null, missionnaires: s.missionnaires.length, frais: frais.map((f) => ({ libelle: f.libelle, montant: montantSaisi(f.montant) || 0 })) })
    : null;
  const parId = new Map(choix.collaborateurs.map((c) => [c.id, c]));

  const enregistrer = () =>
    enregistrerOrdre(id, version, service, {
      ...s,
      frais: frais.filter((f) => f.libelle.trim() || f.montant.trim()).map((f) => ({ libelle: f.libelle, montant: montantSaisi(f.montant) })),
    });

  async function soumettre() {
    if (!(await confirmer("Soumettre cet ordre de mission ?", { detail: "L'assistant(e) ou la direction le révise, puis la direction le valide. Vous ne pourrez plus le modifier, sauf s'il vous est renvoyé.", action: "Soumettre" }))) return;
    op.lancer(async () => {
      const r = await enregistrer();
      if (!r.ok || !r.id || r.version === undefined) return r;
      const suite = await agirSurOrdre(r.id, r.version, "soumettre", null);
      // La saisie est enregistrée : l'écran prend la nouvelle version, même si l'envoi est refusé.
      if (id === null) routeur.push(`/ordres-mission/${r.id}`);
      else if (!suite.ok) routeur.refresh();
      return suite;
    });
  }

  return (
    <section className="space-y-6 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm sm:p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {id === null && departements.length > 1 && (
          <Champ libelle="Département">
            <select value={service} onChange={(e) => setService(e.target.value)} className={CLASSE_CHAMP}>
              {departements.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.libelle}
                </option>
              ))}
            </select>
          </Champ>
        )}
        <Champ libelle="Destination" precision="Ville, site ou chantier.">
          <input value={s.destination} maxLength={200} onChange={(e) => poser({ destination: e.target.value })} className={CLASSE_CHAMP} />
        </Champ>
        <div className="sm:col-span-2">
          <Champ libelle="Objet de la mission">
            <input value={s.objet} maxLength={300} onChange={(e) => poser({ objet: e.target.value })} className={CLASSE_CHAMP} />
          </Champ>
        </div>
        <Champ libelle="Départ">
          <input type="date" value={s.depart} onChange={(e) => poser({ depart: e.target.value, ...(s.retour < e.target.value ? { retour: e.target.value } : {}) })} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Retour">
          <input type="date" value={s.retour} min={s.depart} onChange={(e) => poser({ retour: e.target.value })} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Transport">
          <select value={s.transport} onChange={(e) => poser({ transport: e.target.value as Transport })} className={CLASSE_CHAMP}>
            {Object.entries(TRANSPORTS).map(([cle, libelle]) => (
              <option key={cle} value={cle}>
                {libelle}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Précision sur le transport" precision="Immatriculation, chauffeur, compagnie. Facultatif.">
          <input value={s.transportPrecision ?? ""} maxLength={160} onChange={(e) => poser({ transportPrecision: e.target.value })} className={CLASSE_CHAMP} />
        </Champ>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Missionnaires</legend>
        {s.missionnaires.length > 0 && (
          <ul className="mb-2 divide-y divide-[var(--filet)] rounded-lg border border-[var(--filet)]">
            {s.missionnaires.map((f, i) => (
              <li key={f} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span translate="no">{parId.get(f)?.nom}</span>
                  <span className="block text-xs text-[var(--encre-faible)]">{i === 0 ? "Chef de mission" : parId.get(f)?.poste}</span>
                </span>
                <button type="button" onClick={() => poser({ missionnaires: s.missionnaires.filter((x) => x !== f) })} aria-label={`Retirer ${parId.get(f)?.nom}`} className="text-xs font-semibold text-danger-600 hover:underline">
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        )}
        <select
          aria-label="Ajouter un missionnaire"
          value=""
          disabled={s.missionnaires.length >= MISSIONNAIRES_MAX}
          onChange={(e) => e.target.value && poser({ missionnaires: [...s.missionnaires, e.target.value] })}
          className={CLASSE_CHAMP}
        >
          <option value="">{s.missionnaires.length === 0 ? "Choisir le chef de mission" : "Ajouter un missionnaire"}</option>
          {choix.collaborateurs
            .filter((c) => !s.missionnaires.includes(c.id))
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom} — {c.poste}
              </option>
            ))}
        </select>
        <p className="mt-1 text-xs text-[var(--encre-faible)]">Le premier est le chef de mission : c&apos;est à lui que les frais sont remis.</p>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Hébergement" precision="Facultatif.">
          <input value={s.hebergement ?? ""} maxLength={300} onChange={(e) => poser({ hebergement: e.target.value })} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Perdiem" precision={choix.bareme.length === 0 ? "Le barème est vide : la comptabilité le remplit dans Finance › Perdiem." : "Par jour et par missionnaire, départ et retour compris."}>
          <select value={s.baremeId ?? ""} onChange={(e) => poser({ baremeId: e.target.value || null })} className={CLASSE_CHAMP}>
            <option value="">Sans perdiem</option>
            {choix.bareme.map((b) => (
              <option key={b.id} value={b.id}>
                {b.libelle} — {fmt(b.montant)} {symboleCourt()} / jour
              </option>
            ))}
          </select>
        </Champ>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Frais de mission</legend>
        <ul className="space-y-2">
          {frais.map((f, i) => (
            <li key={f.cle} className="grid gap-2 sm:grid-cols-[1fr_11rem_auto]">
              <input aria-label={`Frais, ligne ${i + 1}`} placeholder="Carburant, péage, hôtel…" value={f.libelle} maxLength={160} onChange={(e) => setFrais((l) => l.map((x) => (x.cle === f.cle ? { ...x, libelle: e.target.value } : x)))} className={CLASSE_CHAMP} />
              <input aria-label={`Montant des frais, ligne ${i + 1}`} placeholder="Montant" inputMode={clavierMontant()} value={f.montant} onChange={(e) => setFrais((l) => l.map((x) => (x.cle === f.cle ? { ...x, montant: e.target.value } : x)))} className={`${CLASSE_CHAMP} chiffres text-right`} />
              <button type="button" onClick={() => setFrais((l) => l.filter((x) => x.cle !== f.cle))} aria-label={`Retirer la ligne ${i + 1}`} className={BORDE}>
                Retirer
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          disabled={frais.length >= FRAIS_MAX}
          onClick={() => {
            setFrais((l) => [...l, { cle: suivante, libelle: "", montant: "" }]);
            setSuivante((n) => n + 1);
          }}
          className={`${BORDE} ${frais.length > 0 ? "mt-2" : ""}`}
        >
          Ajouter des frais
        </button>
      </fieldset>

      <Champ libelle="Instructions" precision="Facultatif. Imprimées sur l'ordre de mission.">
        <textarea rows={3} value={s.instructions ?? ""} maxLength={2000} onChange={(e) => poser({ instructions: e.target.value })} className={ZONE} />
      </Champ>

      <div className="border-t border-[var(--filet)] pt-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="text-sm">
            {m && m.totalPerdiem > 0 && (
              <span className="chiffres block text-xs text-[var(--encre-faible)]">
                Perdiem : {fmt(ligne!.montant)} × {m.jours} j × {s.missionnaires.length} pers. = {fmt(m.totalPerdiem)} {symboleCourt()}
              </span>
            )}
            Total <strong className="chiffres ml-1 text-lg">{m ? `${fmt(m.total)} ${symboleCourt()}` : "—"}</strong>
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            {supprimable && id && (
              <button
                type="button"
                disabled={op.enCours}
                onClick={async () => {
                  if (await confirmer("Supprimer ce brouillon ?")) op.lancer(() => supprimerOrdre(id, version), () => routeur.push("/ordres-mission"));
                }}
                className={`${BORDE} text-danger-600`}
              >
                Supprimer
              </button>
            )}
            {mode === "corriger" ? (
              <>
                <button type="button" onClick={() => routeur.push(`/ordres-mission/${id}`)} className={BORDE}>
                  Annuler
                </button>
                <button type="button" disabled={op.enCours} onClick={() => op.lancer(enregistrer, () => routeur.push(`/ordres-mission/${id}`))} className={PLEIN}>
                  Enregistrer la correction
                </button>
              </>
            ) : (
              <>
                <button type="button" disabled={op.enCours} onClick={() => op.lancer(enregistrer, (r) => id === null && r.ok && r.id && routeur.push(`/ordres-mission/${r.id}`))} className={BORDE}>
                  Enregistrer
                </button>
                <button type="button" disabled={op.enCours} onClick={soumettre} className={PLEIN}>
                  {op.enCours ? "Envoi…" : "Soumettre"}
                </button>
              </>
            )}
          </div>
        </div>
        <Retour resultat={op.resultat} />
      </div>
    </section>
  );
}

"use client";

import { useRef, useState } from "react";

import { FormulaireRepliable } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { envoyerBesoins } from "@/modules/besoins/actions";
import { DESIGNATION_MAX, LIGNES_MAX, MOTIF_MAX, QUANTITE_MAX, URGENCES } from "@/modules/besoins/regles";
import type { DepartementChoix } from "@/modules/besoins/requetes";

interface Ligne {
  cle: number;
  serviceId: string;
  designation: string;
  quantite: string;
  urgence: string;
  motif: string;
}

const vide = (cle: number): Ligne => ({ cle, serviceId: "", designation: "", quantite: "1", urgence: "normale", motif: "" });

export function FormulaireBesoins({ departements }: { departements: DepartementChoix[] }) {
  return (
    <FormulaireRepliable libelle="Exprimer un besoin" titre="Expression de besoins" action={envoyerBesoins} presentation="ample" valider="Envoyer">
      <Champs departements={departements} />
    </FormulaireRepliable>
  );
}

/** Une ligne par besoin, chacune avec son département ; elles partent dans un champ caché `lignes`, en JSON. */
function Champs({ departements }: { departements: DepartementChoix[] }) {
  const prochaine = useRef(1);
  const [lignes, setLignes] = useState<Ligne[]>([vide(0)]);
  const modifier = (cle: number, champ: Exclude<keyof Ligne, "cle">, valeur: string) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, [champ]: valeur } : l)));
  const sollicites = departements.filter((d) => lignes.some((l) => l.serviceId === d.id));

  return (
    <div className="space-y-4">
      <input type="hidden" name="lignes" value={JSON.stringify(lignes)} />
      <Champ libelle="Objet de la demande">
        <input name="objet" required minLength={2} maxLength={200} placeholder="Équipement du poste d'architecte" className={CLASSE_CHAMP} />
      </Champ>
      {lignes.map((l, i) => (
        <fieldset key={l.cle} className="rounded-xl border border-[var(--filet)] p-3">
          <legend className="px-1 text-sm font-bold">Besoin {i + 1}</legend>
          <div className="grid gap-3 sm:grid-cols-[1fr_6rem_8rem]">
            <Champ libelle="Ce qu'il vous faut">
              <input required value={l.designation} onChange={(e) => modifier(l.cle, "designation", e.target.value)} maxLength={DESIGNATION_MAX} placeholder="Disque dur externe 2 To" className={CLASSE_CHAMP} />
            </Champ>
            <Champ libelle="Quantité">
              <input required type="number" min={1} max={QUANTITE_MAX} step={1} value={l.quantite} onChange={(e) => modifier(l.cle, "quantite", e.target.value)} className={`${CLASSE_CHAMP} chiffres`} />
            </Champ>
            <Champ libelle="Urgence">
              <select value={l.urgence} onChange={(e) => modifier(l.cle, "urgence", e.target.value)} className={CLASSE_CHAMP}>
                {Object.entries(URGENCES).map(([cle, libelle]) => (
                  <option key={cle} value={cle}>
                    {libelle}
                  </option>
                ))}
              </select>
            </Champ>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Champ libelle="Département concerné" precision={departements.find((d) => d.id === l.serviceId)?.sansCompte ? "Personne n'y a encore de compte : la direction recevra ce besoin." : undefined}>
              <select required value={l.serviceId} onChange={(e) => modifier(l.cle, "serviceId", e.target.value)} className={CLASSE_CHAMP}>
                <option value="" disabled>
                  — Choisir —
                </option>
                {departements.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.libelle}
                  </option>
                ))}
              </select>
            </Champ>
            <Champ libelle="Pourquoi (facultatif)">
              <input value={l.motif} onChange={(e) => modifier(l.cle, "motif", e.target.value)} maxLength={MOTIF_MAX} placeholder="Sauvegarde des plans 3D" className={CLASSE_CHAMP} />
            </Champ>
          </div>
          {lignes.length > 1 && (
            <div className="mt-2 text-right">
              <button type="button" onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))} className="text-sm font-semibold text-danger-600 hover:underline">
                Retirer ce besoin
              </button>
            </div>
          )}
        </fieldset>
      ))}
      {lignes.length < LIGNES_MAX && (
        <button
          type="button"
          onClick={() => {
            const cle = prochaine.current++;
            setLignes((ls) => [...ls, vide(cle)]);
          }}
          className="text-sm font-semibold text-marque-600 hover:underline"
        >
          + Ajouter un besoin
        </button>
      )}
      {sollicites.length > 0 && (
        <p className="rounded-xl bg-[var(--surface-creuse)] px-3 py-2.5 text-sm" aria-live="polite">
          Ce formulaire partira à : <strong>{sollicites.map((d) => d.libelle).join(", ")}</strong>
        </p>
      )}
    </div>
  );
}

"use client";

import { useState, type ReactNode } from "react";

import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import type { FicheJournal } from "@/modules/projets/journal-fiche";
import { afficherQuantite, type ModeleFiche } from "@/modules/projets/journal-regles";

/** Un poste du DQE proposé dans « Travaux exécutés » : sa désignation remplit l'unité et la quantité prévue. */
export interface OuvrageChantier {
  designation: string;
  unite: string;
  prevue: number;
}

/** Une ligne en saisie : ses champs tels que tapés, et `cle`, qui la suit quand on en retire une autre. */
type Ligne = Record<string, string>;
const CLASSE_ZONE = `${CLASSE_CHAMP} min-h-20 py-2`;
const quantite = (v: number | null) => (v === null ? "" : afficherQuantite(v));

const lignesDe = (valeurs: Record<string, string>[], vide: Record<string, string>): Ligne[] =>
  (valeurs.length ? valeurs : [vide]).map((v, cle) => ({ ...v, cle: String(cle) }));

/** L'état de la fiche en saisie, et le JSON que le formulaire envoie (champ caché `fiche`). */
export function useFiche(fiche: FicheJournal) {
  const [textes, setTextes] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(fiche).flatMap(([c, v]) => (Array.isArray(v) ? [] : [[c, v ?? ""]]))),
  );
  const [personnel, setPersonnel] = useState(() =>
    lignesDe(
      fiche.personnel.map((l) => ({ fonction: l.fonction, hommes: l.hommes ? String(l.hommes) : "", femmes: l.femmes ? String(l.femmes) : "", observation: l.observation ?? "" })),
      VIDES.personnel,
    ),
  );
  const [equipements, setEquipements] = useState(() =>
    lignesDe(
      fiche.equipements.map((l) => ({ designation: l.designation, stock: quantite(l.stock), approvisionnee: quantite(l.approvisionnee), affectation: l.affectation ?? "", observation: l.observation ?? "" })),
      VIDES.equipements,
    ),
  );
  const [travaux, setTravaux] = useState(() =>
    lignesDe(
      fiche.travaux.map((l) => ({ designation: l.designation, unite: l.unite ?? "", prevue: quantite(l.prevue), executee: l.executee ? afficherQuantite(l.executee) : "" })),
      VIDES.travaux,
    ),
  );
  return {
    json: JSON.stringify({ ...textes, personnel, equipements, travaux }),
    textes,
    poser: (c: string, v: string) => setTextes((t) => ({ ...t, [c]: v })),
    personnel,
    setPersonnel,
    equipements,
    setEquipements,
    travaux,
    setTravaux,
  };
}
export type EtatFiche = ReturnType<typeof useFiche>;

const VIDES = {
  personnel: { fonction: "", hommes: "", femmes: "", observation: "" },
  equipements: { designation: "", stock: "", approvisionnee: "", affectation: "", observation: "" },
  travaux: { designation: "", unite: "", prevue: "", executee: "" },
};

interface Colonne {
  cle: string;
  libelle: string;
  largeur: string;
  exemple?: string;
  nombre?: "numeric" | "decimal";
  liste?: string;
}

/** Tableau à lignes ajoutables : des colonnes sur ordinateur, des champs nommés empilés sur téléphone. */
function TableauSaisie({ titre, aide, colonnes, lignes, changer, vide, ajouter }: { titre: string; aide?: string; colonnes: Colonne[]; lignes: Ligne[]; changer: (l: Ligne[]) => void; vide: Record<string, string>; ajouter: string }) {
  const grille = { ["--colonnes" as string]: `${colonnes.map((c) => c.largeur).join(" ")} 2.5rem` };
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-semibold">{titre}</legend>
      {aide && <p className="mb-2 text-xs text-[var(--encre-faible)]">{aide}</p>}
      <div className="space-y-2" style={grille}>
        <div aria-hidden className="hidden gap-2 text-xs font-semibold text-[var(--encre-faible)] lg:grid lg:grid-cols-[var(--colonnes)]">
          {colonnes.map((c) => (
            <span key={c.cle}>{c.libelle}</span>
          ))}
        </div>
        {lignes.map((l) => (
          <div key={l.cle} className="grid grid-cols-2 gap-2 border-b border-[var(--filet)] pb-3 lg:grid-cols-[var(--colonnes)] lg:border-0 lg:pb-0">
            {colonnes.map((c, i) => (
              <label key={c.cle} className={i === 0 || !c.nombre ? "col-span-2 lg:col-span-1" : ""}>
                <span className="mb-1 block text-xs text-[var(--encre-faible)] lg:sr-only">{c.libelle}</span>
                <input
                  value={l[c.cle]}
                  onChange={(e) => changer(lignes.map((x) => (x.cle === l.cle ? { ...x, [c.cle]: e.target.value } : x)))}
                  placeholder={c.exemple}
                  inputMode={c.nombre}
                  list={c.liste}
                  className={`${CLASSE_CHAMP} ${c.nombre ? "chiffres" : ""}`}
                />
              </label>
            ))}
            <button type="button" onClick={() => changer(lignes.filter((x) => x.cle !== l.cle))} className="h-cible col-span-2 px-2 text-sm text-[var(--encre-faible)] hover:text-danger-600 lg:col-span-1" aria-label={`Retirer la ligne ${l[colonnes[0].cle]}`}>
              ✕
            </button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => changer([...lignes, { ...vide, cle: String(Math.max(-1, ...lignes.map((x) => Number(x.cle))) + 1) }])} className="mt-2 text-sm font-semibold text-marque-600 hover:underline">
        + {ajouter}
      </button>
    </fieldset>
  );
}

function Texte({ etat, champ, libelle, precision, exemple }: { etat: EtatFiche; champ: string; libelle: string; precision?: string; exemple?: string }) {
  return (
    <Champ libelle={libelle} precision={precision}>
      <input value={etat.textes[champ]} onChange={(e) => etat.poser(champ, e.target.value)} maxLength={160} placeholder={exemple} className={CLASSE_CHAMP} />
    </Champ>
  );
}

export function ZoneFiche({ etat, champ, libelle, precision }: { etat: EtatFiche; champ: string; libelle: string; precision?: string }) {
  return (
    <Champ libelle={libelle} precision={precision}>
      <textarea value={etat.textes[champ]} onChange={(e) => etat.poser(champ, e.target.value)} rows={2} maxLength={2000} className={CLASSE_ZONE} />
    </Champ>
  );
}

/** L'en-tête de chaque modèle papier : le bailleur sur la fiche de suivi, le centre d'exploitation sur le journal. */
export function EnTeteFiche({ etat, modele }: { etat: EtatFiche; modele: ModeleFiche }) {
  const suivi = modele === "suivi";
  return (
    <fieldset className="grid gap-4 sm:grid-cols-3">
      <legend className="mb-2 text-sm font-semibold">Le chantier</legend>
      <Texte etat={etat} champ="site" libelle={suivi ? "Tronçon / site" : "Site"} />
      {!suivi && <Texte etat={etat} champ="centreExploitation" libelle="Centre d'exploitation" />}
      <Texte etat={etat} champ="executant" libelle={suivi ? "Exécutant" : "Entreprise"} />
      {suivi && <Texte etat={etat} champ="bailleur" libelle="Bailleur de fonds" />}
    </fieldset>
  );
}

/** Les mesures du temps, à côté de la météo du jour. */
export function ClimatFiche({ etat }: { etat: EtatFiche }) {
  return (
    <>
      <Texte etat={etat} champ="temperature" libelle="Température" exemple="31 °C" />
      <Texte etat={etat} champ="vent" libelle="Vent" exemple="Faible" />
      <Texte etat={etat} champ="pluie" libelle="Pluie" exemple="Averse de 14 h à 15 h" />
    </>
  );
}

export function PersonnelFiche({ etat }: { etat: EtatFiche }) {
  const total = etat.personnel.reduce((s, l) => s + (Number(l.hommes) || 0) + (Number(l.femmes) || 0), 0);
  return (
    <TableauSaisie
      titre={`1. Personnel${total ? ` : ${total} présent${total > 1 ? "s" : ""}` : ""}`}
      aide="Par fonction. Rempli, ce tableau donne l'effectif du jour."
      colonnes={[
        { cle: "fonction", libelle: "Fonction", largeur: "1.4fr", exemple: "Maçon, ferrailleur…" },
        { cle: "hommes", libelle: "Hommes", largeur: "6rem", nombre: "numeric" },
        { cle: "femmes", libelle: "Femmes", largeur: "6rem", nombre: "numeric" },
        { cle: "observation", libelle: "Observation", largeur: "1.4fr" },
      ]}
      lignes={etat.personnel}
      changer={etat.setPersonnel}
      vide={VIDES.personnel}
      ajouter="Ajouter une fonction"
    />
  );
}

export function EquipementsFiche({ etat }: { etat: EtatFiche }) {
  return (
    <TableauSaisie
      titre="2.2 Matériels"
      aide="Engins et outillage présents sur le chantier."
      colonnes={[
        { cle: "designation", libelle: "Désignation", largeur: "1.4fr", exemple: "Bétonnière, vibreur…" },
        { cle: "stock", libelle: "Q. stock", largeur: "6rem", nombre: "decimal" },
        { cle: "approvisionnee", libelle: "Q. approv.", largeur: "6rem", nombre: "decimal" },
        { cle: "affectation", libelle: "Affectation", largeur: "1fr" },
        { cle: "observation", libelle: "Observation", largeur: "1fr" },
      ]}
      lignes={etat.equipements}
      changer={etat.setEquipements}
      vide={VIDES.equipements}
      ajouter="Ajouter un matériel"
    />
  );
}

export function TravauxFiche({ etat, ouvrages }: { etat: EtatFiche; ouvrages: OuvrageChantier[] }) {
  // Choisir un poste du DQE remplit l'unité et la quantité prévue, sans écraser ce qui est déjà saisi.
  const changer = (lignes: Ligne[]) =>
    etat.setTravaux(
      lignes.map((l) => {
        const avant = etat.travaux.find((x) => x.cle === l.cle);
        if (avant?.designation === l.designation) return l;
        const o = ouvrages.find((x) => x.designation === l.designation);
        return o ? { ...l, unite: l.unite || o.unite, prevue: l.prevue || afficherQuantite(o.prevue) } : l;
      }),
    );
  return (
    <>
      <TableauSaisie
        titre="3. Travaux exécutés"
        aide="Le cumul et l'avancement se calculent seuls à partir des fiches précédentes : gardez la même désignation et la même unité."
        colonnes={[
          { cle: "designation", libelle: "Désignation", largeur: "1fr", exemple: "Béton de fondation…", liste: ouvrages.length ? "ouvrages-chantier" : undefined },
          { cle: "unite", libelle: "Unité", largeur: "6rem", exemple: "m³" },
          { cle: "prevue", libelle: "Q. prévue", largeur: "8rem", nombre: "decimal" },
          { cle: "executee", libelle: "Q. exécutée", largeur: "8rem", nombre: "decimal" },
        ]}
        lignes={etat.travaux}
        changer={changer}
        vide={VIDES.travaux}
        ajouter="Ajouter un ouvrage"
      />
      {ouvrages.length > 0 && (
        <datalist id="ouvrages-chantier">
          {[...new Set(ouvrages.map((o) => o.designation))].map((d) => (
            <option key={d} value={d} />
          ))}
        </datalist>
      )}
    </>
  );
}

/** Titre d'un groupe repliable, pour ne pas étaler toute la fiche sur téléphone. */
export function Volet({ titre, ouvert, children }: { titre: string; ouvert: boolean; children: ReactNode }) {
  return (
    <details open={ouvert} className="rounded-lg border border-[var(--filet)] px-3 py-2">
      <summary className="cursor-pointer text-sm font-semibold">{titre}</summary>
      <div className="mt-3 space-y-4">{children}</div>
    </details>
  );
}

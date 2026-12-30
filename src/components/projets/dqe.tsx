"use client";

import Link from "next/link";
import { useState } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { nomDevise, symboleCourt } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie } from "@/lib/saisie-montant";
import {
  ajouterPosteLibre,
  ajouterPosteOuvrage,
  basculerOuvrage,
  chargerBibliothequeDepart,
  collerPostes,
  enregistrerOuvrage,
  modifierPoste,
  preparerDevisDepuisDqe,
  rattacherDepense,
  supprimerPoste,
} from "@/modules/projets/dqe-actions";
import {
  CLES_LOTS,
  CLES_UNITES,
  COEFFICIENT_DEFAUT_BP,
  LOTS,
  UNITES,
  fmtQuantite,
  lireCoefficientBp,
  lireCollage,
  lirePrix,
  lireQuantite,
  montantPoste,
  prixPropose,
  type Lot,
  type Unite,
} from "@/modules/projets/dqe-regles";

const coefficientTexte = (bp: number) => (bp / 10_000).toFixed(2).replace(".", ",");

function ChoixLot({ defaut, nom = "lot" }: { defaut?: string; nom?: string }) {
  return (
    <select name={nom} required defaultValue={defaut ?? ""} className={CLASSE_CHAMP}>
      <option value="" disabled>
        Choisir…
      </option>
      {CLES_LOTS.map((l) => (
        <option key={l} value={l}>
          {LOTS[l]}
        </option>
      ))}
    </select>
  );
}

function ChoixUnite({ defaut }: { defaut?: string }) {
  return (
    <select name="unite" required defaultValue={defaut ?? ""} className={CLASSE_CHAMP}>
      <option value="" disabled>
        Choisir…
      </option>
      {CLES_UNITES.map((u) => (
        <option key={u} value={u}>
          {UNITES[u]}
        </option>
      ))}
    </select>
  );
}

// ------------------------------------------------------------------ ouvrages

export interface OuvrageAffiche {
  id: string;
  code: string;
  lot: Lot;
  designation: string;
  unite: Unite;
  materiaux: number;
  mainOeuvre: number;
  materiel: number;
  coefficientBp: number;
  prixUnitaire: number;
  description: string | null;
  actif: boolean;
}

/** Création ou correction d'un ouvrage : le prix proposé (déboursé × coefficient) se lit en direct. */
export function FormulaireOuvrage({ ouvrage }: { ouvrage?: OuvrageAffiche }) {
  return (
    <FormulaireRepliable
      libelle={ouvrage ? "Modifier" : "Nouvel ouvrage"}
      titre={ouvrage ? `Ouvrage ${ouvrage.code}` : "Nouvel ouvrage"}
      action={(d) => enregistrerOuvrage(ouvrage?.id ?? null, d)}
      variante={ouvrage ? "discret" : "principal"}
      presentation="ample"
    >
      <ChampsOuvrage ouvrage={ouvrage} />
    </FormulaireRepliable>
  );
}

function ChampsOuvrage({ ouvrage }: { ouvrage?: OuvrageAffiche }) {
  const [ds, setDs] = useState({
    materiaux: ouvrage ? montantEnSaisie(ouvrage.materiaux) : "",
    mainOeuvre: ouvrage ? montantEnSaisie(ouvrage.mainOeuvre) : "",
    materiel: ouvrage ? montantEnSaisie(ouvrage.materiel) : "",
    coefficient: coefficientTexte(ouvrage?.coefficientBp ?? COEFFICIENT_DEFAUT_BP),
  });
  const [prix, setPrix] = useState(ouvrage ? montantEnSaisie(ouvrage.prixUnitaire) : "");
  const lu = {
    materiaux: lirePrix(ds.materiaux || "0"),
    mainOeuvre: lirePrix(ds.mainOeuvre || "0"),
    materiel: lirePrix(ds.materiel || "0"),
  };
  const coef = lireCoefficientBp(ds.coefficient);
  const propose =
    lu.materiaux !== null && lu.mainOeuvre !== null && lu.materiel !== null && coef !== null
      ? prixPropose({ materiaux: lu.materiaux, mainOeuvre: lu.mainOeuvre, materiel: lu.materiel }, coef)
      : null;
  const debourse = propose !== null ? (lu.materiaux ?? 0) + (lu.mainOeuvre ?? 0) + (lu.materiel ?? 0) : null;
  const champ = (cle: keyof typeof ds) => ({
    name: cle,
    value: ds[cle],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDs({ ...ds, [cle]: e.target.value }),
  });
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
        <Champ libelle="Code" precision="Ex. GO-010.">
          <input name="code" required maxLength={20} defaultValue={ouvrage?.code} className={`${CLASSE_CHAMP} uppercase`} />
        </Champ>
        <Champ libelle="Lot">
          <ChoixLot defaut={ouvrage?.lot} />
        </Champ>
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <Champ libelle="Désignation" precision="Telle qu'elle s'imprimera sur le DQE.">
          <input name="designation" required minLength={3} maxLength={300} defaultValue={ouvrage?.designation} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Unité">
          <ChoixUnite defaut={ouvrage?.unite} />
        </Champ>
      </div>
      <fieldset className="rounded-xl border border-[var(--filet)] p-3">
        <legend className="px-1 text-xs font-semibold text-[var(--encre-douce)]">Déboursé sec par unité, en {nomDevise()}</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <Champ libelle="Matériaux">
            <input inputMode={clavierMontant()} {...champ("materiaux")} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          <Champ libelle="Main-d'œuvre">
            <input inputMode={clavierMontant()} {...champ("mainOeuvre")} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          <Champ libelle="Matériel">
            <input inputMode={clavierMontant()} {...champ("materiel")} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Coefficient de vente" precision="Frais généraux, aléas et bénéfice : 1,30 par défaut.">
          <input inputMode="decimal" required {...champ("coefficient")} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Prix unitaire HT retenu" precision={propose !== null && propose > 0 ? `Proposé : ${fmt(propose)} ${symboleCourt()} (déboursé ${fmt(debourse ?? 0)} ${symboleCourt()}).` : "En francs."}>
          <div className="flex gap-2">
            <input name="prixUnitaire" required inputMode={clavierMontant()} value={prix} onChange={(e) => setPrix(e.target.value)} className={`${CLASSE_CHAMP} chiffres`} />
            {propose !== null && propose > 0 && (
              <button type="button" onClick={() => setPrix(montantEnSaisie(propose))} className="shrink-0 rounded-lg border border-[var(--filet)] px-3 text-xs font-semibold hover:bg-[var(--surface-creuse)]">
                Reprendre
              </button>
            )}
          </div>
        </Champ>
      </div>
      <Champ libelle="Description" precision="Facultatif : composition, dosage, conditions de mise en œuvre.">
        <textarea name="description" rows={2} maxLength={1000} defaultValue={ouvrage?.description ?? ""} className={`${CLASSE_CHAMP} h-auto py-2`} />
      </Champ>
    </div>
  );
}

export function BasculerOuvrage({ id, actif }: { id: string; actif: boolean }) {
  const op = useOperation();
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        disabled={op.enCours}
        onClick={() => op.lancer(() => basculerOuvrage(id, !actif))}
        className="rounded-lg border border-[var(--filet)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50"
      >
        {actif ? "Désactiver" : "Réactiver"}
      </button>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </span>
  );
}

// ----------------------------------------------------------------------- DQE

export interface OuvrageChoix {
  id: string;
  code: string;
  lot: Lot;
  designation: string;
  unite: Unite;
  prixUnitaire: number;
}

/** Ajouter un poste depuis la bibliothèque : l'ouvrage se cherche par code ou désignation. */
export function AjouterPosteOuvrage({ projetId, ouvrages }: { projetId: string; ouvrages: OuvrageChoix[] }) {
  return (
    <FormulaireRepliable libelle="+ Depuis la bibliothèque" titre="Ajouter un ouvrage au DQE" action={(d) => ajouterPosteOuvrage(projetId, d)} presentation="ample">
      <ChampsPosteOuvrage ouvrages={ouvrages} />
    </FormulaireRepliable>
  );
}

function ChampsPosteOuvrage({ ouvrages }: { ouvrages: OuvrageChoix[] }) {
  const [filtre, setFiltre] = useState("");
  const [choisi, setChoisi] = useState("");
  const [qte, setQte] = useState("");
  const f = filtre.trim().toLowerCase();
  const visibles = f ? ouvrages.filter((o) => `${o.code} ${o.designation}`.toLowerCase().includes(f)) : ouvrages;
  const o = ouvrages.find((x) => x.id === choisi);
  const q = lireQuantite(qte);
  if (ouvrages.length === 0) {
    return (
      <p className="text-sm text-[var(--encre-douce)]">
        La bibliothèque est vide.{" "}
        <Link href="/projets/ouvrages" className="font-semibold text-marque-600 hover:underline">
          Ajoutez des ouvrages
        </Link>{" "}
        ou saisissez un poste libre.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <Champ libelle="Chercher un ouvrage">
        <input value={filtre} onChange={(e) => setFiltre(e.target.value)} placeholder="Code ou désignation" className={CLASSE_CHAMP} />
      </Champ>
      <Champ libelle="Ouvrage">
        <select name="ouvrageId" required value={choisi} onChange={(e) => setChoisi(e.target.value)} size={Math.min(8, Math.max(3, visibles.length))} className={`${CLASSE_CHAMP} h-auto py-1`}>
          {CLES_LOTS.filter((l) => visibles.some((v) => v.lot === l)).map((l) => (
            <optgroup key={l} label={LOTS[l]}>
              {visibles
                .filter((v) => v.lot === l)
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.code} — {v.designation} ({UNITES[v.unite]}, {fmt(v.prixUnitaire)} {symboleCourt()})
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </Champ>
      <Champ libelle={`Quantité${o ? ` (${UNITES[o.unite]})` : ""}`} precision="Trois décimales au plus : 12,5.">
        <input name="quantite" required inputMode="decimal" value={qte} onChange={(e) => setQte(e.target.value)} className={`${CLASSE_CHAMP} chiffres`} />
      </Champ>
      {o && q !== null && (
        <p className="chiffres text-sm">
          {fmtQuantite(q)} {UNITES[o.unite]} × {fmt(o.prixUnitaire)} {symboleCourt()} = <strong>{fmt(montantPoste(q, o.prixUnitaire))} {symboleCourt()} HT</strong>
        </p>
      )}
    </div>
  );
}

/** Ajouter un poste qui n'est pas dans la bibliothèque. */
export function AjouterPosteLibre({ projetId }: { projetId: string }) {
  return (
    <FormulaireRepliable libelle="+ Poste libre" titre="Ajouter un poste libre" action={(d) => ajouterPosteLibre(projetId, d)} variante="discret" presentation="ample">
      <ChampsPoste />
    </FormulaireRepliable>
  );
}

function ChampsPoste({ poste }: { poste?: PosteAffiche }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <Champ libelle="Lot">
          <ChoixLot defaut={poste?.lot} />
        </Champ>
        <Champ libelle="Unité">
          <ChoixUnite defaut={poste?.unite} />
        </Champ>
      </div>
      <Champ libelle="Désignation">
        <input name="designation" required minLength={2} maxLength={300} defaultValue={poste?.designation} className={CLASSE_CHAMP} />
      </Champ>
      <div className={`grid gap-4 ${poste ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        <Champ libelle="Quantité" precision="Trois décimales au plus.">
          <input name="quantite" required inputMode="decimal" defaultValue={poste ? fmtQuantite(poste.quantiteMilliemes).replace(/\s| /g, "") : ""} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Prix unitaire HT" precision={`En ${nomDevise()}.`}>
          <input name="prixUnitaire" required inputMode={clavierMontant()} defaultValue={montantEnSaisie(poste?.prixUnitaire)} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        {poste && (
          <Champ libelle="Déboursé sec unitaire" precision="Coût de revient ; 0 s'il n'est pas connu.">
            <input name="debourseUnitaire" inputMode={clavierMontant()} defaultValue={montantEnSaisie(poste.debourseUnitaire)} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
        )}
      </div>
    </div>
  );
}

export interface PosteAffiche {
  id: string;
  lot: Lot;
  designation: string;
  unite: Unite;
  quantiteMilliemes: number;
  prixUnitaire: number;
  debourseUnitaire: number;
}

export function GestesPoste({ poste }: { poste: PosteAffiche }) {
  const op = useOperation();
  return (
    <span className="inline-flex items-center gap-1.5 print:hidden">
      <FormulaireRepliable libelle="Modifier" titre="Corriger le poste" action={(d) => modifierPoste(poste.id, d)} variante="discret" presentation="ample">
        <ChampsPoste poste={poste} />
      </FormulaireRepliable>
      <button
        type="button"
        disabled={op.enCours}
        onClick={async () => {
          if (await confirmer(`Retirer « ${poste.designation} » du DQE ?`)) op.lancer(() => supprimerPoste(poste.id));
        }}
        className="rounded-lg border border-[var(--filet)] px-2.5 py-1.5 text-xs font-semibold text-danger-600 hover:bg-[var(--surface-creuse)] disabled:opacity-50"
      >
        Retirer
      </button>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </span>
  );
}

/** Coller un DQE depuis Excel : aperçu ligne à ligne avant d'enregistrer, tout ou rien. */
export function CollerDqe({ projetId }: { projetId: string }) {
  return (
    <FormulaireRepliable libelle="Coller depuis Excel" titre="Coller un DQE depuis un tableur" action={(d) => collerPostes(projetId, d)} variante="discret" presentation="ample">
      <ChampsCollage />
    </FormulaireRepliable>
  );
}

function ChampsCollage() {
  const [texte, setTexte] = useState("");
  const lecture = texte.trim() ? lireCollage(texte) : null;
  const total = lecture ? lecture.lignes.reduce((s, l) => s + montantPoste(l.quantiteMilliemes, l.prixUnitaire), 0) : 0;
  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--encre-douce)]">
        Dans Excel, sélectionnez les lignes d&apos;un lot avec les colonnes <strong>Désignation · Unité · Quantité · Prix unitaire</strong> (un numéro en tête et
        un montant en fin sont tolérés), copiez, puis collez ici.
      </p>
      <Champ libelle="Lot où ranger ces postes">
        <ChoixLot />
      </Champ>
      <Champ libelle="Lignes copiées">
        <textarea name="texte" required rows={8} value={texte} onChange={(e) => setTexte(e.target.value)} className={`${CLASSE_CHAMP} h-auto py-2 font-mono text-xs`} />
      </Champ>
      {lecture && (
        <div className="text-sm">
          <p>
            {lecture.lignes.length} poste{lecture.lignes.length > 1 ? "s" : ""} lu{lecture.lignes.length > 1 ? "s" : ""}, total{" "}
            <strong className="chiffres">{fmt(total)} {symboleCourt()} HT</strong>.
          </p>
          {lecture.refus.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-danger-600">
              {lecture.refus.slice(0, 6).map((r) => (
                <li key={r.ligne}>
                  Ligne {r.ligne} : {r.motif}
                </li>
              ))}
              {lecture.refus.length > 6 && <li>… et {lecture.refus.length - 6} autres</li>}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function PreparerDevis({ projetId, sansClient }: { projetId: string; sansClient: boolean }) {
  const op = useOperation();
  return (
    <span className="inline-flex flex-col items-end print:hidden">
      <button
        type="button"
        disabled={op.enCours || sansClient}
        title={sansClient ? "Rattachez d'abord un client au projet." : undefined}
        onClick={async () => {
          if (await confirmer("Préparer un devis brouillon à partir de ce DQE ?", { titre: "Préparer le devis client ?", detail: "Une ligne par poste du DQE, au client du projet, en brouillon : vous le relirez avant de l'émettre.", action: "Préparer" }))
            op.lancer(() => preparerDevisDepuisDqe(projetId));
        }}
        className="rounded-lg border border-[var(--filet)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50"
      >
        Préparer le devis client
      </button>
      {op.resultat && (
        <span className="text-right">
          <Retour resultat={op.resultat} />
          {op.resultat.ok && (
            <Link href="/commercial/factures" className="text-xs font-semibold text-marque-600 hover:underline">
              Ouvrir la facturation →
            </Link>
          )}
        </span>
      )}
    </span>
  );
}

/** Rattacher une dépense à un poste du DQE, d'un choix dans la liste. */
export function RattacherDepense({ depenseId, posteId, postes }: { depenseId: string; posteId: string | null; postes: { id: string; libelle: string }[] }) {
  const op = useOperation();
  return (
    <span className="inline-flex flex-col items-end">
      <select
        aria-label="Poste du DQE"
        defaultValue={posteId ?? ""}
        disabled={op.enCours}
        onChange={(e) => {
          const v = e.target.value;
          op.lancer(() => rattacherDepense(depenseId, v));
        }}
        className="h-9 max-w-64 rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-2 text-xs"
      >
        <option value="">Hors DQE</option>
        {postes.map((p) => (
          <option key={p.id} value={p.id}>
            {p.libelle}
          </option>
        ))}
      </select>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </span>
  );
}

/** Charge les ouvrages de départ (prix indicatifs) dans une bibliothèque vide ou incomplète. */
export function ChargerDepart() {
  const op = useOperation();
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        disabled={op.enCours}
        onClick={async () => {
          if (await confirmer("Charger les ouvrages de départ ?", { detail: "Une vingtaine d'ouvrages courants (béton armé, agglos, enduits, carrelage…) à prix indicatifs, à ajuster ensuite. Les codes déjà présents ne sont pas touchés.", action: "Charger" }))
            op.lancer(() => chargerBibliothequeDepart());
        }}
        className="h-cible rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50"
      >
        Charger les ouvrages de départ
      </button>
      {op.resultat && <Retour resultat={op.resultat} />}
    </span>
  );
}

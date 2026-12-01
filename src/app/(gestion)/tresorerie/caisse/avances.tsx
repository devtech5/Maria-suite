"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { FormulaireRepliable, Retour, type Resultat } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP, Pastille } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { annulerAvance, modifierAvance, regulariserAvance, supprimerAvance } from "@/modules/tresorerie/actions";
import { gestesAvance, NATURES_BON, type NatureBon } from "@/modules/tresorerie/calcul";

import { OptionsComptes, type CompteChoix } from "../champs";

export interface AvanceAffichee {
  id: string;
  numero: string;
  caisse: string;
  beneficiaire: string;
  beneficiaireQualite: string | null;
  montant: number;
  reste: number;
  motif: string;
  echeance: string | null;
  statut: "ouverte" | "soldee";
  remiseLeIso: string;
  ecriture: string;
  regularisations: { type: "justification" | "remboursement"; montant: number; nature: NatureBon | null; libelle: string | null; ecriture: string }[];
  caisseId: string;
  remisePar: string | null;
  annuleLeIso: string | null;
  motifAnnulation: string | null;
  annulationEcriture: string | null;
}

const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

/**
 * Avances au personnel. Une avance se régularise de deux façons : par une
 * dépense justifiée (le ticket de carburant), ou par le reliquat rendu en
 * espèces. Elle se solde seule quand il ne reste rien.
 */
export function ListeAvances({
  avances,
  caisses,
  regulariser,
  administrer,
  aujourdhui,
}: {
  avances: AvanceAffichee[];
  caisses: CompteChoix[];
  regulariser: boolean;
  /** Modifier, annuler, supprimer : droit « tresorerie.avance.administrer ». */
  administrer: boolean;
  aujourdhui: string;
}) {
  const [ouverte, setOuverte] = useState<{ id: string; type: "justification" | "remboursement" } | null>(null);
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [enCours, demarrer] = useTransition();
  const routeur = useRouter();

  if (avances.length === 0) return <p className="py-6 text-center text-sm text-[var(--encre-faible)]">Aucune avance en cours.</p>;

  return (
    <>
      {resultat && (
        <div className="mb-3">
          <Retour resultat={resultat} />
        </div>
      )}
      <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-xl border border-[var(--filet)] bg-[var(--surface)]">
        {avances.map((a) => {
          const annulee = a.annuleLeIso !== null;
          const echue = !annulee && a.statut === "ouverte" && a.echeance !== null && a.echeance < aujourdhui;
          const gestes = gestesAvance({ annulee }, { administrer });
          return (
            <li key={a.id} className={`px-4 py-3 ${annulee ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-semibold">
                      {a.beneficiaire}
                      {a.beneficiaireQualite && <span className="font-normal text-[var(--encre-faible)]"> — {a.beneficiaireQualite}</span>}
                    </span>
                    <span className={`chiffres text-sm ${annulee ? "line-through" : ""}`}>
                      {fmt(a.montant)} F remis · reste <strong className={a.reste > 0 ? "text-alerte-600" : "text-valide-600"}>{fmt(a.reste)} F</strong>
                    </span>
                    {annulee ? (
                      <Pastille ton="neutre">Annulée</Pastille>
                    ) : a.statut === "soldee" ? (
                      <Pastille ton="valide">Soldée</Pastille>
                    ) : echue ? (
                      <Pastille ton="danger">Échue le {JOUR.format(new Date(`${a.echeance}T00:00:00Z`))}</Pastille>
                    ) : a.echeance ? (
                      <Pastille ton="neutre">À régulariser avant le {JOUR.format(new Date(`${a.echeance}T00:00:00Z`))}</Pastille>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-sm text-[var(--encre-douce)]">{a.motif}</p>
                  {annulee && a.motifAnnulation && <p className="mt-0.5 text-xs text-[var(--encre-faible)]">Annulée — {a.motifAnnulation}</p>}
                  <p className="chiffres mt-0.5 text-xs text-[var(--encre-faible)]">
                    {a.numero} · {a.caisse} · remise le {JOUR.format(new Date(a.remiseLeIso))} · écriture {a.ecriture}
                  </p>
                  {a.regularisations.length > 0 && (
                    <ul className="mt-1.5 space-y-0.5 text-xs text-[var(--encre-douce)]">
                      {a.regularisations.map((r, i) => (
                        <li key={i} className="chiffres">
                          {r.type === "justification" ? `Justifié : ${r.nature ? NATURES_BON[r.nature].libelle : "dépense"}${r.libelle ? ` (${r.libelle})` : ""}` : "Remboursé"} — {fmt(r.montant)} F · {r.ecriture}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <GestesAvance a={a} gestes={gestes} caisses={caisses} lancer={(action) => {
                  setResultat(null);
                  demarrer(async () => {
                    const r = await action();
                    setResultat(r);
                    routeur.refresh();
                  });
                }} enCours={enCours} />
                {regulariser && !annulee && a.statut === "ouverte" && ouverte?.id !== a.id && (
                  <div className="flex shrink-0 gap-1.5">
                    <button type="button" onClick={() => setOuverte({ id: a.id, type: "justification" })} className="rounded-lg bg-marque-500 px-3 py-1.5 text-xs font-semibold text-white">
                      Justifier une dépense
                    </button>
                    <button type="button" onClick={() => setOuverte({ id: a.id, type: "remboursement" })} className="rounded-lg border border-[var(--filet)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-creuse)]">
                      Reliquat rendu
                    </button>
                  </div>
                )}
              </div>

              {ouverte?.id === a.id && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const donnees = new FormData(e.currentTarget);
                    setResultat(null);
                    demarrer(async () => {
                      const r = await regulariserAvance(a.id, donnees);
                      setResultat(r);
                      if (r.ok) setOuverte(null);
                      routeur.refresh();
                    });
                  }}
                  className="mt-3 grid gap-2 rounded-lg border border-[var(--filet)] bg-[var(--surface-creuse)] p-3 sm:grid-cols-3"
                >
                  <input type="hidden" name="type" value={ouverte.type} />
                  <input name="montant" required inputMode="numeric" defaultValue={String(a.reste)} aria-label="Montant" className={`${CLASSE_CHAMP} chiffres`} />
                  {ouverte.type === "justification" ? (
                    <>
                      <select name="nature" required defaultValue="" aria-label="Nature de la dépense" className={CLASSE_CHAMP}>
                        <option value="" disabled>
                          Nature de la dépense…
                        </option>
                        {(Object.keys(NATURES_BON) as NatureBon[]).map((n) => (
                          <option key={n} value={n}>
                            {NATURES_BON[n].libelle}
                          </option>
                        ))}
                      </select>
                      <input name="libelle" maxLength={120} placeholder="Détail : ticket carburant n° 1245" aria-label="Détail" className={CLASSE_CHAMP} />
                    </>
                  ) : (
                    <select name="caisseId" required defaultValue="" aria-label="Compte qui reçoit le reliquat" className={`${CLASSE_CHAMP} sm:col-span-2`}>
                      <option value="" disabled>
                        Compte qui reçoit le reliquat…
                      </option>
                      <OptionsComptes comptes={caisses} />
                    </select>
                  )}
                  <div className="flex gap-2 sm:col-span-3">
                    <button type="submit" disabled={enCours} className="h-cible rounded-lg bg-marque-500 px-4 text-sm font-semibold text-white disabled:opacity-50">
                      {ouverte.type === "justification" ? "Enregistrer la justification" : "Enregistrer le remboursement"}
                    </button>
                    <button type="button" onClick={() => setOuverte(null)} className="text-sm text-[var(--encre-faible)] hover:underline">
                      Retour
                    </button>
                  </div>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

const MOMENT = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

/** Le détail d'une avance, ouvert par « Afficher ». */
function FicheAvance({ a }: { a: AvanceAffichee }) {
  const lignes: [string, string][] = [
    ["Bénéficiaire", a.beneficiaireQualite ? `${a.beneficiaire} — ${a.beneficiaireQualite}` : a.beneficiaire],
    ["Caisse", a.caisse],
    ["Montant remis", `${fmt(a.montant)} F`],
    ["Reste à régulariser", `${fmt(a.reste)} F`],
    ["Motif", a.motif],
    ["Échéance", a.echeance ? JOUR.format(new Date(`${a.echeance}T00:00:00Z`)) : "Aucune"],
    ["Remise", `${MOMENT.format(new Date(a.remiseLeIso))}${a.remisePar ? `, par ${a.remisePar}` : ""}`],
    ["Écriture de remise", a.ecriture],
  ];
  for (const r of a.regularisations) {
    lignes.push([
      r.type === "justification" ? "Justifié" : "Remboursé",
      `${fmt(r.montant)} F${r.type === "justification" && r.nature ? ` — ${NATURES_BON[r.nature].libelle}` : ""}${r.libelle ? ` (${r.libelle})` : ""} · ${r.ecriture}`,
    ]);
  }
  if (a.annuleLeIso) lignes.push(["Annulée", `${MOMENT.format(new Date(a.annuleLeIso))} — ${a.motifAnnulation ?? ""}${a.annulationEcriture ? ` (écriture ${a.annulationEcriture})` : ""}`]);
  return (
    <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-[11rem_1fr]">
      {lignes.map(([terme, valeur], i) => (
        <div key={`${terme}-${i}`} className="contents">
          <dt className="text-[var(--encre-faible)]">{terme}</dt>
          <dd className="chiffres font-medium">{valeur}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Gestes sur une avance : afficher ; pour qui administre les avances,
 * modifier, annuler (motif) ou supprimer. `gestesAvance` décide, chaque
 * action revérifie.
 */
function GestesAvance({
  a,
  gestes,
  caisses,
  lancer,
  enCours,
}: {
  a: AvanceAffichee;
  gestes: { modifier: boolean; annuler: boolean; supprimer: boolean };
  caisses: CompteChoix[];
  lancer: (action: () => Promise<Resultat>) => void;
  enCours: boolean;
}) {
  const [fiche, setFiche] = useState(false);
  const bouton = "rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50";
  const regularise = a.montant - a.reste;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
      <button type="button" onClick={() => setFiche(true)} className={`${bouton} border border-[var(--filet)] hover:bg-[var(--surface-creuse)]`}>
        Afficher
      </button>
      {gestes.modifier && (
        <FormulaireRepliable libelle="Modifier" titre={`Modifier l'avance ${a.numero}`} action={modifierAvance} variante="discret">
          <input type="hidden" name="id" value={a.id} />
          <p className="mb-3 rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-xs text-[var(--encre-douce)]">
            Avance à {a.beneficiaire}. Si la caisse ou le montant change, l&apos;écriture de remise est contrepassée et une nouvelle passée, datées du jour.
            {regularise > 0 ? ` ${fmt(regularise)} F sont déjà justifiés ou rendus : le montant ne descend pas en dessous.` : ""} Motif et échéance seuls ne touchent pas à la comptabilité.
          </p>
          {/* La clé suit les valeurs : rouvert après une modification, le formulaire repart de l'avance corrigée. */}
          <div key={`${a.caisseId}-${a.montant}-${a.motif}-${a.echeance}`} className="grid gap-3 sm:grid-cols-2">
            <Champ libelle="Caisse">
              <select name="caisseId" required defaultValue={a.caisseId} className={CLASSE_CHAMP}>
                <OptionsComptes comptes={caisses} sansBanque />
              </select>
            </Champ>
            <Champ libelle="Montant remis">
              <input name="montant" inputMode="numeric" required defaultValue={String(a.montant)} className={`${CLASSE_CHAMP} chiffres`} />
            </Champ>
            <Champ libelle="Motif">
              <input name="motif" required minLength={3} maxLength={500} defaultValue={a.motif} className={CLASSE_CHAMP} />
            </Champ>
            <Champ libelle="Échéance (facultatif)">
              <input name="echeance" type="date" defaultValue={a.echeance ?? undefined} className={CLASSE_CHAMP} />
            </Champ>
          </div>
        </FormulaireRepliable>
      )}
      {gestes.annuler && (
        <button
          type="button"
          disabled={enCours}
          onClick={async () => {
            const motif = await saisir({
              titre: `Annuler l'avance ${a.numero} ?`,
              detail: "La remise et ses justifications ou remboursements sont contrepassés, datés du jour : tout l'argent revient là d'où il venait. L'avance garde son numéro et reste visible, barrée.",
              libelle: "Motif de l'annulation",
              placeholder: "Avance remise deux fois, mauvais bénéficiaire…",
              minimum: 3,
              maximum: 300,
              action: "Annuler l'avance",
            });
            if (motif !== null) lancer(() => annulerAvance(a.id, motif));
          }}
          className={`${bouton} text-danger-600 hover:bg-danger-50`}
        >
          Annuler
        </button>
      )}
      {gestes.supprimer && (
        <button
          type="button"
          disabled={enCours}
          onClick={async () => {
            if (
              await confirmer(
                `Supprimer l'avance ${a.numero} ? Si elle n'est pas déjà annulée, la remise et ses régularisations sont contrepassées. Elle sort de la liste ; son numéro n'est pas réattribué et la console des données peut la restaurer.`,
              )
            ) {
              lancer(() => supprimerAvance(a.id));
            }
          }}
          className={`${bouton} text-danger-600 hover:bg-danger-50`}
        >
          Supprimer
        </button>
      )}
      <Fenetre ouverte={fiche} titre={`Avance ${a.numero}`} onFermer={() => setFiche(false)}>
        <div className="px-5 py-4 text-sm">
          <FicheAvance a={a} />
        </div>
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-[var(--filet)] bg-[var(--surface)] px-5 py-3">
          <button type="button" onClick={() => setFiche(false)} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700">
            Fermer
          </button>
        </div>
      </Fenetre>
    </div>
  );
}

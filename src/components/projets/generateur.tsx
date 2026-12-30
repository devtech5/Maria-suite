"use client";

import Link from "next/link";
import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmt, fmtEntier } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { chargerBibliothequeDepart, genererDqe } from "@/modules/projets/dqe-actions";
import { CLES_LOTS, LOTS, UNITES, fmtQuantite } from "@/modules/projets/dqe-regles";
import { CLES_FINITIONS, CLES_TYPES, FINITIONS, TYPES_BATIMENT, generer, refusSaisieGenerateur, type PrixBibliotheque } from "@/modules/projets/generateur-regles";

/**
 * Générateur de DQE : la saisie se chiffre dans le navigateur à chaque
 * frappe ; « Verser au DQE » envoie la SAISIE, que le serveur recalcule.
 */
export function GenerateurDqe({
  projets,
  prix,
  projetInitial,
  gererOuvrages,
}: {
  projets: { id: string; libelle: string; postes: number }[];
  prix: [string, PrixBibliotheque][];
  projetInitial: string | null;
  gererOuvrages: boolean;
}) {
  const [s, setS] = useState({ type: "villa", finition: "standard", emprise: "", niveaux: "1", projetId: projetInitial ?? "", completer: false });
  const op = useOperation();
  const charge = useOperation();
  const saisie = { type: s.type, finition: s.finition, emprise: Number(s.emprise.replace(/[\s  ]/g, "")), niveaux: Number(s.niveaux) };
  const refus = s.emprise.trim() === "" ? null : refusSaisieGenerateur(saisie);
  const g = s.emprise.trim() !== "" && !refus ? generer(saisie, new Map(prix)) : null;
  const projet = projets.find((p) => p.id === s.projetId);
  const maj = (cle: keyof typeof s) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setS({ ...s, [cle]: e.target instanceof HTMLInputElement && e.target.type === "checkbox" ? e.target.checked : e.target.value });

  return (
    <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
      <form
        className="space-y-4 self-start rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          op.lancer(() => genererDqe(d));
        }}
      >
        <Champ libelle="Type de bâtiment">
          <select name="type" value={s.type} onChange={(e) => setS({ ...s, type: e.target.value, niveaux: e.target.value === "villa" ? "1" : s.niveaux === "1" && e.target.value !== "magasin" ? "2" : s.niveaux })} className={CLASSE_CHAMP}>
            {CLES_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPES_BATIMENT[t]}
              </option>
            ))}
          </select>
        </Champ>
        <div className="grid grid-cols-2 gap-3">
          <Champ libelle="Surface au sol (m²)" precision="L'emprise du bâtiment.">
            <input name="emprise" required inputMode="numeric" value={s.emprise} onChange={maj("emprise")} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          <Champ libelle="Niveaux" precision="Rez-de-chaussée compris.">
            <input name="niveaux" required type="number" min={1} max={20} value={s.niveaux} onChange={maj("niveaux")} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
        </div>
        <Champ libelle="Finition">
          <select name="finition" value={s.finition} onChange={maj("finition")} className={CLASSE_CHAMP}>
            {CLES_FINITIONS.map((f) => (
              <option key={f} value={f}>
                {FINITIONS[f].libelle}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Projet qui reçoit le DQE">
          <select name="projetId" required value={s.projetId} onChange={maj("projetId")} className={CLASSE_CHAMP}>
            <option value="" disabled>
              Choisir…
            </option>
            {projets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.libelle}
                {p.postes > 0 ? ` (${p.postes} postes)` : ""}
              </option>
            ))}
          </select>
        </Champ>
        {projet && projet.postes > 0 && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="completer" checked={s.completer} onChange={maj("completer")} className="mt-1" />
            Compléter le DQE existant ({projet.postes} postes) : les postes générés s&apos;ajoutent à la suite.
          </label>
        )}
        {refus && <Retour resultat={{ ok: false, message: refus }} />}
        <button type="submit" disabled={!g || !s.projetId || op.enCours} className="h-cible w-full rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
          {op.enCours ? "Versement…" : "Verser au DQE du projet"}
        </button>
        {op.resultat && (
          <div>
            <Retour resultat={op.resultat} />
            {op.resultat.ok && s.projetId && (
              <Link href={`/projets/${s.projetId}/dqe`} className="mt-1 inline-block text-sm font-semibold text-marque-600 hover:underline">
                Ouvrir le DQE, le relire et préparer le devis →
              </Link>
            )}
          </div>
        )}
      </form>

      <div>
        {!g ? (
          <p className="rounded-2xl border border-dashed border-[var(--filet)] p-8 text-center text-sm text-[var(--encre-douce)]">
            Saisissez la surface au sol : le DQE de départ se chiffre aussitôt, lot par lot.
          </p>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm">
                <span className="chiffres font-semibold">{fmtEntier(g.plancher)} m²</span> de plancher · <span className="chiffres font-semibold">{g.lignes.length}</span> postes ·{" "}
                <span className="chiffres text-lg font-bold">{fmt(g.totalHt)} {symboleCourt()} HT</span> · soit <span className="chiffres font-semibold">{fmt(g.prixM2)} {symboleCourt()}/m²</span>
              </p>
            </div>
            {g.prixIndicatifs > 0 && (
              <div className="mb-3 rounded-lg bg-alerte-50 px-3 py-2 text-sm text-alerte-600">
                {g.prixIndicatifs} poste{g.prixIndicatifs > 1 ? "s" : ""} au prix indicatif de départ, faute d&apos;ouvrage du même code dans la bibliothèque.
                {gererOuvrages && (
                  <>
                    {" "}
                    <button
                      type="button"
                      disabled={charge.enCours}
                      onClick={() => charge.lancer(() => chargerBibliothequeDepart())}
                      className="font-semibold underline disabled:opacity-50"
                    >
                      Charger la bibliothèque de départ
                    </button>{" "}
                    pour ajuster ces prix une fois pour toutes.
                  </>
                )}
                {charge.resultat && <Retour resultat={charge.resultat} />}
              </div>
            )}
            <Tableau>
              <thead>
                <tr>
                  <Th>Poste</Th>
                  <Th>Unité</Th>
                  <Th aligne="droite">Quantité</Th>
                  <Th aligne="droite">PU HT</Th>
                  <Th aligne="droite">Montant HT</Th>
                </tr>
              </thead>
              <tbody>
                {CLES_LOTS.filter((l) => g.lignes.some((x) => x.lot === l)).map((lot) => (
                  <Lot key={lot} titre={LOTS[lot]} total={g.lignes.filter((x) => x.lot === lot).reduce((t, x) => t + x.montant, 0)}>
                    {g.lignes
                      .filter((x) => x.lot === lot)
                      .map((x) => (
                        <tr key={x.code}>
                          <Td>
                            {x.designation}
                            {x.ouvrageId === null && <span className="ml-1 text-xs text-alerte-600">(indicatif)</span>}
                          </Td>
                          <Td>{UNITES[x.unite]}</Td>
                          <Td aligne="droite" chiffres>
                            {fmtQuantite(x.quantiteMilliemes)}
                          </Td>
                          <Td aligne="droite" chiffres>
                            {fmt(x.prixUnitaire)}
                          </Td>
                          <Td aligne="droite" chiffres fort>
                            {fmt(x.montant)}
                          </Td>
                        </tr>
                      ))}
                  </Lot>
                ))}
              </tbody>
            </Tableau>
            <p className="mt-2 text-xs text-[var(--encre-faible)]">
              Quantités tirées de ratios par m² et prix de départ : un ordre de grandeur pour chiffrer vite, à vérifier par un conducteur de travaux. Le DQE versé se
              corrige poste par poste.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function Lot({ titre, total, children }: { titre: string; total: number; children: React.ReactNode }) {
  return (
    <>
      <tr>
        <td colSpan={4} className="border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3.5 py-2 text-xs font-bold uppercase tracking-wider">
          {titre}
        </td>
        <td className="chiffres border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3.5 py-2 text-right text-xs font-bold">{fmt(total)}</td>
      </tr>
      {children}
    </>
  );
}

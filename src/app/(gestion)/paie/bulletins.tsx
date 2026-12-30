"use client";

import Link from "next/link";
import { Fragment, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { Retour, type Resultat } from "@/components/ui/operations";
import { CLASSE_CHAMP, CLASSE_CHAMP_COMPACT, Champ, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { annulerBulletin, calculerRappel, corrigerBulletin, modifierElements, retirerBulletin } from "@/modules/paie/actions";
import { EditeurLignes, lireSaisie, partsEnTexte, versSaisie, type LigneSaisie } from "@/components/paie/editeur-lignes";
import { symboleCourt } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie, montantOuZero, montantSigneSaisi } from "@/lib/saisie-montant";
import { gestesBulletin, libelleParts, lignesDuBulletin, NATURES_LIGNE, type LigneVariable } from "@/modules/paie/calcul";
import { formatJours } from "@/modules/presences/calcul";

export interface BulletinAffiche {
  id: string;
  numero: string | null;
  matricule: string;
  nom: string;
  poste: string;
  numeroCnps: string | null;
  salaireBase: number;
  /** Net garanti dont le salaire de base est déduit ; nul, salaire convenu en brut. */
  netConvenu: number | null;
  /** Centièmes de jour. */
  joursMois: number;
  joursHorsContrat: number;
  joursSansSolde: number;
  joursAbsenceSaisis: number;
  retenueAbsence: number;
  primesImposables: number;
  /** Signé : négatif, un trop-perçu repris. */
  rappel: number;
  rappelLibelle: string | null;
  indemnitesNonImposables: number;
  retenuesDiverses: number;
  /** Lignes libres ; nul pour un bulletin d'avant elles. */
  lignes: LigneVariable[] | null;
  /** Parts fiscales, en dixièmes. */
  partsFiscales: number;
  brut: number;
  cnpsSalarie: number;
  cmuSalarie: number;
  impot: number;
  net: number;
  /** Parts et taxes patronales : retraite, prestations familiales, accident du travail, CMU, taxes sur salaires. */
  chargesPatronales: number;
  coutTotal: number;
  payeLe: string | null;
  /** Annulé : le numéro reste, barré ; plus rien ne le compte. */
  annule: boolean;
  motifAnnulation: string | null;
  /** Numéro du bulletin annulé que celui-ci remplace. */
  remplace: string | null;
}

const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
/** « 1,5 » → 150 centièmes ; NaN hors des jours et demi-journées. */
const centiemes = (v: string) => {
  const p = v.replace(/\s/g, "").replace(",", ".");
  if (p === "") return 0;
  if (!/^\d+(\.\d+)?$/.test(p)) return Number.NaN;
  const c = Math.round(Number(p) * 100);
  return c % 50 === 0 ? c : Number.NaN;
};
/** Montant signé : « -15 000 » ou « − 15 000 » pour un trop-perçu. */
const signe = (v: string) => montantSigneSaisi(v) ?? 0;
const saisieJours = (c: number) => (c ? String(c / 100).replace(".", ",") : "");

/** Détail des jours non payés : hors contrat, sans solde, absences saisies. */
function detailAbsences(b: BulletinAffiche): string {
  return [
    b.joursHorsContrat ? `${formatJours(b.joursHorsContrat)} hors contrat` : null,
    b.joursSansSolde ? `${formatJours(b.joursSansSolde)} sans solde` : null,
    b.joursAbsenceSaisis ? `${formatJours(b.joursAbsenceSaisis)} d'absence` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

interface Edition {
  id: string;
  absences: string;
  lignes: LigneSaisie[];
  parts: string;
  rappel: string;
  rappelLibelle: string;
}

const editionDe = (b: BulletinAffiche): Edition => ({
  id: b.id,
  absences: saisieJours(b.joursAbsenceSaisis),
  lignes: versSaisie(lignesDuBulletin(b)),
  parts: partsEnTexte(b.partsFiscales),
  rappel: b.rappel ? montantEnSaisie(b.rappel) : "",
  rappelLibelle: b.rappelLibelle ?? "",
});

/** Somme provisoire d'une nature, pour les colonnes pendant la saisie. */
const sommeSaisie = (lignes: LigneSaisie[], nature: LigneVariable["nature"]) =>
  lignes.filter((l) => l.nature === nature).reduce((t, l) => t + (montantOuZero(l.montant) || 0), 0);

/**
 * Rappel de salaire du bulletin en cours d'édition : saisi à la main, ou
 * chiffré depuis les bulletins validés après une augmentation rétroactive.
 */
function LigneRappel({ b, edition, changer, colonnes }: { b: BulletinAffiche; edition: Edition; changer: (e: Edition) => void; colonnes: number }) {
  const [depuis, setDepuis] = useState("");
  const [salaire, setSalaire] = useState(montantEnSaisie(b.salaireBase));
  const [calcul, setCalcul] = useState<Resultat | null>(null);
  const [enCours, demarrer] = useTransition();

  function chiffrer() {
    const nouveau = montantOuZero(salaire);
    if (!depuis || Number.isNaN(nouveau)) return setCalcul({ ok: false, message: "Indiquez le mois d'effet et le nouveau salaire." });
    setCalcul(null);
    demarrer(async () => {
      const r = await calculerRappel(b.id, depuis, nouveau);
      setCalcul({ ok: r.ok, message: r.message });
      if (r.ok) changer({ ...edition, rappel: montantEnSaisie(r.montant), rappelLibelle: r.libelle });
    });
  }

  return (
    <tr className="bg-[var(--surface-creuse)]">
      <td colSpan={colonnes} className="px-3 pb-3">
        <div className="flex flex-wrap items-end gap-2 text-xs">
          <label>
            <span className="mb-1 block font-semibold text-[var(--encre-faible)]">Rappel de salaire (négatif : trop-perçu)</span>
            <input aria-label="Rappel de salaire" inputMode={clavierMontant()} value={edition.rappel} onChange={(e) => changer({ ...edition, rappel: e.target.value })} className={`${CLASSE_CHAMP_COMPACT} chiffres h-8 w-28 text-right`} />
          </label>
          <label className="min-w-56 flex-1">
            <span className="mb-1 block font-semibold text-[var(--encre-faible)]">Ce qu&apos;il rattrape</span>
            <input
              aria-label="Libellé du rappel"
              placeholder="Rappel de salaire de mars 2026"
              value={edition.rappelLibelle}
              onChange={(e) => changer({ ...edition, rappelLibelle: e.target.value })}
              className={`${CLASSE_CHAMP_COMPACT} h-8 w-full`}
            />
          </label>
          <span className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-[var(--filet)] p-2">
            <label>
              <span className="mb-1 block font-semibold text-[var(--encre-faible)]">Augmentation depuis</span>
              <input type="month" aria-label="Mois d'effet de l'augmentation" value={depuis} onChange={(e) => setDepuis(e.target.value)} className={`${CLASSE_CHAMP_COMPACT} h-8`} />
            </label>
            <label>
              <span className="mb-1 block font-semibold text-[var(--encre-faible)]">Nouveau salaire de base</span>
              <input aria-label="Nouveau salaire de base" inputMode={clavierMontant()} value={salaire} onChange={(e) => setSalaire(e.target.value)} className={`${CLASSE_CHAMP_COMPACT} chiffres h-8 w-28 text-right`} />
            </label>
            <button type="button" disabled={enCours} onClick={chiffrer} className="h-8 rounded-lg border border-[var(--filet)] px-2.5 font-semibold hover:bg-[var(--surface)] disabled:opacity-50">
              {enCours ? "Calcul…" : "Chiffrer le rappel"}
            </button>
          </span>
        </div>
        {calcul && (
          <div className="mt-2">
            <Retour resultat={calcul} />
          </div>
        )}
      </td>
    </tr>
  );
}

/**
 * Bulletins du mois. En préparation, les éléments variables se saisissent sur
 * la ligne et le net se recalcule au serveur, avec le barème en vigueur.
 */
export function TableBulletins({
  bulletins,
  validee,
  versee,
  droits,
}: {
  bulletins: BulletinAffiche[];
  validee: boolean;
  /** CNPS ou impôt du mois déjà versés : les bulletins validés ne bougent plus. */
  versee: boolean;
  droits: { preparer: boolean; administrer: boolean };
}) {
  const [edition, setEdition] = useState<Edition | null>(null);
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [enCours, demarrer] = useTransition();
  const routeur = useRouter();

  function lancer(action: () => Promise<Resultat>) {
    setResultat(null);
    demarrer(async () => {
      const r = await action();
      setResultat(r);
      if (r.ok) setEdition(null);
      routeur.refresh();
    });
  }

  return (
    <>
      {resultat && (
        <div className="mb-3">
          <Retour resultat={resultat} />
        </div>
      )}
      <Tableau>
        <thead>
          <tr>
            <Th>Collaborateur</Th>
            <Th aligne="droite">Base</Th>
            <Th aligne="droite">Absences</Th>
            <Th aligne="droite">Primes</Th>
            <Th aligne="droite">Brut</Th>
            <Th aligne="droite">CNPS</Th>
            <Th aligne="droite">Impôt</Th>
            <Th aligne="droite">Indemnités</Th>
            <Th aligne="droite">Retenues</Th>
            <Th aligne="droite">Net à payer</Th>
            <Th>{validee ? "Bulletin" : ""}</Th>
          </tr>
        </thead>
        <tbody>
          {bulletins.map((b) =>
            edition?.id === b.id ? (
              <Fragment key={b.id}>
              <tr className="bg-[var(--surface-creuse)]">
                <Td fort>
                  {b.nom}
                  <span className="block text-xs font-normal text-[var(--encre-faible)]">{b.matricule}</span>
                </Td>
                <Td aligne="droite" chiffres>{fmt(b.salaireBase)}</Td>
                <Td aligne="droite">
                  <input
                    aria-label="Jours d'absence non payés"
                    title="Absences non rémunérées constatées, en jours (1,5 pour un jour et demi). Les congés sans solde accordés et les jours hors contrat se comptent déjà."
                    inputMode="decimal"
                    placeholder="jours"
                    value={edition.absences}
                    onChange={(e) => setEdition({ ...edition, absences: e.target.value })}
                    className={`${CLASSE_CHAMP_COMPACT} chiffres h-8 w-16 text-right`}
                  />
                </Td>
                <Td aligne="droite" chiffres>{fmt(sommeSaisie(edition.lignes, "imposable"))}</Td>
                <Td aligne="droite" chiffres>—</Td>
                <Td aligne="droite" chiffres>—</Td>
                <Td aligne="droite" chiffres>—</Td>
                <Td aligne="droite" chiffres>{fmt(sommeSaisie(edition.lignes, "non_imposable"))}</Td>
                <Td aligne="droite" chiffres>{fmt(sommeSaisie(edition.lignes, "retenue"))}</Td>
                <Td aligne="droite" chiffres>—</Td>
                <Td>
                  <span className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={enCours}
                      onClick={() => {
                        const lu = lireSaisie(edition.lignes, edition.parts);
                        const absences = centiemes(edition.absences);
                        const rappel = signe(edition.rappel);
                        if ("erreur" in lu) return setResultat({ ok: false, message: lu.erreur });
                        if (Number.isNaN(rappel)) return setResultat({ ok: false, message: "Rappel illisible : des chiffres seulement." });
                        if (Number.isNaN(absences)) return setResultat({ ok: false, message: "Absences en jours ou demi-journées : 1, 1,5, 2…" });
                        lancer(() =>
                          modifierElements(b.id, {
                            primesImposables: 0,
                            indemnitesNonImposables: 0,
                            retenuesDiverses: 0,
                            lignes: lu.lignes,
                            partsFiscales: lu.partsFiscales,
                            joursAbsenceSaisis: absences,
                            rappel,
                            rappelLibelle: rappel ? edition.rappelLibelle : null,
                          }),
                        );
                      }}
                      className="rounded-lg bg-marque-500 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Recalculer
                    </button>
                    <button type="button" onClick={() => setEdition(null)} className="text-xs text-[var(--encre-faible)] hover:underline">
                      Retour
                    </button>
                  </span>
                </Td>
              </tr>
              <tr className="bg-[var(--surface-creuse)]">
                <td colSpan={11} className="px-3 pb-3">
                  <EditeurLignes
                    lignes={edition.lignes}
                    changer={(lignes) => setEdition({ ...edition, lignes })}
                    parts={edition.parts}
                    changerParts={(parts) => setEdition({ ...edition, parts })}
                  />
                </td>
              </tr>
              <LigneRappel b={b} edition={edition} changer={setEdition} colonnes={11} />
              </Fragment>
            ) : (
              <tr key={b.id} className={b.annule ? "opacity-60" : undefined}>
                <Td fort>
                  {b.nom}
                  <span className="block text-xs font-normal text-[var(--encre-faible)]">
                    {b.matricule} · {b.poste}
                    {!b.numeroCnps && <span className="text-alerte-600"> · sans n° CNPS</span>}
                  </span>
                </Td>
                <Td aligne="droite" chiffres>{fmt(b.salaireBase)}</Td>
                <Td aligne="droite" chiffres>
                  {b.retenueAbsence ? (
                    <span title={detailAbsences(b)}>
                      − {fmt(b.retenueAbsence)}
                      <span className="block text-xs text-[var(--encre-faible)]">{formatJours(b.joursHorsContrat + b.joursSansSolde + b.joursAbsenceSaisis)}</span>
                    </span>
                  ) : (
                    "—"
                  )}
                </Td>
                <Td aligne="droite" chiffres>
                  {b.primesImposables ? fmt(b.primesImposables) : b.rappel ? "" : "—"}
                  {b.rappel !== 0 && (
                    <span className="block text-xs text-[var(--encre-faible)]" title={b.rappelLibelle ?? undefined}>
                      rappel {b.rappel > 0 ? "+" : "−"} {fmt(Math.abs(b.rappel))}
                    </span>
                  )}
                </Td>
                <Td aligne="droite" chiffres>{fmt(b.brut)}</Td>
                <Td aligne="droite" chiffres>− {fmt(b.cnpsSalarie + b.cmuSalarie)}</Td>
                <Td aligne="droite" chiffres>− {fmt(b.impot)}</Td>
                <Td aligne="droite" chiffres>{b.indemnitesNonImposables ? `+ ${fmt(b.indemnitesNonImposables)}` : "—"}</Td>
                <Td aligne="droite" chiffres>{b.retenuesDiverses ? `− ${fmt(b.retenuesDiverses)}` : "—"}</Td>
                <Td aligne="droite" chiffres fort>
                  <span className={b.annule ? "line-through" : undefined}>{fmt(b.net)}</span>
                </Td>
                <Td>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {validee &&
                      (b.annule ? (
                        <Pastille ton="neutre">Annulé</Pastille>
                      ) : b.payeLe ? (
                        <Pastille ton="valide">Payé le {JOUR.format(new Date(`${b.payeLe}T00:00:00Z`))}</Pastille>
                      ) : (
                        <Pastille ton="alerte">À payer</Pastille>
                      ))}
                    {b.numero && (
                      <Link href={`/paie/bulletins/${b.id}`} className="text-xs font-semibold text-marque-600 hover:underline">
                        {b.numero}
                      </Link>
                    )}
                  </span>
                  {b.remplace && <span className="block text-xs text-[var(--encre-faible)]">remplace {b.remplace}</span>}
                  {b.annule && b.motifAnnulation && <span className="block text-xs text-[var(--encre-faible)]">{b.motifAnnulation}</span>}
                  <GestesBulletin
                    b={b}
                    gestes={gestesBulletin({ valide: validee, annule: b.annule }, { versee }, droits)}
                    enCours={enCours}
                    lancer={lancer}
                    editer={() => setEdition(editionDe(b))}
                  />
                </Td>
              </tr>
            ),
          )}
        </tbody>
      </Tableau>
    </>
  );
}

/** Le détail chiffré d'un bulletin, ouvert par « Afficher ». */
function FicheBulletin({ b }: { b: BulletinAffiche }) {
  const lignes: [string, string][] = [
    ["Collaborateur", `${b.nom} · ${b.matricule}`],
    ["Poste", b.poste],
    ["N° CNPS", b.numeroCnps ?? "Non renseigné"],
    ...(b.netConvenu !== null ? [["Net convenu, hors primes", `${fmt(b.netConvenu)} ${symboleCourt()}`] as [string, string]] : []),
    ["Salaire de base", `${fmt(b.salaireBase)} ${symboleCourt()}`],
  ];
  if (b.retenueAbsence) lignes.push(["Absences non payées", `− ${fmt(b.retenueAbsence)} ${symboleCourt()} (${detailAbsences(b)})`]);
  for (const l of lignesDuBulletin(b).filter((x) => x.nature === "imposable")) lignes.push([l.libelle, `${fmt(l.montant)} ${symboleCourt()}`]);
  if (b.rappel) lignes.push(["Rappel", `${b.rappel > 0 ? "+" : "−"} ${fmt(Math.abs(b.rappel))} ${symboleCourt()}${b.rappelLibelle ? ` — ${b.rappelLibelle}` : ""}`]);
  lignes.push(["Salaire brut", `${fmt(b.brut)} ${symboleCourt()}`], ["CNPS salarié", `− ${fmt(b.cnpsSalarie)} ${symboleCourt()}`], ["Impôt sur salaire", `− ${fmt(b.impot)} ${symboleCourt()}`]);
  if (b.cmuSalarie) lignes.push(["CMU", `− ${fmt(b.cmuSalarie)} ${symboleCourt()}`]);
  for (const l of lignesDuBulletin(b).filter((x) => x.nature !== "imposable")) {
    lignes.push([`${l.libelle} (${NATURES_LIGNE[l.nature].toLowerCase()})`, `${l.nature === "retenue" ? "−" : "+"} ${fmt(l.montant)} ${symboleCourt()}`]);
  }
  lignes.push(["Parts fiscales", libelleParts(b.partsFiscales)]);
  lignes.push(["Net à payer", `${fmt(b.net)} ${symboleCourt()}`], ["Charges patronales", `${fmt(b.chargesPatronales)} ${symboleCourt()}`], ["Coût employeur", `${fmt(b.coutTotal)} ${symboleCourt()}`]);
  if (b.numero) lignes.push(["Numéro", b.numero]);
  if (b.remplace) lignes.push(["Remplace", b.remplace]);
  if (b.payeLe) lignes.push(["Payé le", JOUR.format(new Date(`${b.payeLe}T00:00:00Z`))]);
  if (b.annule) lignes.push(["Annulé", b.motifAnnulation ?? "Oui"]);
  return (
    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[12rem_1fr]">
      {lignes.map(([terme, valeur]) => (
        <div key={terme} className="contents">
          <dt className="text-[var(--encre-faible)]">{terme}</dt>
          <dd className="chiffres font-medium">{valeur}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Gestes sur un bulletin. En préparation : modifier ses éléments, le retirer
 * de la paie. Validé : le corriger (annulé, puis réédité sous un nouveau
 * numéro) ou l'annuler, avec un motif. `gestesBulletin` décide ; chaque
 * action revérifie.
 */
function GestesBulletin({
  b,
  gestes,
  enCours,
  lancer,
  editer,
}: {
  b: BulletinAffiche;
  gestes: { modifier: boolean; supprimer: boolean; annuler: boolean };
  enCours: boolean;
  lancer: (action: () => Promise<Resultat>) => void;
  editer: () => void;
}) {
  const [fiche, setFiche] = useState(false);
  const [correction, setCorrection] = useState(false);
  const valide = Boolean(b.numero);
  const lien = "text-xs font-semibold hover:underline disabled:opacity-50";

  return (
    <span className="mt-1 flex flex-wrap gap-x-2.5 gap-y-1">
      <button type="button" onClick={() => setFiche(true)} className={`${lien} text-marque-600`}>
        Afficher
      </button>
      {gestes.modifier && (
        <button type="button" disabled={enCours} onClick={valide ? () => setCorrection(true) : editer} className={`${lien} text-marque-600`}>
          Modifier
        </button>
      )}
      {gestes.annuler && (
        <button
          type="button"
          disabled={enCours}
          onClick={async () => {
            const motif = await saisir({
              titre: `Annuler le bulletin ${b.numero} ?`,
              detail: `Sa part de l'écriture de paie est contrepassée${b.payeLe ? ", ainsi que son paiement : le net revient au compte qui l'avait versé" : ""}. Le numéro reste, barré ; ${b.nom} est prévenu. Pour corriger un montant, préférez « Modifier ».`,
              libelle: "Motif de l'annulation",
              placeholder: "Bulletin émis par erreur, salarié sorti…",
              minimum: 3,
              maximum: 300,
              action: "Annuler le bulletin",
            });
            if (motif !== null) lancer(() => annulerBulletin(b.id, motif));
          }}
          className={`${lien} text-danger-600`}
        >
          Annuler
        </button>
      )}
      {gestes.supprimer && (
        <button
          type="button"
          disabled={enCours}
          onClick={async () => {
            if (await confirmer(`Supprimer le bulletin de ${b.nom} de la paie du mois ? Il est retiré de la paie en préparation et n'y revient pas à la prochaine préparation ; la console des données peut le rétablir.`)) {
              lancer(() => retirerBulletin(b.id));
            }
          }}
          className={`${lien} text-danger-600`}
        >
          Supprimer
        </button>
      )}

      <Fenetre ouverte={fiche} titre={b.numero ? `Bulletin ${b.numero}` : `Bulletin de ${b.nom} (en préparation)`} onFermer={() => setFiche(false)}>
        <div className="px-5 py-4 text-sm">
          <FicheBulletin b={b} />
        </div>
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-[var(--filet)] bg-[var(--surface)] px-5 py-3">
          {b.numero && (
            <Link href={`/paie/bulletins/${b.id}`} className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
              Bulletin A4
            </Link>
          )}
          <button type="button" onClick={() => setFiche(false)} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700">
            Fermer
          </button>
        </div>
      </Fenetre>

      {gestes.modifier && valide && (
        <Fenetre ouverte={correction} titre={`Corriger le bulletin ${b.numero}`} sousTitre="Annulé puis réédité sous un nouveau numéro" retenir onFermer={() => setCorrection(false)}>
          <CorrectionBulletin b={b} fermer={() => setCorrection(false)} lancer={lancer} enCours={enCours} />
        </Fenetre>
      )}
    </span>
  );
}

/** Formulaire de correction d'un bulletin validé : éléments corrigés et motif. */
function CorrectionBulletin({ b, fermer, lancer, enCours }: { b: BulletinAffiche; fermer: () => void; lancer: (action: () => Promise<Resultat>) => void; enCours: boolean }) {
  const [v, setV] = useState({
    salaireBase: montantEnSaisie(b.salaireBase),
    absences: saisieJours(b.joursAbsenceSaisis),
    rappel: b.rappel ? montantEnSaisie(b.rappel) : "",
    rappelLibelle: b.rappelLibelle ?? "",
    motif: "",
  });
  const [lignesSaisies, setLignesSaisies] = useState<LigneSaisie[]>(versSaisie(lignesDuBulletin(b)));
  const [parts, setParts] = useState(partsEnTexte(b.partsFiscales));
  const [erreur, setErreur] = useState<string | null>(null);
  const champ = (cle: keyof typeof v, libelle: string, precision?: string) => (
    <Champ libelle={libelle} precision={precision}>
      <input value={v[cle]} onChange={(e) => setV({ ...v, [cle]: e.target.value })} inputMode={cle === "motif" || cle === "rappelLibelle" ? undefined : "decimal"} className={CLASSE_CHAMP} />
    </Champ>
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const montants = [montantOuZero(v.salaireBase), signe(v.rappel)];
        const absences = centiemes(v.absences);
        const lu = lireSaisie(lignesSaisies, parts);
        if ("erreur" in lu) return setErreur(lu.erreur);
        if (montants.some(Number.isNaN)) return setErreur("Montants illisibles : des chiffres seulement.");
        if (Number.isNaN(absences)) return setErreur("Absences en jours ou demi-journées : 1, 1,5, 2…");
        if (v.motif.trim().length < 3) return setErreur("Indiquez le motif de la correction.");
        setErreur(null);
        const [salaireBase, rappel] = montants;
        lancer(() =>
          corrigerBulletin(b.id, {
            salaireBase,
            primesImposables: 0,
            indemnitesNonImposables: 0,
            retenuesDiverses: 0,
            lignes: lu.lignes,
            partsFiscales: lu.partsFiscales,
            joursAbsenceSaisis: absences,
            rappel,
            rappelLibelle: rappel ? v.rappelLibelle : null,
            motif: v.motif,
          }),
        );
        fermer();
      }}
    >
      <div className="px-5 py-4">
        <p className="mb-3 rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-xs text-[var(--encre-douce)]">
          {b.numero} est annulé : sa part de l&apos;écriture de paie est contrepassée{b.payeLe ? ", ainsi que son paiement (le net revient au compte)" : ""}. Un nouveau bulletin
          est émis sous le numéro suivant du mois, calculé sur le barème de ce mois-là, et reste à payer. {b.nom} est prévenu.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {champ("salaireBase", "Salaire de base", b.netConvenu !== null ? `Déduit du net convenu de ${fmt(b.netConvenu)} ; changé ici, le brut saisi fait foi` : undefined)}
          {champ("absences", "Absences non payées (jours)", "1,5 pour un jour et demi")}
          {champ("rappel", "Rappel (négatif : trop-perçu)")}
        </div>
        <div className="mt-4 rounded-lg border border-[var(--filet)] p-3">
          <EditeurLignes lignes={lignesSaisies} changer={setLignesSaisies} parts={parts} changerParts={setParts} />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {champ("rappelLibelle", "Ce que le rappel rattrape")}
          {champ("motif", "Motif de la correction")}
        </div>
        {erreur && <Retour resultat={{ ok: false, message: erreur }} />}
      </div>
      <div className="sticky bottom-0 flex justify-end gap-2 border-t border-[var(--filet)] bg-[var(--surface)] px-5 py-3">
        <button type="button" onClick={fermer} className="h-cible rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
          Retour
        </button>
        <button type="submit" disabled={enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
          Annuler et rééditer
        </button>
      </div>
    </form>
  );
}

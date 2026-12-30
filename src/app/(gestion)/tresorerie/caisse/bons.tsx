"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useApercu } from "@/components/ui/apercu";
import { confirmer, saisir } from "@/components/ui/dialogues";
import { ChoixFichiers } from "@/components/ui/fichiers";
import { FormulaireRepliable, Retour, type Resultat } from "@/components/ui/operations";
import { CLASSE_CHAMP, Pastille, type TonPastille } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { deposerPreuveBon } from "@/modules/archives/actions";
import { annulerBon, annulerDecaissement, decaisserBon, deciderBon, modifierBon, ouvrirJustificatif, supprimerBon } from "@/modules/tresorerie/actions";
import { NATURES_BON, type NatureBon } from "@/modules/tresorerie/calcul";

import { ChampsBon, type ChoixBon } from "./champs-bon";

export interface BonAffiche {
  id: string;
  numero: string;
  caisse: string;
  nature: NatureBon;
  montant: number;
  beneficiaire: string;
  beneficiaireQualite: string | null;
  motif: string;
  statut: "demande" | "approuve" | "rejete" | "decaisse" | "annule";
  demandeParUserId: string;
  demandeur: string;
  demandeLeIso: string;
  approbateur: string | null;
  motifRejet: string | null;
  decaisseLeIso: string | null;
  ecriture: string | null;
  avecJustificatif: boolean;
  /** Décaissé sans justificatif ni facture ou reçu déposé : le demandeur doit rapporter la preuve. */
  preuveAttendue: boolean;
  /** Factures et reçus déposés dans les Archives pour ce bon. */
  preuves: number;
  caisseId: string;
  beneficiaireRef: string | null;
}

const STATUT: Record<BonAffiche["statut"], { libelle: string; ton: TonPastille }> = {
  demande: { libelle: "À approuver", ton: "alerte" },
  approuve: { libelle: "Approuvé, à décaisser", ton: "marque" },
  rejete: { libelle: "Refusé", ton: "danger" },
  decaisse: { libelle: "Décaissé", ton: "valide" },
  annule: { libelle: "Annulé", ton: "neutre" },
};

const MOMENT = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

/**
 * Bons de caisse. Chacun voit ses gestes possibles et seulement eux : on ne
 * propose pas d'approuver sa propre demande, le serveur le refuserait.
 */
export function ListeBons({
  bons,
  moi,
  droits,
  edition,
  depotPreuve = false,
}: {
  bons: BonAffiche[];
  moi: string;
  /** Le dépôt de fichiers est configuré : la preuve d'un décaissement peut se déposer d'ici. */
  depotPreuve?: boolean;
  /** `administrer` : touche à tous les bons, même décaissés, sans les approuver. */
  droits: { approuver: boolean; administrer: boolean; decaisser: boolean; estProprietaire: boolean };
  /** Caisses et bénéficiaires proposés ; nul pour qui ne peut pas demander, donc pas modifier. */
  edition: ChoixBon | null;
}) {
  const [panneau, setPanneau] = useState<{ id: string; type: "refuser" | "decaisser"; motif: string } | null>(null);
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [enCours, demarrer] = useTransition();
  const routeur = useRouter();
  const apercu = useApercu();

  function lancer(action: () => Promise<Resultat>) {
    setResultat(null);
    demarrer(async () => {
      const r = await action();
      setResultat(r);
      if (r.ok) setPanneau(null);
      routeur.refresh();
    });
  }

  function voir(b: BonAffiche) {
    apercu.ouvrir({ titre: `Justificatif du bon ${b.numero}`, signer: () => ouvrirJustificatif(b.id) });
  }

  if (bons.length === 0) return <p className="py-6 text-center text-sm text-[var(--encre-faible)]">Aucun bon de caisse.</p>;

  return (
    <>
      {resultat && (
        <div className="mb-3">
          <Retour resultat={resultat} />
        </div>
      )}
      <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-xl border border-[var(--filet)] bg-[var(--surface)]">
        {bons.map((b) => {
          const peutDecider = droits.approuver && b.statut === "demande" && (b.demandeParUserId !== moi || droits.estProprietaire);
          const peutDecaisser = droits.decaisser && b.statut === "approuve";
          const responsable = droits.approuver || droits.administrer;
          const peutAnnuler = (b.statut === "demande" || b.statut === "approuve") && (b.demandeParUserId === moi || responsable);
          // Décaissé, l'argent est sorti : seul qui approuve ou administre le corrige ou le supprime, et l'écriture est contrepassée.
          const peutToucher = edition !== null && (b.statut === "decaisse" ? responsable : b.demandeParUserId === moi || responsable);
          const peutModifier = peutToucher && b.statut !== "annule";
          // Annuler le décaissement : qui tient la caisse, approuve ou administre.
          const peutAnnulerDecaissement = b.statut === "decaisse" && (droits.decaisser || responsable);
          const libre = panneau?.id !== b.id;
          return (
            <li key={b.id} className="px-4 py-3">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-semibold">{NATURES_BON[b.nature].libelle}</span>
                    <span className="chiffres text-sm font-bold">{fmt(b.montant)} {symboleCourt()}</span>
                    <Pastille ton={STATUT[b.statut].ton}>{STATUT[b.statut].libelle}</Pastille>
                    {b.statut === "decaisse" &&
                      (b.preuveAttendue ? (
                        <Pastille ton="alerte">Preuve attendue</Pastille>
                      ) : b.preuves > 0 ? (
                        <Pastille ton="valide">{b.preuves > 1 ? `${b.preuves} preuves déposées` : "Preuve déposée"}</Pastille>
                      ) : null)}
                  </p>
                  <p className="mt-0.5 text-sm text-[var(--encre-douce)]">
                    {b.beneficiaire}
                    {b.beneficiaireQualite && <span className="text-[var(--encre-faible)]"> ({b.beneficiaireQualite})</span>} — {b.motif}
                  </p>
                  <p className="chiffres mt-0.5 text-xs text-[var(--encre-faible)]">
                    {b.numero} · {b.caisse} · demandé par {b.demandeParUserId === moi ? "vous" : b.demandeur} le {MOMENT.format(new Date(b.demandeLeIso))}
                    {b.approbateur && ` · ${b.statut === "rejete" ? "refusé" : "approuvé"} par ${b.approbateur}`}
                    {b.decaisseLeIso && ` · décaissé le ${MOMENT.format(new Date(b.decaisseLeIso))}`}
                    {b.ecriture && ` · écriture ${b.ecriture}`}
                  </p>
                  {b.motifRejet && <p className="mt-1 text-xs text-danger-600">Refusé — {b.motifRejet}</p>}
                  {b.preuveAttendue && b.demandeParUserId === moi && (
                    <p className="mt-1 text-xs text-alerte-600">Rapportez la facture ou le reçu de cette dépense : déposez-le ici, il sera rangé dans les Archives.</p>
                  )}
                  {b.statut === "demande" && b.demandeParUserId === moi && !droits.estProprietaire && (
                    <p className="mt-1 text-xs text-[var(--encre-faible)]">Votre demande attend la décision d&apos;un autre membre.</p>
                  )}
                </div>
                <div className="actions-ligne flex max-w-full shrink-0 flex-wrap items-center gap-1.5">
                  <Link
                    href={`/tresorerie/caisse/bons/${b.id}`}
                    className="rounded-lg border border-[var(--filet)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-creuse)]"
                  >
                    Afficher
                  </Link>
                  {b.avecJustificatif && (
                    <button type="button" onClick={() => voir(b)} className="rounded-lg border border-[var(--filet)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-creuse)]">
                      Justificatif
                    </button>
                  )}
                  {depotPreuve && b.statut === "decaisse" && (b.demandeParUserId === moi || droits.decaisser || droits.administrer) && libre && (
                    <FormulaireRepliable
                      libelle={b.preuveAttendue ? "Déposer la preuve" : "Ajouter une preuve"}
                      titre={`Facture ou reçu du bon ${b.numero}`}
                      action={deposerPreuveBon}
                      variante="discret"
                    >
                      <input type="hidden" name="bonId" value={b.id} />
                      <div className="space-y-3">
                        <p className="text-sm text-[var(--encre-douce)]">
                          {fmt(b.montant)} {symboleCourt()} remis à {b.beneficiaire} — {b.motif}. Le fichier est archivé et scellé ; il rejoint le dossier des factures et reçus.
                        </p>
                        <ChoixFichiers libelle="Facture ou reçu (photo ou PDF)" camera requis />
                        <label className="block">
                          <span className="mb-1 block text-xs font-semibold text-[var(--encre-faible)]">Description (facultatif)</span>
                          <input name="description" maxLength={1000} placeholder="Facture n°, fournisseur…" className={CLASSE_CHAMP} />
                        </label>
                      </div>
                    </FormulaireRepliable>
                  )}
                  {peutDecider && panneau?.id !== b.id && (
                    <>
                      <button
                        type="button"
                        disabled={enCours}
                        onClick={() => lancer(() => deciderBon(b.id, true))}
                        className="rounded-lg bg-valide-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        Approuver
                      </button>
                      <button
                        type="button"
                        onClick={() => setPanneau({ id: b.id, type: "refuser", motif: "" })}
                        className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-danger-600 hover:bg-danger-50"
                      >
                        Refuser
                      </button>
                    </>
                  )}
                  {peutDecaisser && panneau?.id !== b.id && (
                    <button
                      type="button"
                      onClick={() => setPanneau({ id: b.id, type: "decaisser", motif: "" })}
                      className="rounded-lg bg-marque-500 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Décaisser
                    </button>
                  )}
                  {edition && peutModifier && libre && (
                    <FormulaireRepliable libelle="Modifier" titre={`Modifier le bon ${b.numero}`} action={modifierBon} variante="discret">
                      <input type="hidden" name="id" value={b.id} />
                      <AvisModification bon={b} droits={droits} moi={moi} />
                      <ChampsBon
                        choix={edition}
                        valeurs={{ caisseId: b.caisseId, nature: b.nature, montant: b.montant, beneficiaireRef: b.beneficiaireRef, beneficiaire: b.beneficiaire, motif: b.motif }}
                      />
                    </FormulaireRepliable>
                  )}
                  {peutAnnulerDecaissement && libre && (
                    <button
                      type="button"
                      disabled={enCours}
                      onClick={async () => {
                        const motif = await saisir({
                          titre: `Annuler le décaissement du bon ${b.numero} ?`,
                          detail: `L'écriture ${b.ecriture ?? ""} est contrepassée, datée du jour : ${fmt(b.montant)} ${symboleCourt()} reviennent en caisse. Le bon redevient « approuvé, à décaisser » ; son approbation et son justificatif restent.`,
                          libelle: "Motif",
                          placeholder: "Argent non remis, mauvaise caisse, décaissé par erreur…",
                          minimum: 3,
                          maximum: 300,
                          action: "Annuler le décaissement",
                        });
                        if (motif !== null) lancer(() => annulerDecaissement(b.id, motif));
                      }}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-danger-600 hover:bg-danger-50 disabled:opacity-50"
                    >
                      Annuler le décaissement
                    </button>
                  )}
                  {peutAnnuler && libre && (
                    <button
                      type="button"
                      disabled={enCours}
                      onClick={async () => {
                        if (await confirmer(`Annuler le bon ${b.numero} ?`)) lancer(() => annulerBon(b.id));
                      }}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--encre-faible)] hover:bg-[var(--surface-creuse)] disabled:opacity-50"
                    >
                      Annuler
                    </button>
                  )}
                  {peutToucher && libre && (
                    <button
                      type="button"
                      disabled={enCours}
                      onClick={async () => {
                        if (await confirmer(questionSuppression(b))) lancer(() => supprimerBon(b.id));
                      }}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-danger-600 hover:bg-danger-50 disabled:opacity-50"
                    >
                      Supprimer
                    </button>
                  )}
                </div>
              </div>

              {panneau?.id === b.id && panneau.type === "refuser" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    lancer(() => deciderBon(b.id, false, panneau.motif));
                  }}
                  className="mt-3 flex flex-wrap gap-2 rounded-lg border border-danger-500/40 bg-danger-50 p-3"
                >
                  <input
                    autoFocus
                    value={panneau.motif}
                    onChange={(e) => setPanneau({ ...panneau, motif: e.target.value })}
                    placeholder="Motif du refus"
                    aria-label="Motif du refus"
                    className={`${CLASSE_CHAMP} min-w-0 flex-1`}
                  />
                  <button type="submit" disabled={enCours || panneau.motif.trim().length < 3} className="h-cible rounded-lg bg-danger-500 px-3.5 text-sm font-semibold text-white disabled:opacity-50">
                    Refuser le bon
                  </button>
                  <button type="button" onClick={() => setPanneau(null)} className="text-sm text-[var(--encre-faible)] hover:underline">
                    Retour
                  </button>
                </form>
              )}

              {panneau?.id === b.id && panneau.type === "decaisser" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const donnees = new FormData(e.currentTarget);
                    lancer(() => decaisserBon(b.id, donnees));
                  }}
                  className="mt-3 space-y-2 rounded-lg border border-[var(--filet)] bg-[var(--surface-creuse)] p-3"
                >
                  <p className="text-sm">
                    Remettre <strong className="chiffres">{fmt(b.montant)} {symboleCourt()}</strong> à {b.beneficiaire} depuis {b.caisse}. L&apos;écriture passe en {NATURES_BON[b.nature].compte}.
                  </p>
                  <ChoixFichiers libelle="Justificatif : reçu, ticket, facture (facultatif)" camera />
                  <div className="flex gap-2">
                    <button type="submit" disabled={enCours} className="h-cible rounded-lg bg-marque-500 px-4 text-sm font-semibold text-white disabled:opacity-50">
                      {enCours ? "Décaissement…" : "Décaisser"}
                    </button>
                    <button type="button" onClick={() => setPanneau(null)} className="text-sm text-[var(--encre-faible)] hover:underline">
                      Retour
                    </button>
                  </div>
                </form>
              )}
            </li>
          );
        })}
      </ul>
      {apercu.fenetre}
    </>
  );
}

/** Ce que la suppression entraîne, dit avant de la confirmer. */
function questionSuppression(b: BonAffiche): string {
  const suite = "Il disparaîtra de la liste ; son numéro ne sera pas réattribué.";
  if (b.statut !== "decaisse") return `Supprimer le bon ${b.numero} ? ${suite}`;
  return `Supprimer le bon ${b.numero} ? Il est décaissé : son écriture ${b.ecriture ?? ""} sera contrepassée et ${fmt(b.montant)} ${symboleCourt()} reviendront dans ${b.caisse}. ${suite}`;
}

/** Ce que l'enregistrement va changer, au-delà du bon lui-même. */
function AvisModification({ bon, droits, moi }: { bon: BonAffiche; droits: { approuver: boolean; estProprietaire: boolean }; moi: string }) {
  let avis: string | null = null;
  if (bon.statut === "decaisse") {
    avis = `Ce bon est décaissé. Si la caisse, la nature, le montant ou le bénéficiaire changent, l'écriture ${bon.ecriture ?? ""} sera contrepassée et une nouvelle passée, datées d'aujourd'hui.`;
  } else if (bon.statut === "approuve" && !(droits.approuver && (bon.demandeParUserId !== moi || droits.estProprietaire))) {
    avis = "Ce bon est approuvé : l'enregistrer modifié le renvoie à l'approbation.";
  } else if (bon.statut === "rejete") {
    avis = "Ce bon a été refusé : l'enregistrer modifié le soumet de nouveau à l'approbation.";
  }
  if (!avis) return null;
  return <p className="mb-3 rounded-lg bg-alerte-50 px-3 py-2 text-sm text-alerte-600">{avis}</p>;
}

"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { useApercu } from "@/components/ui/apercu";
import { confirmer, saisir } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import {
  ajouterFerie,
  ajusterSolde,
  annulerConge,
  deciderConge,
  demanderConge,
  enregistrerReglages,
  modifierConge,
  modifierPointage,
  ouvrirJustificatif,
  pointerMonDepart,
  pointerSalarie,
  poserHoraire,
  proposerFeries,
  retirerFerie,
  retirerHoraire,
  supprimerConge,
  supprimerPointage,
} from "@/modules/presences/actions";
import { LIBELLES_JOURS, NATURES_CONGE, horaireDu, minutesJournee, type GestesConge, type Horaire, type NatureConge } from "@/modules/presences/calcul";
import { formatDuree } from "@/modules/presences/permissions";
import { nomApplication } from "@/lib/reglages";

export interface OptionSalarie {
  id: string;
  nom: string;
}

const BOUTON = "h-cible rounded-lg px-3.5 text-sm font-semibold disabled:opacity-50";
const PRINCIPAL = `${BOUTON} bg-marque-600 text-white hover:bg-marque-700`;
const SECONDAIRE = `${BOUTON} border border-[var(--filet)] bg-[var(--surface)] font-medium hover:bg-[var(--surface-creuse)]`;

export function BoutonDepart() {
  const op = useOperation();
  return (
    <div>
      <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => pointerMonDepart())} className={SECONDAIRE}>
        {op.enCours ? "…" : "Pointer mon départ"}
      </button>
      <Retour resultat={op.resultat} />
    </div>
  );
}

function ChoixSalarie({ salaries, name = "employeeId" }: { salaries: OptionSalarie[]; name?: string }) {
  return (
    <select name={name} required defaultValue="" className={CLASSE_CHAMP}>
      <option value="" disabled>
        Choisir…
      </option>
      {salaries.map((s) => (
        <option key={s.id} value={s.id}>
          {s.nom}
        </option>
      ))}
    </select>
  );
}

export function FormulairePointage({ salaries, aujourdhui, heureArrivee }: { salaries: OptionSalarie[]; aujourdhui: string; heureArrivee: string }) {
  return (
    <FormulaireRepliable libelle="Pointer un collaborateur" titre="Pointer ou corriger une journée" action={pointerSalarie}>
      <p className="mb-3 text-sm text-[var(--encre-douce)]">
        Pour un collaborateur sans compte, un oubli ou un travail hors site. Une journée déjà pointée est corrigée ; le motif est inscrit au journal.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Champ libelle="Collaborateur">
          <ChoixSalarie salaries={salaries} />
        </Champ>
        <Champ libelle="Jour">
          <input name="jour" type="date" required max={aujourdhui} defaultValue={aujourdhui} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Arrivée">
          <input name="arrivee" type="time" required defaultValue={heureArrivee} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Départ (facultatif)">
          <input name="depart" type="time" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Motif">
          <input name="motif" required minLength={3} placeholder="Oubli, panne, mission…" className={CLASSE_CHAMP} />
        </Champ>
      </div>
    </FormulaireRepliable>
  );
}

/** Ce qu'un pointage remet dans le formulaire de correction. */
export interface ValeursPointage {
  id: string;
  nom: string;
  /** Jour au format JJ/MM/AAAA. */
  jour: string;
  arrivee: string;
  depart: string | null;
  motif: string | null;
}

/**
 * Gestes sur un pointage : afficher la fiche ; pour qui administre les
 * pointages, corriger les heures ou supprimer, toujours avec un motif.
 */
export function ActionsPointage({ valeurs, administrer, fiche }: { valeurs: ValeursPointage; administrer: boolean; fiche: ReactNode }) {
  const op = useOperation();
  const [ficheOuverte, setFicheOuverte] = useState(false);
  const lien = "text-sm hover:underline disabled:opacity-50";
  const supprimer = async () => {
    const motif = await saisir({
      titre: `Supprimer le pointage de ${valeurs.nom} du ${valeurs.jour} ?`,
      detail: "La journée redevient « absent » au registre. Le pointage automatique du même jour ne la rétablit pas ; un pointage à la main, si. Le geste est tracé et la personne prévenue.",
      libelle: "Motif",
      placeholder: "Connexion depuis la maison un jour de repos, doublon…",
      minimum: 3,
      maximum: 300,
      action: "Supprimer",
    });
    if (motif === null) return;
    op.lancer(() => supprimerPointage(valeurs.id, motif));
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1.5">
        <button type="button" className={`${lien} text-marque-600`} onClick={() => setFicheOuverte(true)}>
          Afficher
        </button>
        {administrer && (
          <FormulaireRepliable libelle="Modifier" titre={`Corriger le pointage de ${valeurs.nom} du ${valeurs.jour}`} action={modifierPointage} variante="discret">
            <input type="hidden" name="id" value={valeurs.id} />
            <p className="mb-3 rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-xs text-[var(--encre-douce)]">
              Le jour ne change pas. Laissez le départ vide si la personne n&apos;est pas encore partie. Le pointage passe en « manuel », la correction est tracée et la personne prévenue.
            </p>
            {/* La clé suit les valeurs : rouvert après une correction, le formulaire repart des heures corrigées. */}
            <div key={JSON.stringify(valeurs)} className="grid gap-3 sm:grid-cols-3">
              <Champ libelle="Arrivée">
                <input name="arrivee" type="time" required defaultValue={valeurs.arrivee} className={CLASSE_CHAMP} />
              </Champ>
              <Champ libelle="Départ (facultatif)">
                <input name="depart" type="time" defaultValue={valeurs.depart ?? undefined} className={CLASSE_CHAMP} />
              </Champ>
              <Champ libelle="Motif de la correction">
                <input name="motif" required minLength={3} maxLength={300} placeholder="Oubli, erreur, travail hors site…" className={CLASSE_CHAMP} />
              </Champ>
            </div>
          </FormulaireRepliable>
        )}
        {administrer && (
          <button type="button" disabled={op.enCours} onClick={supprimer} className={`${lien} font-semibold text-danger-600`}>
            Supprimer
          </button>
        )}
      </div>
      <Retour resultat={op.resultat} />
      <Fenetre ouverte={ficheOuverte} titre={`Pointage de ${valeurs.nom} — ${valeurs.jour}`} onFermer={() => setFicheOuverte(false)}>
        <div className="px-5 py-4 text-sm">{fiche}</div>
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-[var(--filet)] bg-[var(--surface)] px-5 py-3">
          <button type="button" onClick={() => setFicheOuverte(false)} className={PRINCIPAL}>
            Fermer
          </button>
        </div>
      </Fenetre>
    </div>
  );
}

/** Ce qu'un congé existant remet dans le formulaire de modification. */
export interface ValeursConge {
  id: string;
  numero: string;
  statut: "demande" | "approuve" | "refuse" | "annule";
  nature: NatureConge;
  debut: string;
  fin: string;
  debutDemi: boolean;
  finDemi: boolean;
  motif: string | null;
  aJustificatif: boolean;
}

/** Champs d'un congé : nature, dates, demi-journées, motif, justificatif. Servent à la demande, à la saisie et à la modification. */
function ChampsConge({ salaries, valeurs, aujourdhui, pourMoi }: { salaries?: OptionSalarie[]; valeurs?: ValeursConge; aujourdhui: string; pourMoi: boolean }) {
  const [nature, setNature] = useState<NatureConge>(valeurs?.nature ?? "paye");
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {salaries && (
          <Champ libelle="Collaborateur">
            <ChoixSalarie salaries={salaries} />
          </Champ>
        )}
        <Champ libelle="Nature">
          <select name="nature" value={nature} onChange={(e) => setNature(e.target.value as NatureConge)} className={CLASSE_CHAMP}>
            {Object.entries(NATURES_CONGE).map(([cle, n]) => (
              <option key={cle} value={cle}>
                {n.libelle}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Du">
          <input
            name="debut"
            type="date"
            required
            defaultValue={valeurs?.debut}
            min={!valeurs && pourMoi && !salaries && nature === "paye" ? aujourdhui : undefined}
            className={CLASSE_CHAMP}
          />
        </Champ>
        <Champ libelle="Au (inclus)">
          <input name="fin" type="date" required defaultValue={valeurs?.fin} className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="debutDemi" defaultChecked={valeurs?.debutDemi} /> Part l&apos;après-midi du premier jour
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="finDemi" defaultChecked={valeurs?.finDemi} /> Rentre l&apos;après-midi du dernier jour
        </label>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Champ libelle="Motif (facultatif)">
          <input name="motif" maxLength={300} defaultValue={valeurs?.motif ?? undefined} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle={valeurs?.aJustificatif ? "Remplacer le justificatif (facultatif)" : "Justificatif (facultatif)"}>
          <input name="justificatif" type="file" data-televersement accept="image/*,application/pdf" className={`${CLASSE_CHAMP} py-1.5`} />
        </Champ>
      </div>
    </>
  );
}

/** `accorde` faux : la réception saisit la demande, un responsable la décide. */
export function FormulaireConge({ salaries, aujourdhui, pourMoi, accorde = true }: { salaries?: OptionSalarie[]; aujourdhui: string; pourMoi: boolean; accorde?: boolean }) {
  return (
    <FormulaireRepliable libelle={salaries ? "Saisir un congé" : "Demander un congé"} titre={salaries ? (accorde ? "Saisir un congé (accordé d'office)" : "Saisir une demande de congé (à décider par le responsable)") : "Demander un congé"} action={demanderConge}>
      <ChampsConge salaries={salaries} aujourdhui={aujourdhui} pourMoi={pourMoi} />
      <p className="mt-2 text-xs text-[var(--encre-faible)]">
        Les jours se décomptent hors dimanches et jours fériés. Seul le congé payé entame le solde.
      </p>
    </FormulaireRepliable>
  );
}

/**
 * Gestes sur une ligne : afficher la fiche, ouvrir le justificatif, accorder
 * ou refuser, modifier, annuler, supprimer. L'écran ne propose que ce que
 * `gestesConge` permet ; chaque action le revérifie.
 */
export function ActionsConge({
  valeurs,
  gestes,
  fiche,
  aujourdhui,
}: {
  valeurs: ValeursConge;
  gestes: GestesConge;
  /** Le détail du congé, rendu par la page. */
  fiche: ReactNode;
  aujourdhui: string;
}) {
  const { id, numero } = valeurs;
  const op = useOperation();
  const [refus, setRefus] = useState(false);
  const [ficheOuverte, setFicheOuverte] = useState(false);
  const [commentaire, setCommentaire] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const apercu = useApercu();
  const ouvrirLeJustificatif = () => {
    setErreur(null);
    apercu.ouvrir({
      titre: `Justificatif de ${numero}`,
      signer: async () => {
        const r = await ouvrirJustificatif(id);
        if (r.ok) return r.url;
        setErreur(r.message);
        return null;
      },
    });
  };
  const annuler = async () => {
    if (!(await confirmer(`Annuler le congé ${numero} ? Il reste dans l'historique, au statut « Annulé ». Un congé payé revient au solde.`))) return;
    op.lancer(() => annulerConge(id));
  };
  const supprimer = async () => {
    if (
      !(await confirmer(
        `Supprimer le congé ${numero} ? Il sort des listes, du registre, du planning, des soldes et des prochaines paies ; son numéro n'est pas réattribué. Un bulletin déjà établi ne change pas. Le geste est tracé et la console des données peut le restaurer.`,
      ))
    )
      return;
    op.lancer(() => supprimerConge(id));
  };
  const lien = "text-sm hover:underline disabled:opacity-50";

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1.5">
        <button type="button" className={`${lien} text-marque-600`} onClick={() => setFicheOuverte(true)}>
          Afficher
        </button>
        {valeurs.aJustificatif && (
          <button type="button" className={`${lien} text-marque-600`} onClick={ouvrirLeJustificatif}>
            Justificatif
          </button>
        )}
        {gestes.decider && !refus && (
          <>
            <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => deciderConge(id, "approuve", null))} className={`${BOUTON} h-9 bg-valide-600 text-white`}>
              Accorder
            </button>
            <button type="button" disabled={op.enCours} onClick={() => setRefus(true)} className={`${SECONDAIRE} h-9`}>
              Refuser
            </button>
          </>
        )}
        {gestes.modifier && !refus && (
          <FormulaireRepliable libelle="Modifier" titre={`Modifier le congé ${numero}`} action={modifierConge} variante="discret">
            <input type="hidden" name="id" value={id} />
            <p className="mb-3 rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-xs text-[var(--encre-douce)]">
              {valeurs.statut === "approuve"
                ? "Congé accordé : la décision reste, les jours sont recomptés. Un bulletin de paie déjà établi ne change pas. Le collaborateur est prévenu."
                : "Demande en attente : elle reste à décider. Le collaborateur est prévenu."}
            </p>
            {/* La clé suit les valeurs : rouvert après une modification, le formulaire repart du congé corrigé. */}
            <ChampsConge key={JSON.stringify(valeurs)} valeurs={valeurs} aujourdhui={aujourdhui} pourMoi={false} />
          </FormulaireRepliable>
        )}
        {gestes.annuler && !refus && (
          <button type="button" disabled={op.enCours} onClick={annuler} className={`${lien} text-danger-600`}>
            Annuler
          </button>
        )}
        {gestes.supprimer && !refus && (
          <button type="button" disabled={op.enCours} onClick={supprimer} className={`${lien} font-semibold text-danger-600`}>
            Supprimer
          </button>
        )}
      </div>
      {refus && (
        <div className="flex w-full max-w-sm gap-1.5">
          <input value={commentaire} onChange={(e) => setCommentaire(e.target.value)} placeholder="Motif du refus" className={`${CLASSE_CHAMP} h-9`} autoFocus />
          <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => deciderConge(id, "refuse", commentaire), () => setRefus(false))} className={`${BOUTON} h-9 bg-danger-600 text-white`}>
            Refuser
          </button>
          <button type="button" onClick={() => setRefus(false)} className="text-sm text-[var(--encre-faible)]">
            ✕
          </button>
        </div>
      )}
      {erreur && <p className="text-xs text-danger-600">{erreur}</p>}
      <Retour resultat={op.resultat} />
      {apercu.fenetre}
      <Fenetre ouverte={ficheOuverte} titre={`Congé ${numero}`} onFermer={() => setFicheOuverte(false)}>
        <div className="px-5 py-4 text-sm">{fiche}</div>
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-[var(--filet)] bg-[var(--surface)] px-5 py-3">
          {valeurs.aJustificatif && (
            <button type="button" onClick={ouvrirLeJustificatif} className={SECONDAIRE}>
              Ouvrir le justificatif
            </button>
          )}
          <Link href={`/imprimer/demande-conge/${id}`} className={`${SECONDAIRE} inline-flex items-center`}>
            Imprimer
          </Link>
          <button type="button" onClick={() => setFicheOuverte(false)} className={PRINCIPAL}>
            Fermer
          </button>
        </div>
      </Fenetre>
    </div>
  );
}

export interface ValeursReglages {
  pointageAuto: boolean;
  toleranceMinutes: number;
  joursTravailles: number[];
  congesCentiemesParMois: number;
  decompte: "ouvrables" | "ouvres";
  verifie: boolean;
  source: string;
}

export function FormulaireReglages({ r }: { r: ValeursReglages }) {
  const op = useOperation();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        op.lancer(() => enregistrerReglages(d));
      }}
      className="space-y-5 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-5"
    >
      <section>
        <h2 className="text-sm font-semibold">Pointage</h2>
        <label className="mt-2 flex items-start gap-2 text-sm">
          <input type="checkbox" name="pointageAuto" defaultChecked={r.pointageAuto} className="mt-0.5" />
          <span>
            Pointer automatiquement chaque compte à sa première activité du jour (connexion ou premier écran ouvert).
            <span className="block text-xs text-[var(--encre-faible)]">Informez votre personnel que la plateforme enregistre l&apos;heure d&apos;arrivée et la dernière activité.</span>
          </span>
        </label>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Champ libelle="Tolérance de retard (minutes)">
            <input name="toleranceMinutes" type="number" min={0} max={240} defaultValue={r.toleranceMinutes} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
        </div>
        <fieldset className="mt-3">
          <legend className="mb-1.5 text-sm font-medium">Jours travaillés</legend>
          <div className="flex flex-wrap gap-3 text-sm">
            {LIBELLES_JOURS.map((j, i) => (
              <label key={j} className="flex items-center gap-1.5 capitalize">
                <input type="checkbox" name="joursTravailles" value={i + 1} defaultChecked={r.joursTravailles.includes(i + 1)} /> {j}
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      <section className="border-t border-[var(--filet)] pt-4">
        <h2 className="text-sm font-semibold">Congés payés</h2>
        <p className={`mt-1 rounded-lg px-3 py-2 text-sm ${r.verifie ? "bg-valide-50 text-valide-600" : "bg-alerte-50 text-alerte-600"}`}>
          {r.verifie ? "Règle attestée." : "À vérifier :"} {r.source}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Champ libelle="Jours acquis par mois de service">
            <input name="joursParMois" inputMode="decimal" required defaultValue={(r.congesCentiemesParMois / 100).toLocaleString("fr-FR")} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          <Champ libelle="Décompte">
            <select name="decompte" defaultValue={r.decompte} className={CLASSE_CHAMP}>
              <option value="ouvrables">Jours ouvrables (lundi au samedi)</option>
              <option value="ouvres">Jours travaillés de l&apos;entreprise</option>
            </select>
          </Champ>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" name="atteste" defaultChecked={r.verifie} /> J&apos;atteste avoir vérifié cette règle (convention collective, contrat).
        </label>
      </section>

      <div className="flex items-center justify-end gap-3">
        <Retour resultat={op.resultat} />
        <button type="submit" disabled={op.enCours} className={PRINCIPAL}>
          {op.enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
}

const jourLong = (j: string) => new Date(`${j}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).replace(/^1 /, "1er ");

/** Horaires collectifs et pause, datés : en changer ne rejuge pas les journées passées. */
export function GestionHoraires({ horaires, aujourdhui }: { horaires: Horaire[]; aujourdhui: string }) {
  const op = useOperation();
  const enVigueur = horaireDu(horaires, aujourdhui);
  const dernier = horaires[horaires.length - 1];
  return (
    <div className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-5">
      <h2 className="text-sm font-semibold">Horaires de travail</h2>
      <p className="mt-1 text-xs text-[var(--encre-faible)]">Chaque journée est jugée sur les horaires en vigueur ce jour-là. La pause n&apos;est pas comptée dans le temps de travail.</p>
      <ul className="mt-3 divide-y divide-[var(--filet)] text-sm">
        {horaires.map((h) => (
          <li key={h.des ?? "origine"} className="flex items-start justify-between gap-2 py-2">
            <div>
              <p className="text-xs text-[var(--encre-faible)]">
                {h.des ? <>À partir du {jourLong(h.des)}</> : "Horaires d'origine"}
                {h === enVigueur && <span className="ml-2 font-semibold text-valide-600">En vigueur</span>}
              </p>
              <p className="chiffres font-medium">{h.pauseDebut ? `${h.heureArrivee} – ${h.pauseDebut} · ${h.pauseFin} – ${h.heureDepart}` : `${h.heureArrivee} – ${h.heureDepart}`}</p>
              <p className="text-xs text-[var(--encre-faible)]">{h.pauseDebut ? <>Pause de {h.pauseDebut} à {h.pauseFin}, {formatDuree(minutesJournee(h))} de travail par jour</> : "Sans pause déclarée"}</p>
            </div>
            {h.des && (
              <button
                type="button"
                disabled={op.enCours}
                onClick={async () => {
                  const des = h.des!;
                  if (await confirmer(`Retirer ces horaires ? Les précédents reprendront à partir du ${jourLong(des)}.`)) op.lancer(() => retirerHoraire(des));
                }}
                className="text-xs text-danger-600 hover:underline"
              >
                Retirer
              </button>
            )}
          </li>
        ))}
      </ul>
      <form
        key={JSON.stringify(dernier)}
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          op.lancer(() => poserHoraire(d));
        }}
        className="mt-3 space-y-3 border-t border-[var(--filet)] pt-3"
      >
        <div className="grid grid-cols-2 gap-3">
          <Champ libelle="Heure d'arrivée attendue">
            <input name="heureArrivee" type="time" required defaultValue={dernier.heureArrivee} className={CLASSE_CHAMP} />
          </Champ>
          <Champ libelle="Heure de départ">
            <input name="heureDepart" type="time" required defaultValue={dernier.heureDepart} className={CLASSE_CHAMP} />
          </Champ>
          <Champ libelle="Début de la pause">
            <input name="pauseDebut" type="time" defaultValue={dernier.pauseDebut ?? ""} className={CLASSE_CHAMP} />
          </Champ>
          <Champ libelle="Fin de la pause">
            <input name="pauseFin" type="time" defaultValue={dernier.pauseFin ?? ""} className={CLASSE_CHAMP} />
          </Champ>
        </div>
        <Champ libelle="Applicables à partir du">
          <input name="des" type="date" required defaultValue={dernier.des ?? aujourdhui} className={CLASSE_CHAMP} />
        </Champ>
        <p className="text-xs text-[var(--encre-faible)]">Une date passée fait recalculer les retards depuis ce jour. La même date remplace les horaires déjà posés.</p>
        <div className="flex items-center justify-end gap-3">
          <Retour resultat={op.resultat} />
          <button type="submit" disabled={op.enCours} className={PRINCIPAL}>
            Enregistrer les horaires
          </button>
        </div>
      </form>
    </div>
  );
}

export function GestionFeries({ feries, annee }: { feries: { id: string; jour: string; libelle: string }[]; annee: number }) {
  const op = useOperation();
  return (
    <div className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Jours fériés {annee}</h2>
        <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => proposerFeries(annee))} className={SECONDAIRE}>
          Proposer les fériés du pays
        </button>
      </div>
      <p className="mt-1 text-xs text-[var(--encre-faible)]">Korité, Tabaski, Maouloud et Nuit du Destin suivent le calendrier lunaire : ajoutez-les dès leur annonce officielle.</p>
      <ul className="mt-3 divide-y divide-[var(--filet)] text-sm">
        {feries.map((f) => (
          <li key={f.id} className="flex items-center justify-between gap-2 py-2">
            <span>
              <span className="chiffres mr-3 text-[var(--encre-faible)]">{new Date(`${f.jour}T00:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" })}</span>
              {f.libelle}
            </span>
            <button type="button" onClick={() => op.lancer(() => retirerFerie(f.id))} className="text-xs text-danger-600 hover:underline">
              Retirer
            </button>
          </li>
        ))}
        {feries.length === 0 && <li className="py-2 text-[var(--encre-faible)]">Aucun jour férié posé pour {annee}.</li>}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const formulaire = e.currentTarget;
          const d = new FormData(formulaire);
          op.lancer(() => ajouterFerie(d), () => formulaire.reset());
        }}
        className="mt-3 flex flex-wrap items-end gap-2"
      >
        <Champ libelle="Date">
          <input name="jour" type="date" required className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Libellé">
          <input name="libelle" required placeholder="Tabaski" className={CLASSE_CHAMP} />
        </Champ>
        <button type="submit" disabled={op.enCours} className={PRINCIPAL}>
          Ajouter
        </button>
      </form>
      <Retour resultat={op.resultat} />
    </div>
  );
}

export function FormulaireAjustement({ salaries, aujourdhui }: { salaries: OptionSalarie[]; aujourdhui: string }) {
  return (
    <FormulaireRepliable libelle="Ajuster un solde" titre="Ajuster un solde de congés" action={ajusterSolde}>
      <p className="mb-3 text-sm text-[var(--encre-douce)]">
        <strong>Reprise</strong> : le solde réel à une date (collaborateur embauché avant {nomApplication()}) ; le décompte repart de là. <strong>Majoration</strong> : jours
        supplémentaires (ancienneté, enfants). <strong>Correction</strong> : rectification motivée, en plus ou en moins.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Champ libelle="Collaborateur">
          <ChoixSalarie salaries={salaries} />
        </Champ>
        <Champ libelle="Type">
          <select name="motif" defaultValue="reprise" className={CLASSE_CHAMP}>
            <option value="reprise">Reprise de solde</option>
            <option value="majoration">Majoration</option>
            <option value="correction">Correction</option>
          </select>
        </Champ>
        <Champ libelle="Date">
          <input name="jour" type="date" required defaultValue={aujourdhui} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Jours (ex. 12,5 ou -2)">
          <input name="jours" inputMode="decimal" required className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Note">
          <input name="note" maxLength={300} className={CLASSE_CHAMP} />
        </Champ>
      </div>
    </FormulaireRepliable>
  );
}

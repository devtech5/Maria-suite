"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP, CLASSE_CHAMP_COMPACT, Pastille } from "@/components/ui/primitives";
import { annulerEvenement, choisirTitulaire, enregistrerEvenement, replacerEvenement } from "@/modules/planning/agenda-actions";
import { GENRES, MODES, type GenreEvenement, type ModeEvenement } from "@/modules/planning/agenda-regles";

export interface EvenementAffiche {
  id: string;
  version: number;
  /** Faux : rendez-vous confidentiel, dont seul le créneau est connu ici. */
  lu: boolean;
  titre: string;
  genre: GenreEvenement;
  mode: ModeEvenement;
  jour: string;
  debut: string;
  jourFin: string;
  fin: string;
  lieu: string | null;
  lien: string | null;
  participants: string[];
  participantsNoms: string[];
  invites: string | null;
  projetId: string | null;
  note: string | null;
  confidentiel: boolean;
  urgent: boolean;
}

export interface Saisie {
  membres: { userId: string; nom: string }[];
  projets: { id: string; nom: string }[];
  /** Rendez-vous à venir, en « AAAA-MM-JJTHH:MM » locaux : ils disent d'avance ce qu'un imprévu déloge. */
  occupes: { id: string; titre: string; debut: string; fin: string }[];
  maintenant: { jour: string; debut: string; fin: string };
  jourPropose: string;
}

const COULEUR: Record<GenreEvenement, string> = { rendez_vous: "#7c3aed", reunion: "#b08d3f", visite: "#2563eb", deplacement: "#4f46e5", appel: "#0891b2", dossiers: "#b08d3f", autre: "#6b7f87" };
const couleurDe = (e: EvenementAffiche) => (e.urgent ? "#c0392b" : e.lu ? COULEUR[e.genre] : "#6b7f87");

const SECONDAIRE = "h-cible rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";

const IconeUrgent = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden>
    <path d="M12 3 2.5 20h19L12 3ZM12 10v4M12 17h.01" />
  </svg>
);

type Ouverture = { genre: "nouveau"; urgent: boolean; jour?: string } | { genre: "modifier"; evenement: EvenementAffiche };

/** Rendez-vous, programmes, et le bouton rouge : l'imprévu passe devant tout le reste. */
export function ActionsAgenda({ saisie }: { saisie: Saisie }) {
  const [ouverture, setOuverture] = useState<Ouverture | null>(null);
  return (
    <>
      <Link href="/planning/agenda/programmes" className={`${SECONDAIRE} flex items-center`}>
        Programmes de la semaine
      </Link>
      <Link href="/planning/agenda/suivi" className={`${SECONDAIRE} flex items-center`}>
        Suivi des décisions
      </Link>
      <button type="button" onClick={() => setOuverture({ genre: "nouveau", urgent: false })} className={SECONDAIRE}>
        Rendez-vous
      </button>
      <button type="button" onClick={() => setOuverture({ genre: "nouveau", urgent: true })} className="order-first flex h-cible w-full items-center justify-center gap-2 rounded-lg bg-danger-500 px-4 text-sm font-bold text-white hover:bg-danger-600 sm:order-none sm:w-auto">
        <IconeUrgent />
        Imprévu / Urgent
      </button>
      {ouverture && <FormulaireEvenement ouverture={ouverture} saisie={saisie} fermer={() => setOuverture(null)} />}
    </>
  );
}

function FormulaireEvenement({ ouverture, saisie, fermer }: { ouverture: Ouverture; saisie: Saisie; fermer: () => void }) {
  const e = ouverture.genre === "modifier" ? ouverture.evenement : null;
  const [urgent, setUrgent] = useState(ouverture.genre === "modifier" ? ouverture.evenement.urgent : ouverture.urgent);
  const [jour, setJour] = useState(e?.jour ?? (ouverture.genre === "nouveau" && ouverture.jour) ?? "");
  const depart = ouverture.genre === "nouveau" && ouverture.urgent ? saisie.maintenant : { jour: saisie.jourPropose, debut: "09:00", fin: "10:00" };
  const jourSaisi = jour || depart.jour;
  const [jourFin, setJourFin] = useState(e && e.jourFin !== e.jour ? e.jourFin : "");
  const [debut, setDebut] = useState(e?.debut ?? depart.debut);
  const [fin, setFin] = useState(e?.fin ?? depart.fin);
  const [mode, setMode] = useState<ModeEvenement>(e?.mode ?? "sur_place");
  const [modifie, setModifie] = useState(false);
  const { resultat, enCours, lancer } = useOperation();

  const [de, a] = [`${jourSaisi}T${debut}`, `${jourFin || jourSaisi}T${fin}`];
  const touches = urgent && a > de ? saisie.occupes.filter((o) => o.id !== e?.id && o.debut < a && de < o.fin) : [];

  return (
    <Fenetre ouverte titre={e ? "Modifier le rendez-vous" : urgent ? "Imprévu / Urgent" : "Nouveau rendez-vous"} sousTitre={urgent && !e ? "Il passe devant tout le reste, dans l'agenda et dans le planning. Les personnes concernées sont prévenues aussitôt." : undefined} large retenir={modifie} onFermer={fermer}>
      <form
        onInput={() => setModifie(true)}
        onSubmit={(ev) => {
          ev.preventDefault();
          const d = new FormData(ev.currentTarget);
          lancer(() => enregistrerEvenement(d), fermer);
        }}
        className="flex flex-1 flex-col"
      >
        {e && <input type="hidden" name="id" value={e.id} />}
        {e && <input type="hidden" name="version" value={e.version} />}
        <input type="hidden" name="urgent" value={urgent ? "1" : "0"} />
        <div className="grid flex-1 gap-4 px-5 py-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Champ libelle="Objet">
              <input name="titre" required minLength={2} maxLength={160} defaultValue={e?.titre} placeholder={urgent ? "Convocation au ministère" : "Comité de direction"} className={CLASSE_CHAMP} />
            </Champ>
          </div>
          <Champ libelle="Jour">
            <input type="date" name="jour" required value={jourSaisi} onChange={(ev) => setJour(ev.target.value)} className={CLASSE_CHAMP} />
          </Champ>
          <div className="grid grid-cols-2 gap-2">
            <Champ libelle="De">
              <input type="time" name="debut" required value={debut} onChange={(ev) => setDebut(ev.target.value)} className={CLASSE_CHAMP} />
            </Champ>
            <Champ libelle="À">
              <input type="time" name="fin" required value={fin} onChange={(ev) => setFin(ev.target.value)} className={CLASSE_CHAMP} />
            </Champ>
          </div>
          <Champ libelle="Type">
            <select name="genre" defaultValue={e?.genre ?? "rendez_vous"} className={CLASSE_CHAMP}>
              {(Object.keys(GENRES) as GenreEvenement[]).map((g) => (
                <option key={g} value={g}>
                  {GENRES[g]}
                </option>
              ))}
            </select>
          </Champ>
          <Champ libelle="Comment" precision={mode === "hybride" ? "Certains dans la salle, d'autres par la vidéo." : undefined}>
            <select name="mode" value={mode} onChange={(ev) => setMode(ev.target.value as ModeEvenement)} className={CLASSE_CHAMP}>
              {(Object.keys(MODES) as ModeEvenement[]).map((m) => (
                <option key={m} value={m}>
                  {MODES[m]}
                </option>
              ))}
            </select>
          </Champ>
          <Champ libelle="Lieu">
            <input name="lieu" required={mode === "hybride"} maxLength={160} defaultValue={e?.lieu ?? ""} placeholder={mode === "hybride" ? "Salle de réunion" : "Facultatif"} className={CLASSE_CHAMP} />
          </Champ>
          {mode !== "sur_place" && (
            <Champ libelle="Lien de la réunion">
              <input type="url" name="lien" required maxLength={500} defaultValue={e?.lien ?? ""} placeholder="https://" className={CLASSE_CHAMP} />
            </Champ>
          )}

          {urgent && touches.length === 0 && <p className="text-sm text-[var(--encre-douce)] sm:col-span-2">Aucun rendez-vous touché à cette heure.</p>}
          {touches.length > 0 && (
            <fieldset className="rounded-lg border border-danger-500 bg-danger-50 p-3 text-sm text-danger-600 sm:col-span-2">
              <legend className="px-1 font-semibold">{`${touches.length} rendez-vous touché${touches.length > 1 ? "s" : ""}`}</legend>
                  <ul className="mb-2 space-y-0.5">
                    {touches.map((o) => (
                      <li key={o.id}>
                        <strong>{o.titre}</strong>, de {o.debut.slice(11)} à {o.fin.slice(11)}
                      </li>
                    ))}
                  </ul>
                  <label className="flex items-center gap-2 py-1">
                    <input type="radio" name="effet" value="replacer" defaultChecked className="size-4" /> Les mettre « à replacer », je choisirai la date
                  </label>
                  <label className="flex items-center gap-2 py-1">
                    <input type="radio" name="effet" value="decaler" className="size-4" /> Les décaler tout seuls au premier créneau libre
                  </label>
            </fieldset>
          )}

          <details className="sm:col-span-2" open={Boolean(e)}>
            <summary className="cursor-pointer text-sm font-semibold text-marque-600">Participants et précisions</summary>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <fieldset className="sm:col-span-2">
                <legend className="mb-1.5 text-sm font-medium">Collaborateurs conviés</legend>
                <div className="grid max-h-40 gap-x-4 overflow-y-auto rounded-lg border border-[var(--filet)] p-2 sm:grid-cols-2">
                  {saisie.membres.map((m) => (
                    <label key={m.userId} className="flex items-center gap-2 py-1 text-sm">
                      <input type="checkbox" name="participants" value={m.userId} defaultChecked={e?.participants.includes(m.userId)} className="size-4" />
                      {m.nom}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Champ libelle="Personnes extérieures">
                <input name="invites" maxLength={500} defaultValue={e?.invites ?? ""} placeholder="Facultatif" className={CLASSE_CHAMP} />
              </Champ>
              <Champ libelle="Projet">
                <select name="projetId" defaultValue={e?.projetId ?? ""} className={CLASSE_CHAMP}>
                  <option value="">Aucun</option>
                  {saisie.projets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nom}
                    </option>
                  ))}
                </select>
              </Champ>
              <Champ libelle="Dernier jour, s'il dure plusieurs jours">
                <input type="date" name="jourFin" min={jourSaisi} value={jourFin} onChange={(ev) => setJourFin(ev.target.value)} className={CLASSE_CHAMP} />
              </Champ>
              <Champ libelle="Note">
                <input name="note" maxLength={1000} defaultValue={e?.note ?? ""} placeholder="Facultatif" className={CLASSE_CHAMP} />
              </Champ>
              <label className="flex items-start gap-2 text-sm sm:col-span-2">
                <input type="checkbox" name="confidentiel" defaultChecked={e?.confidentiel} className="mt-0.5 size-4" />
                <span>
                  <strong>Confidentiel</strong> : l&apos;équipe voit « Occupée », sans l&apos;objet ni le lieu.
                </span>
              </label>
              {e && (
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                  <input type="checkbox" checked={urgent} onChange={(ev) => setUrgent(ev.target.checked)} className="size-4" />
                  <span>
                    <strong>Urgent</strong> : il prend la place de ce qu&apos;il heurte.
                  </span>
                </label>
              )}
            </div>
          </details>
          <div className="sm:col-span-2">
            <Retour resultat={resultat} />
          </div>
        </div>
        <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-[var(--filet)] bg-[var(--surface)] px-5 py-3">
          {e && (
            <button
              type="button"
              disabled={enCours}
              onClick={async () => (await confirmer(`Annuler « ${e.titre} » ? Les personnes conviées seront prévenues.`, { action: "Annuler le rendez-vous" })) && lancer(() => annulerEvenement(e.id, e.version), fermer)}
              className="mr-auto h-cible rounded-lg px-3.5 text-sm font-medium text-danger-600 hover:bg-danger-50 disabled:opacity-50"
            >
              Annuler le rendez-vous
            </button>
          )}
          <button type="button" onClick={fermer} className={SECONDAIRE}>
            Fermer
          </button>
          <button type="submit" disabled={enCours} className={`h-cible rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-50 ${urgent ? "bg-danger-500 hover:bg-danger-600" : "bg-marque-600 hover:bg-marque-700"}`}>
            {enCours ? "Enregistrement…" : urgent && !e ? "Placer en priorité" : "Enregistrer"}
          </button>
        </div>
      </form>
    </Fenetre>
  );
}

/** Ce qu'un imprévu a délogé : un clic replace au premier créneau libre, ou on choisit la date. */
export function AReplacer({ propositions, saisie }: { propositions: { evenement: EvenementAffiche; place: string | null }[]; saisie: Saisie }) {
  const { resultat, enCours, lancer } = useOperation();
  const [edition, setEdition] = useState<EvenementAffiche | null>(null);
  return (
    <section className="mb-4 rounded-xl border border-l-[6px] border-alerte-500 bg-alerte-50 px-4 py-3 print:hidden">
      <h2 className="text-sm font-bold text-alerte-600">
        {propositions.length} rendez-vous à replacer
      </h2>
      <ul className="mt-1 divide-y divide-[var(--filet)]">
        {propositions.map(({ evenement: e, place }) => (
          <li key={e.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <span className="min-w-0 flex-1 basis-60">
              <strong>{e.titre}</strong>, prévu le {e.jour.slice(8, 10)}/{e.jour.slice(5, 7)} à {e.debut}
            </span>
            {place && (
              <button type="button" disabled={enCours} onClick={() => lancer(() => replacerEvenement(e.id, e.version))} className={SECONDAIRE}>
                Replacer {place}
              </button>
            )}
            <button type="button" disabled={enCours} onClick={() => setEdition(e)} className="h-cible px-2 text-sm font-medium text-marque-600 hover:underline">
              Choisir la date
            </button>
          </li>
        ))}
      </ul>
      <Retour resultat={resultat} />
      {edition && <FormulaireEvenement key={edition.id} ouverture={{ genre: "modifier", evenement: edition }} saisie={saisie} fermer={() => setEdition(null)} />}
    </section>
  );
}

export interface JourAgenda {
  jour: string;
  titre: string;
  aujourdhui: boolean;
  ferie: boolean;
  blocs: { evenement: EvenementAffiche; debutMinutes: number; finMinutes: number }[];
}

const PX_HEURE = 64;

export function GrilleAgenda({ jours, debut, fin, minute, saisie }: { jours: JourAgenda[]; debut: number; fin: number; minute: number; saisie: Saisie | null }) {
  const [ouvert, setOuvert] = useState<EvenementAffiche | null>(null);
  const [nouveau, setNouveau] = useState<string | null>(null);
  const heures = Array.from({ length: (fin - debut) / 60 }, (_, i) => debut / 60 + i);
  const y = (m: number) => ((Math.min(Math.max(m, debut), fin) - debut) / 60) * PX_HEURE;

  const carte = (e: EvenementAffiche, dansGrille: boolean): ReactNode => (
    <>
      <span className="block w-full shrink-0 truncate text-xs font-bold">
        {e.urgent ? "URGENT · " : ""}
        {e.titre}
      </span>
      <span className={`block w-full shrink-0 text-[11px] ${e.urgent ? "" : "text-[var(--encre-douce)]"} ${dansGrille ? "truncate" : ""}`}>
        {e.debut} à {e.fin}
        {e.lu && [e.mode !== "sur_place" ? MODES[e.mode] : null, e.lieu].filter(Boolean).map((t) => ` · ${t}`)}
        {e.lu && e.confidentiel && " · Confidentiel"}
      </span>
    </>
  );
  const style = (e: EvenementAffiche) => ({ borderLeftColor: couleurDe(e), ...(e.urgent ? { background: couleurDe(e), color: "#fff" } : { background: `color-mix(in srgb, ${couleurDe(e)} 12%, var(--surface))` }) });

  return (
    <>
      <div className="hidden overflow-x-auto rounded-xl border border-[var(--filet)] bg-[var(--surface)] md:block print:block">
        <div className="grid min-w-[46rem]" style={{ gridTemplateColumns: `3.25rem repeat(${jours.length}, minmax(0, 1fr))` }}>
          <span className="border-b border-[var(--filet)]" />
          {jours.map((j) => (
            <div key={j.jour} className="flex items-center justify-between border-b border-l border-[var(--filet)] px-2 py-2">
              <span className={`text-sm font-semibold first-letter:uppercase ${j.aujourdhui ? "text-marque-600" : ""}`}>{j.titre}</span>
              {saisie && (
                <button type="button" onClick={() => setNouveau(j.jour)} aria-label={`Ajouter un rendez-vous ${j.titre}`} title="Ajouter un rendez-vous" className="flex size-7 items-center justify-center rounded-lg text-lg leading-none text-[var(--encre-douce)] hover:bg-[var(--surface-creuse)] print:hidden">
                  +
                </button>
              )}
            </div>
          ))}
          <div className="relative" style={{ height: heures.length * PX_HEURE }}>
            {heures.map((h, i) => (
              <span key={h} className="chiffres absolute right-2 text-[11px] text-[var(--encre-faible)]" style={{ top: i * PX_HEURE + 2 }}>
                {h} h
              </span>
            ))}
          </div>
          {jours.map((j) => (
            <div key={j.jour} className={`relative border-l border-[var(--filet)] ${j.ferie ? "bg-[var(--surface-creuse)]" : ""}`} style={{ height: heures.length * PX_HEURE }}>
              {heures.map((h, i) => (
                <span key={h} aria-hidden className="absolute inset-x-0 border-t border-[var(--filet)]" style={{ top: i * PX_HEURE }} />
              ))}
              {j.ferie && <span className="absolute left-2 top-2 text-xs text-[var(--encre-faible)]">Jour férié</span>}
              {j.aujourdhui && minute >= debut && minute <= fin && <span aria-hidden className="absolute inset-x-0 z-10 h-0.5 bg-danger-500" style={{ top: y(minute) }} />}
              {j.blocs.map(({ evenement: e, debutMinutes, finMinutes }) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setOuvert(e)}
                  title={`${e.titre}, ${e.debut} à ${e.fin}`}
                  className="absolute inset-x-1 flex flex-col justify-start overflow-hidden rounded-md border-l-4 px-2 py-1 text-left leading-tight hover:brightness-95"
                  style={{ top: y(debutMinutes) + 1, height: Math.max(20, y(finMinutes) - y(debutMinutes) - 2), ...style(e) }}
                >
                  {carte(e, true)}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>

      <ul className="space-y-3 md:hidden print:hidden">
        {jours.map((j) => (
          <li key={j.jour}>
            <div className="mb-1 flex items-center justify-between">
              <h2 className={`text-sm font-semibold first-letter:uppercase ${j.aujourdhui ? "text-marque-600" : ""}`}>
                {j.titre}
                {j.ferie && <span className="font-normal text-[var(--encre-faible)]"> · férié</span>}
              </h2>
              {saisie && (
                <button type="button" onClick={() => setNouveau(j.jour)} className="h-9 px-2 text-sm font-medium text-marque-600">
                  Ajouter
                </button>
              )}
            </div>
            {j.blocs.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[var(--filet)] px-3 py-2 text-xs text-[var(--encre-faible)]">Rien de prévu</p>
            ) : (
              <ul className="space-y-1.5">
                {j.blocs.map(({ evenement: e }) => (
                  <li key={e.id}>
                    <button type="button" onClick={() => setOuvert(e)} className="block w-full rounded-md border-l-4 px-3 py-2 text-left" style={style(e)}>
                      {carte(e, false)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>

      {nouveau && saisie && <FormulaireEvenement key={nouveau} ouverture={{ genre: "nouveau", urgent: false, jour: nouveau }} saisie={saisie} fermer={() => setNouveau(null)} />}
      {ouvert && saisie && <FormulaireEvenement key={ouvert.id} ouverture={{ genre: "modifier", evenement: ouvert }} saisie={saisie} fermer={() => setOuvert(null)} />}
      {ouvert && !saisie && <Detail evenement={ouvert} fermer={() => setOuvert(null)} />}
    </>
  );
}

function Detail({ evenement: e, fermer }: { evenement: EvenementAffiche; fermer: () => void }) {
  const lignes: [string, ReactNode][] = [
    ["Quand", `${e.jour.slice(8, 10)}/${e.jour.slice(5, 7)}, de ${e.debut} à ${e.fin}`],
    ["Type", e.lu ? `${GENRES[e.genre]}, ${MODES[e.mode].toLowerCase()}` : null],
    ["Lieu", e.lieu],
    [
      "Lien",
      e.lien && (
        <a href={e.lien} target="_blank" rel="noopener noreferrer" className="break-all text-marque-600 hover:underline">
          Rejoindre la réunion
        </a>
      ),
    ],
    ["Conviés", [...e.participantsNoms, e.invites].filter(Boolean).join(", ")],
    ["Note", e.note],
  ];
  return (
    <Fenetre ouverte titre={e.titre} onFermer={fermer}>
      <div className="space-y-3 px-5 py-4">
        {e.urgent && <Pastille ton="danger">Urgent</Pastille>}
        <dl className="grid grid-cols-[6rem_1fr] gap-y-2 text-sm">
          {lignes
            .filter(([, v]) => v)
            .map(([nom, v]) => (
              <div key={nom} className="contents">
                <dt className="text-[var(--encre-faible)]">{nom}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>
      </div>
    </Fenetre>
  );
}

export function ChoixTitulaire({ membres, actuel }: { membres: { userId: string; nom: string }[]; actuel: string }) {
  const { resultat, enCours, lancer } = useOperation();
  return (
    <section className="mt-5 print:hidden">
      <label className="flex flex-wrap items-center gap-2 text-sm text-[var(--encre-douce)]">
        Cet agenda est celui de
        <select value={actuel} disabled={enCours} onChange={(e) => e.target.value && lancer(() => choisirTitulaire(e.target.value))} className={CLASSE_CHAMP_COMPACT}>
          <option value="">Choisir…</option>
          {membres.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.nom}
            </option>
          ))}
        </select>
      </label>
      <Retour resultat={resultat} />
    </section>
  );
}

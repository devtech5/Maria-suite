"use client";

import { useState } from "react";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { annulerNote, enregistrerNote, publierNote, supprimerNote } from "@/modules/presences/notes-actions";
import { periodeNote, repriseApres, texteNote, type gestesNote, type SaisieNote } from "@/modules/presences/notes-regles";

/** De quoi proposer la date de reprise pendant la saisie. */
export interface Calendrier {
  joursTravailles: number[];
  feries: string[];
  pays: string;
}

const proposer = (du: string, au: string, c: Calendrier) => texteNote(du, au, repriseApres(au, c.joursTravailles, new Set(c.feries), c.pays));

/** Les champs de la note. Le texte suit les dates tant que personne ne l'a corrigé. */
function ChampsNote({ initial, calendrier }: { initial: SaisieNote; calendrier: Calendrier }) {
  const [s, setS] = useState(initial);
  const dater = (du: string, au: string) =>
    setS((avant) => {
      const fin = au < du ? du : au;
      const suivant = { ...avant, du, au: fin };
      if (!du || !fin || !avant.du) return suivant;
      const ancien = proposer(avant.du, avant.au, calendrier);
      const nouveau = proposer(du, fin, calendrier);
      return { ...suivant, objet: avant.objet === ancien.objet ? nouveau.objet : avant.objet, corps: avant.corps === ancien.corps ? nouveau.corps : avant.corps };
    });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Champ libelle="Premier jour">
        {/* Un champ vidé pendant la saisie garde la dernière date connue. */}
        <input name="du" type="date" required value={s.du} onChange={(e) => e.target.value && dater(e.target.value, s.au === s.du ? e.target.value : s.au)} className={CLASSE_CHAMP} />
      </Champ>
      <Champ libelle="Dernier jour">
        <input name="au" type="date" required min={s.du} value={s.au} onChange={(e) => e.target.value && dater(s.du, e.target.value)} className={CLASSE_CHAMP} />
      </Champ>
      <div className="sm:col-span-2">
        <Champ libelle="Nom du jour au calendrier">
          <input name="libelle" required minLength={2} maxLength={80} value={s.libelle} onChange={(e) => setS({ ...s, libelle: e.target.value })} className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <div className="sm:col-span-2">
        <Champ libelle="Objet">
          <input name="objet" required minLength={5} maxLength={200} value={s.objet} onChange={(e) => setS({ ...s, objet: e.target.value })} className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <div className="sm:col-span-2">
        <Champ libelle="Texte de la note">
          <textarea name="corps" required minLength={20} maxLength={3000} rows={9} value={s.corps} onChange={(e) => setS({ ...s, corps: e.target.value })} className={`${CLASSE_CHAMP} min-h-52 py-2 leading-relaxed`} />
        </Champ>
      </div>
    </div>
  );
}

export function NouvelleNote({ jour, calendrier }: { jour: string; calendrier: Calendrier }) {
  const initial = { du: jour, au: jour, libelle: "Journée accordée par la direction", ...proposer(jour, jour, calendrier) };
  return (
    <FormulaireRepliable libelle="Déclarer un jour férié" titre="Note de service : jour férié" action={(d) => enregistrerNote(null, d)}>
      <ChampsNote initial={initial} calendrier={calendrier} />
    </FormulaireRepliable>
  );
}

const DISCRET = "rounded-lg border border-[var(--filet)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";

export function GestesNote({ id, saisie, gestes, calendrier }: { id: string; saisie: SaisieNote; gestes: ReturnType<typeof gestesNote>; calendrier: Calendrier }) {
  const op = useOperation();
  const correction = useOperation();
  const [ouvert, setOuvert] = useState(false);
  const periode = periodeNote(saisie.du, saisie.au);

  return (
    <div className="max-sm:w-full">
      <div className="actions-ligne flex flex-wrap justify-end gap-2">
        {gestes.publier && (
          <button
            type="button"
            disabled={op.enCours}
            onClick={async () => {
              if (await confirmer(`Déclarer férié et payé : ${periode} ? Tout le personnel sera prévenu.`, { action: "Publier" })) op.lancer(() => publierNote(id));
            }}
            className="rounded-lg bg-marque-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-marque-700 disabled:opacity-50"
          >
            {op.enCours ? "…" : "Publier"}
          </button>
        )}
        <a href={`/imprimer/note-service/${id}`} className={DISCRET}>
          Afficher
        </a>
        {gestes.modifier && (
          <button type="button" onClick={() => setOuvert(true)} className={DISCRET}>
            Modifier
          </button>
        )}
        {gestes.supprimer && (
          <button
            type="button"
            disabled={op.enCours}
            onClick={async () => {
              if (await confirmer("Supprimer cette note de service ?", { action: "Supprimer", danger: true })) op.lancer(() => supprimerNote(id));
            }}
            className={`${DISCRET} text-danger-600`}
          >
            Supprimer
          </button>
        )}
        {gestes.annuler && (
          <button
            type="button"
            disabled={op.enCours}
            onClick={async () => {
              const motif = await saisir({ titre: "Annuler la note de service", detail: `Le jour redevient ordinaire (${periode}) et tout le personnel est prévenu.`, libelle: "Motif", minimum: 3, maximum: 300, action: "Annuler la note" });
              if (motif !== null) op.lancer(() => annulerNote(id, motif));
            }}
            className={`${DISCRET} text-danger-600`}
          >
            Annuler
          </button>
        )}
      </div>
      <Retour resultat={op.resultat} />
      {gestes.modifier && (
        <Fenetre ouverte={ouvert} titre="Modifier la note de service" presentation="modale" onFermer={() => setOuvert(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              correction.lancer(() => enregistrerNote(id, d), () => setOuvert(false));
            }}
            className="px-5 py-4 text-left"
          >
            <ChampsNote key={JSON.stringify(saisie)} initial={saisie} calendrier={calendrier} />
            <Retour resultat={correction.resultat} />
            <div className="mt-4 flex justify-end">
              <button type="submit" disabled={correction.enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
                {correction.enCours ? "Enregistrement…" : "Enregistrer"}
              </button>
            </div>
          </form>
        </Fenetre>
      )}
    </div>
  );
}

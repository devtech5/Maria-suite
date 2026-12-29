"use client";

import { useState } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP, CLASSE_CHAMP_COMPACT } from "@/components/ui/primitives";
import { appliquerProgramme, enregistrerProgramme, supprimerProgramme } from "@/modules/planning/agenda-actions";
import { GENRES, MODES, SEMAINES_MAX, type GenreEvenement, type LigneProgramme, type ModeEvenement, type PorteeProgramme } from "@/modules/planning/agenda-regles";
import { LIBELLES_JOURS, minutesEnHeure } from "@/modules/planning/calcul";

export interface ProgrammeAffiche {
  id: string;
  version: number;
  nom: string;
  lignes: LigneProgramme[];
}

interface LigneSaisie {
  cle: string;
  jour: number;
  debut: string;
  fin: string;
  titre: string;
  genre: GenreEvenement;
  mode: ModeEvenement;
  lieu: string;
  livrable: string;
}

const versSaisie = (l: LigneProgramme): LigneSaisie => ({
  cle: l.cle,
  jour: l.jour,
  debut: minutesEnHeure(l.debutMinutes),
  fin: minutesEnHeure(l.finMinutes),
  titre: l.titre,
  genre: l.genre,
  mode: l.mode,
  lieu: l.lieu ?? "",
  livrable: l.livrable ?? "",
});

const SECONDAIRE = "h-cible rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";
const PRINCIPAL = "h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50";

type Edition = { id: string | null; version: number; nom: string; lignes: LigneSaisie[] };

/** Les programmes réutilisables : ceux de l'agenda de la Présidente, ou les semaines types de l'équipe. */
export function Programmes({
  portee,
  programmes,
  modeles,
  peutModifier,
  semaines = [],
}: {
  portee: PorteeProgramme;
  programmes: ProgrammeAffiche[];
  modeles: { nom: string; description: string; lignes: LigneProgramme[] }[];
  peutModifier: boolean;
  /** Lundis proposés pour appliquer un programme à l'agenda. */
  semaines?: { lundi: string; libelle: string }[];
}) {
  const [edition, setEdition] = useState<Edition | null>(null);
  const { resultat, enCours, lancer } = useOperation();

  if (edition) return <Editeur key={edition.id ?? "nouveau"} portee={portee} depart={edition} fermer={() => setEdition(null)} />;
  return (
    <>
      {peutModifier && (
        <section className="mb-5 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4">
          <h2 className="mb-3 text-sm font-semibold">{portee === "direction" ? "Nouveau programme" : "Nouvelle semaine type"}</h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setEdition({ id: null, version: 0, nom: "", lignes: [ligneVide(1, 1)] })} className={PRINCIPAL}>
              Partir de zéro
            </button>
            {modeles.map((m) => (
              <button key={m.nom} type="button" title={m.description} onClick={() => setEdition({ id: null, version: 0, nom: m.nom, lignes: m.lignes.map(versSaisie) })} className={SECONDAIRE}>
                {m.nom}
              </button>
            ))}
          </div>
        </section>
      )}
      <Retour resultat={resultat} />
      {programmes.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--filet)] p-6 text-center text-sm text-[var(--encre-faible)]">{portee === "direction" ? "Aucun programme pour l'instant." : "Aucune semaine type pour l'instant."}</p>
      ) : (
        <ul className="space-y-4">
          {programmes.map((p) => (
            <li key={p.id} className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h2 className="min-w-0 flex-1 basis-40 text-base font-semibold">{p.nom}</h2>
                {portee === "direction" && peutModifier && <Appliquer programme={p} semaines={semaines} enCours={enCours} lancer={lancer} />}
                {peutModifier && (
                  <>
                    <button type="button" onClick={() => setEdition({ id: p.id, version: p.version, nom: p.nom, lignes: p.lignes.map(versSaisie) })} className={SECONDAIRE}>
                      Modifier
                    </button>
                    <button type="button" disabled={enCours} onClick={async () => (await confirmer(`Supprimer « ${p.nom} » ?`)) && lancer(() => supprimerProgramme(p.id))} className="h-cible rounded-lg px-3 text-sm font-medium text-danger-600 hover:bg-danger-50">
                      Supprimer
                    </button>
                  </>
                )}
              </div>
              <GrilleProgramme lignes={p.lignes} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** La semaine en colonnes, lisible d'un coup d'œil ; empilée sur un téléphone. */
export function GrilleProgramme({ lignes }: { lignes: LigneProgramme[] }) {
  const jours = LIBELLES_JOURS.map((libelle, i) => ({ libelle, lignes: lignes.filter((l) => l.jour === i + 1).sort((a, b) => a.debutMinutes - b.debutMinutes) })).filter((j, i) => i < 5 || j.lignes.length > 0);
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
      {jours.map((j) => (
        <div key={j.libelle} className="min-w-0 rounded-lg bg-[var(--surface-creuse)] p-2">
          <p className="mb-1 text-xs font-bold first-letter:uppercase">{j.libelle}</p>
          <ul className="space-y-1.5">
            {j.lignes.map((l) => (
              <li key={l.cle} className="text-xs leading-snug">
                <span className="chiffres block text-[11px] text-[var(--encre-faible)]">
                  {minutesEnHeure(l.debutMinutes)} à {minutesEnHeure(l.finMinutes)}
                </span>
                {l.titre}
                {l.livrable && <span className="block text-[11px] text-or-700">Attendu : {l.livrable}</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Appliquer({ programme, semaines, enCours, lancer }: { programme: ProgrammeAffiche; semaines: { lundi: string; libelle: string }[]; enCours: boolean; lancer: ReturnType<typeof useOperation>["lancer"] }) {
  const [lundi, setLundi] = useState(semaines[0]?.lundi ?? "");
  const [nombre, setNombre] = useState(1);
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      <select value={lundi} onChange={(e) => setLundi(e.target.value)} aria-label="Première semaine" className={CLASSE_CHAMP_COMPACT}>
        {semaines.map((s) => (
          <option key={s.lundi} value={s.lundi}>
            {s.libelle}
          </option>
        ))}
      </select>
      <select value={nombre} onChange={(e) => setNombre(Number(e.target.value))} aria-label="Nombre de semaines" className={CLASSE_CHAMP_COMPACT}>
        {Array.from({ length: SEMAINES_MAX }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>
            {n} semaine{n > 1 ? "s" : ""}
          </option>
        ))}
      </select>
      <button type="button" disabled={enCours} onClick={() => lancer(() => appliquerProgramme(programme.id, lundi, nombre))} className={PRINCIPAL}>
        Appliquer
      </button>
    </span>
  );
}

const ligneVide = (jour: number, rang: number, apres?: LigneSaisie): LigneSaisie => ({
  cle: `n${Date.now().toString(36)}${rang}`,
  jour,
  debut: apres?.fin ?? "08:00",
  fin: apres && apres.fin < "17:00" ? `${String(Number(apres.fin.slice(0, 2)) + 1).padStart(2, "0")}:${apres.fin.slice(3)}` : apres ? "18:00" : "10:00",
  titre: "",
  genre: "dossiers",
  mode: "sur_place",
  lieu: "",
  livrable: "",
});

function Editeur({ portee, depart, fermer }: { portee: PorteeProgramme; depart: Edition; fermer: () => void }) {
  const [nom, setNom] = useState(depart.nom);
  const [lignes, setLignes] = useState(depart.lignes);
  const { resultat, enCours, lancer } = useOperation();
  const changer = (cle: string, r: Partial<LigneSaisie>) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...r } : l)));
  const triees = [...lignes].sort((a, b) => a.jour - b.jour || a.debut.localeCompare(b.debut));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        lancer(() => enregistrerProgramme({ id: depart.id, version: depart.version, nom, portee, lignes: triees }), fermer);
      }}
      className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4"
    >
      <Champ libelle="Nom">
        <input required minLength={2} maxLength={80} value={nom} onChange={(e) => setNom(e.target.value)} placeholder={portee === "direction" ? "Semaine ordinaire" : "Commercial BTP"} className={CLASSE_CHAMP} />
      </Champ>
      {LIBELLES_JOURS.map((libelle, i) => {
        const jour = i + 1;
        const duJour = lignes.filter((l) => l.jour === jour);
        return (
          <fieldset key={jour} className="mt-4 border-t border-[var(--filet)] pt-3">
            <legend className="float-left mb-2 mr-3 text-sm font-semibold first-letter:uppercase">{libelle}</legend>
            <button type="button" onClick={() => setLignes((ls) => [...ls, ligneVide(jour, ls.length + 1, duJour.at(-1))])} className="mb-2 text-sm font-medium text-marque-600 hover:underline">
              Ajouter
            </button>
            <ul className="clear-both space-y-3">
              {duJour.map((l) => (
                <li key={l.cle} className="grid grid-cols-2 gap-2 rounded-lg bg-[var(--surface-creuse)] p-2 md:grid-cols-12">
                  <input type="time" required value={l.debut} onChange={(e) => changer(l.cle, { debut: e.target.value })} aria-label="De" className={`${CLASSE_CHAMP} md:col-span-2`} />
                  <input type="time" required value={l.fin} onChange={(e) => changer(l.cle, { fin: e.target.value })} aria-label="À" className={`${CLASSE_CHAMP} md:col-span-2`} />
                  <input required minLength={2} maxLength={160} value={l.titre} onChange={(e) => changer(l.cle, { titre: e.target.value })} placeholder="Activité" aria-label="Activité" className={`${CLASSE_CHAMP} col-span-2 md:col-span-7`} />
                  <button type="button" onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))} aria-label={`Retirer ${l.titre || "cette ligne"}`} className="order-last col-span-2 h-cible rounded-lg text-sm text-danger-600 hover:bg-danger-50 md:order-none md:col-span-1">
                    Retirer
                  </button>
                  <select value={l.genre} onChange={(e) => changer(l.cle, { genre: e.target.value as GenreEvenement })} aria-label="Type" className={`${CLASSE_CHAMP} ${portee === "direction" ? "md:col-span-3" : "col-span-2 md:col-span-4"}`}>
                    {(Object.keys(GENRES) as GenreEvenement[]).map((g) => (
                      <option key={g} value={g}>
                        {GENRES[g]}
                      </option>
                    ))}
                  </select>
                  {portee === "direction" && (
                    <select value={l.mode} onChange={(e) => changer(l.cle, { mode: e.target.value as ModeEvenement })} aria-label="Comment" className={`${CLASSE_CHAMP} md:col-span-2`}>
                      {(Object.keys(MODES) as ModeEvenement[]).map((m) => (
                        <option key={m} value={m}>
                          {MODES[m]}
                        </option>
                      ))}
                    </select>
                  )}
                  <input maxLength={160} value={l.lieu} onChange={(e) => changer(l.cle, { lieu: e.target.value })} placeholder="Lieu" aria-label="Lieu" className={`${CLASSE_CHAMP} col-span-2 md:col-span-3`} />
                  <input maxLength={160} value={l.livrable} onChange={(e) => changer(l.cle, { livrable: e.target.value })} placeholder="Résultat attendu" aria-label="Résultat attendu" className={`${CLASSE_CHAMP} col-span-2 ${portee === "direction" ? "md:col-span-4" : "md:col-span-5"}`} />
                </li>
              ))}
            </ul>
          </fieldset>
        );
      })}
      <Retour resultat={resultat} />
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={fermer} className={SECONDAIRE}>
          Fermer
        </button>
        <button type="submit" disabled={enCours} className={PRINCIPAL}>
          {enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
}

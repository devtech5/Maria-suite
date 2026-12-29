"use client";

import { useState, type ReactNode } from "react";

import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import type { ChoixVisiteLocal } from "@/lib/hors-ligne/instantane";
import { newId } from "@/lib/ids";
import { enMicroDegres, libellePosition } from "@/modules/projets/terrain-regles";
import {
  AVIS_VISITE,
  CORPS_ETAT,
  ETATS_CONSTAT,
  LIBELLE_MODELE,
  MODELES_VISITE,
  OBJETS_VISITE,
  PIECES_USUELLES,
  PRIORITES,
  UNITES_MESURE,
  ecartLot,
  numerosPhotos,
  part,
  photosDuConstat,
  type Constat,
  type DonneesVisite,
  type Lot,
  type Travail,
} from "@/modules/projets/visites-regles";

export interface PropsEtape {
  d: DonneesVisite;
  changer: (geste: Partial<DonneesVisite> | ((d: DonneesVisite) => Partial<DonneesVisite>)) => void;
  choix: ChoixVisiteLocal;
  apercus: Record<string, string>;
  ajouterPhotos: (fichiers: File[], constatId: string | null) => Promise<void>;
  retirerPhoto: (id: string) => Promise<void>;
  aujourdhui: string;
}

const ZONE = `${CLASSE_CHAMP} h-auto! py-2.5`;
const CARTE = "rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4";
const AJOUT = "h-cible w-full rounded-lg border border-dashed border-[var(--encre-faible)] px-3.5 text-sm font-semibold text-marque-600 hover:bg-[var(--surface-creuse)] dark:text-[var(--encre)]";
const RETIRER = "min-h-11 shrink-0 px-2 text-sm font-semibold text-danger-600 hover:underline";

function Bloc({ titre, aide, children }: { titre: string; aide?: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-semibold">{titre}</legend>
      {aide && <p className="mt-0.5 text-xs text-[var(--encre-faible)]">{aide}</p>}
      <div className="mt-2">{children}</div>
    </fieldset>
  );
}

const TONS: Record<string, string> = {
  conforme: "border-valide-500 bg-valide-50 text-valide-600",
  favorable: "border-valide-500 bg-valide-50 text-valide-600",
  sous_reserve: "border-alerte-500 bg-alerte-50 text-alerte-600",
  a_reprendre: "border-danger-500 bg-danger-50 text-danger-600",
  defavorable: "border-danger-500 bg-danger-50 text-danger-600",
  urgent: "border-danger-500 bg-danger-50 text-danger-600",
};

/** Un choix parmi quelques-uns, à la taille du doigt. Retoucher le choix fait l'enlève quand `facultatif`. */
function Choix<T extends string>({ options, valeur, onChange, facultatif, nom }: { options: Record<T, string>; valeur: T | null; onChange: (v: T | null) => void; facultatif?: boolean; nom: string }) {
  return (
    <div role="group" aria-label={nom} className="flex flex-wrap gap-2">
      {(Object.entries(options) as [T, string][]).map(([cle, libelle]) => {
        const actif = cle === valeur;
        return (
          <button
            key={cle}
            type="button"
            aria-pressed={actif}
            onClick={() => onChange(actif && facultatif ? null : cle)}
            className={`min-h-11 rounded-lg border px-3 text-sm font-medium ${actif ? (TONS[cle] ?? "border-marque-600 bg-marque-600 text-white") : "border-[var(--filet)] bg-[var(--surface)]"}`}
          >
            {libelle}
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ étape 1

export function EtapeSite({ d, changer, choix, aujourdhui }: PropsEtape) {
  const [gps, setGps] = useState<"" | "recherche" | "refus" | "introuvable">("");
  const [nom, setNom] = useState("");

  const relever = () => {
    if (!navigator.geolocation) return setGps("introuvable");
    setGps("recherche");
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        setGps("");
        changer({ position: { latitudeMicro: enMicroDegres(c.latitude), longitudeMicro: enMicroDegres(c.longitude), precisionM: Math.round(c.accuracy) } });
      },
      (e) => setGps(e.code === e.PERMISSION_DENIED ? "refus" : "introuvable"),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  };

  const ajouterPresent = () => {
    const n = nom.trim();
    if (!n) return;
    const fiche = choix.equipe.find((e) => e.nom.toLowerCase() === n.toLowerCase());
    if (!d.presents.some((p) => p.nom.toLowerCase() === n.toLowerCase())) changer((x) => ({ presents: [...x.presents, { nom: fiche?.nom ?? n, fonction: fiche?.poste ?? "" }] }));
    setNom("");
  };

  return (
    <>
      <div role="group" aria-label="Modèle de rapport" className="grid grid-cols-2 gap-3">
        {MODELES_VISITE.map((m) => (
          <button key={m} type="button" aria-pressed={d.modele === m} onClick={() => changer({ modele: m })} className={`rounded-2xl border-2 bg-[var(--surface)] p-3.5 text-left ${d.modele === m ? "border-marque-600 dark:border-or" : "border-[var(--filet)]"}`}>
            <span className="block text-sm font-semibold">{LIBELLE_MODELE[m]}</span>
            <span className="mt-1 block text-xs text-[var(--encre-douce)]">{m === "court" ? "Une page environ : photos, constats, à faire, avis." : "Expertise par corps d'état, avec chiffres et pièces."}</span>
          </button>
        ))}
      </div>

      <Champ libelle="Site visité">
        <input value={d.site} onChange={(e) => changer({ site: e.target.value })} maxLength={160} placeholder="Résidence Les Palmiers, 60 villas" className={CLASSE_CHAMP} />
      </Champ>
      <Champ libelle="Lieu et repère">
        <input value={d.lieu} onChange={(e) => changer({ lieu: e.target.value })} maxLength={200} placeholder="Commune, quartier, en face de…" className={CLASSE_CHAMP} />
      </Champ>

      <Bloc titre="Position GPS">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={relever} disabled={gps === "recherche"} className="h-cible rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold disabled:opacity-50">
            {gps === "recherche" ? "Recherche du signal…" : d.position ? "Relever à nouveau" : "Relever ma position"}
          </button>
          <span className={`text-sm ${d.position ? "text-valide-600" : "text-[var(--encre-douce)]"}`}>
            {gps === "refus"
              ? "Autorisez la localisation dans le navigateur."
              : gps === "introuvable"
                ? "Position introuvable : sortez à l'air libre."
                : d.position
                  ? `${libellePosition(d.position.latitudeMicro, d.position.longitudeMicro)}${d.position.precisionM === null ? "" : `, à ${d.position.precisionM} m près`}`
                  : "À relever sur place."}
          </span>
        </div>
      </Bloc>

      <Bloc titre="Objet de la visite">
        <Choix nom="Objet de la visite" options={OBJETS_VISITE} valeur={d.objet} onChange={(v) => v && changer({ objet: v })} />
      </Bloc>

      <div className="grid gap-5 sm:grid-cols-2">
        <Champ libelle="Date de la visite">
          <input type="date" value={d.jour} max={aujourdhui} onChange={(e) => e.target.value && changer({ jour: e.target.value })} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Maître d'ouvrage">
          <input value={d.maitreOuvrage} onChange={(e) => changer({ maitreOuvrage: e.target.value })} maxLength={160} placeholder="Promoteur, propriétaire" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Contact sur place">
          <input value={d.contact} onChange={(e) => changer({ contact: e.target.value })} maxLength={160} placeholder="Nom et téléphone" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Rattacher à">
          <select
            value={d.projetId ? `p:${d.projetId}` : d.repereId ? `r:${d.repereId}` : ""}
            onChange={(e) => {
              const [genre, id] = e.target.value.split(":");
              changer({ projetId: genre === "p" ? id : null, repereId: genre === "r" ? id : null });
            }}
            className={CLASSE_CHAMP}
          >
            <option value="">Rien pour l&apos;instant</option>
            {choix.reperes.length > 0 && (
              <optgroup label="Chantiers repérés">
                {choix.reperes.map((r) => (
                  <option key={r.id} value={`r:${r.id}`}>
                    {r.libelle}
                  </option>
                ))}
              </optgroup>
            )}
            {choix.projets.length > 0 && (
              <optgroup label="Projets">
                {choix.projets.map((p) => (
                  <option key={p.id} value={`p:${p.id}`}>
                    {p.libelle}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </Champ>
      </div>

      <Bloc titre="Personnes présentes" aide="Les noms, pas seulement les fonctions.">
        {d.presents.length > 0 && (
          <ul className="mb-2 space-y-2">
            {d.presents.map((p, i) => (
              <li key={p.nom} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.nom}</span>
                <input
                  value={p.fonction}
                  onChange={(e) => changer((x) => ({ presents: x.presents.map((y, j) => (j === i ? { ...y, fonction: e.target.value } : y)) }))}
                  aria-label={`Fonction de ${p.nom}`}
                  placeholder="Fonction"
                  maxLength={120}
                  className={`${CLASSE_CHAMP} w-2/5!`}
                />
                <button type="button" onClick={() => changer((x) => ({ presents: x.presents.filter((_, j) => j !== i) }))} className={RETIRER} aria-label={`Retirer ${p.nom}`}>
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <input
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            onBlur={ajouterPresent}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                ajouterPresent();
              }
            }}
            list="visite-equipe"
            aria-label="Nom d'une personne présente"
            placeholder="Nom et prénom"
            maxLength={120}
            className={CLASSE_CHAMP}
          />
          <button type="button" onClick={ajouterPresent} className="h-cible shrink-0 rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold">
            Ajouter
          </button>
        </div>
        <datalist id="visite-equipe">
          {choix.equipe.map((e) => (
            <option key={e.nom} value={e.nom}>
              {e.poste}
            </option>
          ))}
        </datalist>
      </Bloc>
    </>
  );
}

// ------------------------------------------------------------------ étape 2

function Photos({ constatId, titre, ...p }: PropsEtape & { constatId: string | null; titre: string }) {
  const numeros = numerosPhotos(p.d);
  const miennes = p.d.photos.filter((f) => f.constatId === constatId);
  const choisir = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fichiers = [...(e.target.files ?? [])];
    e.target.value = "";
    void p.ajouterPhotos(fichiers, constatId);
  };
  const bouton = "flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 text-sm font-semibold focus-within:ring-2 focus-within:ring-marque-500";
  return (
    <div>
      {miennes.length > 0 && (
        <ul className="mb-3 space-y-2">
          {miennes.map((f) => (
            <li key={f.id} className="flex items-center gap-3">
              <span className="relative block h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-[var(--surface-creuse)]">
                {p.apercus[f.id] && (
                  // Aperçu local (blob:) ou adresse signée de courte durée.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.apercus[f.id]} alt={f.legende || `Photo ${numeros.get(f.id)}`} className="size-full object-cover" />
                )}
                <span className="absolute left-1 top-1 rounded bg-nuit px-1.5 text-xs font-bold text-white">{numeros.get(f.id)}</span>
              </span>
              <input
                value={f.legende}
                onChange={(e) => p.changer((x) => ({ photos: x.photos.map((y) => (y.id === f.id ? { ...y, legende: e.target.value } : y)) }))}
                aria-label={`Légende de la photo ${numeros.get(f.id)}`}
                placeholder="Légende"
                maxLength={200}
                className={CLASSE_CHAMP}
              />
              <button type="button" onClick={() => void p.retirerPhoto(f.id)} className={RETIRER} aria-label={`Retirer la photo ${numeros.get(f.id)}`}>
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <label className={bouton}>
          Prendre une photo
          <input type="file" accept="image/*" capture="environment" onChange={choisir} className="sr-only" aria-label={`Prendre une photo : ${titre}`} />
        </label>
        <label className={bouton}>
          Choisir
          <input type="file" accept="image/*" multiple onChange={choisir} className="sr-only" aria-label={`Choisir des photos : ${titre}`} />
        </label>
      </div>
    </div>
  );
}

const constatVide = (corps: string, ouvrage = ""): Constat => ({ id: newId(), corps, ouvrage, etat: null, note: "", mesures: [] });

export function EtapeConstats(p: PropsEtape) {
  const { d, changer } = p;
  const complet = d.modele === "complet";
  const [corps, setCorps] = useState(Object.keys(CORPS_ETAT)[d.objet === "terrain" ? 5 : 0]);
  const visibles = complet ? d.constats.filter((c) => (c.corps || corps) === corps) : d.constats;
  const poses = new Set(visibles.map((c) => c.ouvrage));
  const ajouter = (c: Constat) => changer((x) => ({ constats: [...x.constats, c] }));

  return (
    <>
      <Bloc titre="Vues d'ensemble" aide="La première photo illustre la couverture du rapport complet.">
        <Photos {...p} constatId={null} titre="vue d'ensemble" />
      </Bloc>

      {complet && (
        <div role="group" aria-label="Corps d'état" className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {Object.keys(CORPS_ETAT).map((c) => {
            const n = d.constats.filter((x) => x.corps === c).length;
            return (
              <button key={c} type="button" aria-pressed={c === corps} onClick={() => setCorps(c)} className={`min-h-11 shrink-0 rounded-lg border px-3 text-sm font-semibold ${c === corps ? "border-marque-600 bg-marque-600 text-white" : "border-[var(--filet)] bg-[var(--surface)]"}`}>
                {c}
                {n > 0 && ` (${n})`}
              </button>
            );
          })}
        </div>
      )}

      {visibles.map((c, i) => (
        <CarteConstat key={c.id} {...p} c={c} rang={i + 1} />
      ))}

      {complet ? (
        <Bloc titre="Ajouter un ouvrage">
          <div className="flex flex-wrap gap-2">
            {CORPS_ETAT[corps]
              .filter((o) => !poses.has(o))
              .map((o) => (
                <button key={o} type="button" onClick={() => ajouter(constatVide(corps, o))} className="min-h-11 rounded-lg border border-dashed border-[var(--encre-faible)] px-3 text-sm">
                  + {o}
                </button>
              ))}
            <button type="button" onClick={() => ajouter(constatVide(corps))} className="min-h-11 rounded-lg border border-dashed border-[var(--encre-faible)] px-3 text-sm font-semibold">
              + Autre
            </button>
          </div>
        </Bloc>
      ) : (
        <button type="button" onClick={() => ajouter(constatVide(""))} className={AJOUT}>
          + Ajouter un constat
        </button>
      )}
    </>
  );
}

function CarteConstat({ c, rang, ...p }: PropsEtape & { c: Constat; rang: number }) {
  const { d, changer } = p;
  const complet = d.modele === "complet";
  const maj = (m: Partial<Constat>) => changer((x) => ({ constats: x.constats.map((y) => (y.id === c.id ? { ...y, ...m } : y)) }));
  const retirer = () =>
    changer((x) => ({
      constats: x.constats.filter((y) => y.id !== c.id),
      travaux: x.travaux.filter((t) => t.constatId !== c.id),
      // La photo reste au rapport, en vue d'ensemble : on ne perd pas une preuve en retirant un texte.
      photos: x.photos.map((f) => (f.constatId === c.id ? { ...f, constatId: null } : f)),
    }));
  return (
    <section className={`${CARTE} space-y-3`} aria-label={c.ouvrage || `Constat ${rang}`}>
      <div className="flex items-center gap-2">
        {complet ? (
          <input value={c.ouvrage} onChange={(e) => maj({ ouvrage: e.target.value })} aria-label="Ouvrage" placeholder="Ouvrage" maxLength={120} className={`${CLASSE_CHAMP} font-semibold`} />
        ) : (
          <h3 className="flex-1 text-sm font-semibold">Constat {rang}</h3>
        )}
        <button type="button" onClick={retirer} className={RETIRER}>
          Retirer
        </button>
      </div>
      <Choix nom="État" options={ETATS_CONSTAT} valeur={c.etat} facultatif onChange={(etat) => maj({ etat })} />
      <textarea value={c.note} onChange={(e) => maj({ note: e.target.value })} aria-label="Ce qui est constaté" placeholder="Ce qui est constaté, et où" rows={2} maxLength={2000} className={ZONE} />
      {complet && (
        <div className="space-y-2">
          {c.mesures.map((m, i) => {
            const majMesure = (v: Partial<typeof m>) => maj({ mesures: c.mesures.map((y, j) => (j === i ? { ...y, ...v } : y)) });
            return (
              <div key={i} className="flex items-center gap-2">
                <input value={m.libelle} onChange={(e) => majMesure({ libelle: e.target.value })} aria-label="Nom de la mesure" placeholder="Profondeur" maxLength={60} className={`${CLASSE_CHAMP} min-w-0 flex-1`} />
                <input value={m.valeur} onChange={(e) => majMesure({ valeur: e.target.value })} aria-label="Valeur" inputMode="decimal" placeholder="0,60" maxLength={20} className={`${CLASSE_CHAMP} chiffres w-20!`} />
                <select value={m.unite} onChange={(e) => majMesure({ unite: e.target.value as typeof m.unite })} aria-label="Unité" className={`${CLASSE_CHAMP} w-20! px-2!`}>
                  {UNITES_MESURE.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
                <button type="button" onClick={() => maj({ mesures: c.mesures.filter((_, j) => j !== i) })} className="min-h-11 min-w-8 text-lg text-danger-600" aria-label="Retirer la mesure">
                  ×
                </button>
              </div>
            );
          })}
          {c.mesures.length < 10 && (
            <button type="button" onClick={() => maj({ mesures: [...c.mesures, { libelle: "", valeur: "", unite: "m" }] })} className="min-h-11 text-sm font-semibold text-marque-600 hover:underline dark:text-[var(--encre)]">
              + Ajouter une mesure
            </button>
          )}
        </div>
      )}
      <Photos {...p} constatId={c.id} titre={c.ouvrage || `constat ${rang}`} />
    </section>
  );
}

// ------------------------------------------------------------------ étape 3

const nombre = (v: string) => Math.min(100_000, Number(v.replace(/\D/g, "").slice(0, 6)) || 0);
const STADES = ["Fondation", "Murs montés", "Dalle coffrée", "Dalle décoffrée", "Crépi extérieur", "Crépi intérieur", "Non commencé"];

export function EtapeChiffres({ d, changer }: PropsEtape) {
  const maj = (id: string, m: Partial<Lot>) => changer((x) => ({ lots: x.lots.map((l) => (l.id === id ? { ...l, ...m } : l)) }));
  return (
    <>
      <p className="text-sm text-[var(--encre-douce)]">Comptez les ouvrages par stade : l&apos;application calcule les parts et signale un total qui ne tombe pas juste. Étape facultative.</p>
      {d.lots.map((l) => {
        const ecart = ecartLot(l);
        return (
          <section key={l.id} className={`${CARTE} space-y-2`} aria-label={l.type || "Type d'ouvrage"}>
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Champ libelle="Type d'ouvrage">
                  <input value={l.type} onChange={(e) => maj(l.id, { type: e.target.value })} placeholder="Villas basses" maxLength={120} className={CLASSE_CHAMP} />
                </Champ>
              </div>
              <div className="w-24 shrink-0">
                <Champ libelle="Total">
                  <input value={l.total || ""} onChange={(e) => maj(l.id, { total: nombre(e.target.value) })} inputMode="numeric" className={`${CLASSE_CHAMP} chiffres`} />
                </Champ>
              </div>
            </div>
            {l.stades.map((s, i) => {
              const majStade = (v: Partial<typeof s>) => maj(l.id, { stades: l.stades.map((y, j) => (j === i ? { ...y, ...v } : y)) });
              return (
                <div key={i} className="flex items-center gap-2">
                  <input value={s.libelle} onChange={(e) => majStade({ libelle: e.target.value })} list="visite-stades" aria-label="Stade" placeholder="Stade" maxLength={80} className={`${CLASSE_CHAMP} min-w-0 flex-1`} />
                  <input value={s.nombre || ""} onChange={(e) => majStade({ nombre: nombre(e.target.value) })} inputMode="numeric" aria-label={`Nombre : ${s.libelle || "stade"}`} placeholder="0" className={`${CLASSE_CHAMP} chiffres w-20!`} />
                  <span className="chiffres w-12 shrink-0 text-right text-sm text-[var(--encre-douce)]">{part(s.nombre, l.total) === null ? "" : `${part(s.nombre, l.total)} %`}</span>
                  <button type="button" onClick={() => maj(l.id, { stades: l.stades.filter((_, j) => j !== i) })} className="min-h-11 min-w-8 text-lg text-danger-600" aria-label="Retirer le stade">
                    ×
                  </button>
                </div>
              );
            })}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {l.stades.length < 12 && (
                <button type="button" onClick={() => maj(l.id, { stades: [...l.stades, { libelle: "", nombre: 0 }] })} className="min-h-11 text-sm font-semibold text-marque-600 hover:underline dark:text-[var(--encre)]">
                  + Ajouter un stade
                </button>
              )}
              <button type="button" onClick={() => changer((x) => ({ lots: x.lots.filter((y) => y.id !== l.id) }))} className={RETIRER}>
                Retirer
              </button>
            </div>
            {l.total > 0 && l.stades.length > 0 && (
              <p className={`text-sm font-semibold ${ecart === 0 ? "text-valide-600" : "text-alerte-600"}`}>
                {ecart === 0 ? `${l.total} sur ${l.total}, le compte est bon.` : ecart > 0 ? `${l.total - ecart} sur ${l.total} : il en manque ${ecart}.` : `${l.total - ecart} pour ${l.total} : ${-ecart} de trop, ou des stades qui se recouvrent.`}
              </p>
            )}
          </section>
        );
      })}
      <datalist id="visite-stades">
        {STADES.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <button type="button" onClick={() => changer((x) => ({ lots: [...x.lots, { id: newId(), type: "", total: 0, stades: [{ libelle: "", nombre: 0 }] }] }))} className={AJOUT}>
        + Ajouter un type d&apos;ouvrage
      </button>
    </>
  );
}

// ------------------------------------------------------------------ étape 4

export function EtapeSuites({ d, changer }: PropsEtape) {
  const [autre, setAutre] = useState("");
  const maj = (id: string, m: Partial<Travail>) => changer((x) => ({ travaux: x.travaux.map((t) => (t.id === id ? { ...t, ...m } : t)) }));
  const ajouterPiece = () => {
    const nom = autre.trim();
    if (nom && !d.pieces.includes(nom)) changer((x) => ({ pieces: [...x.pieces, nom] }));
    setAutre("");
  };
  return (
    <>
      <Bloc titre="Travail à faire" aide="Chaque point « À reprendre » arrive ici tout seul.">
        <div className="space-y-3">
          {d.travaux.map((t) => {
            const photos = t.constatId ? photosDuConstat(d, t.constatId) : "";
            return (
              <section key={t.id} className={`${CARTE} space-y-3`}>
                <textarea value={t.libelle} onChange={(e) => maj(t.id, { libelle: e.target.value })} aria-label="Travail à faire" rows={2} maxLength={300} className={ZONE} />
                {photos && <p className="text-xs text-[var(--encre-faible)]">Photo {photos}</p>}
                <Choix nom="Priorité" options={PRIORITES} valeur={t.priorite} onChange={(v) => v && maj(t.id, { priorite: v })} />
                <div className="grid grid-cols-2 gap-2">
                  <input value={t.par} onChange={(e) => maj(t.id, { par: e.target.value })} aria-label="Qui s'en charge" placeholder="Qui s'en charge" maxLength={120} className={CLASSE_CHAMP} />
                  <input type="date" value={t.echeance} onChange={(e) => maj(t.id, { echeance: e.target.value })} aria-label="Pour le" className={CLASSE_CHAMP} />
                </div>
                {!t.constatId && (
                  <button type="button" onClick={() => changer((x) => ({ travaux: x.travaux.filter((y) => y.id !== t.id) }))} className={RETIRER}>
                    Retirer
                  </button>
                )}
              </section>
            );
          })}
          <button type="button" onClick={() => changer((x) => ({ travaux: [...x.travaux, { id: newId(), constatId: null, libelle: "", priorite: "normal", par: "", echeance: "" }] }))} className={AJOUT}>
            + Ajouter un travail
          </button>
        </div>
      </Bloc>

      <Bloc titre="Pièces à demander" aide="Elles restent suivies jusqu'à leur réception.">
        <ul className={`${CARTE} divide-y divide-[var(--filet)] py-1!`}>
          {[...new Set([...PIECES_USUELLES, ...d.pieces])].map((nom) => (
            <li key={nom}>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" checked={d.pieces.includes(nom)} onChange={(e) => changer((x) => ({ pieces: e.target.checked ? [...x.pieces, nom] : x.pieces.filter((y) => y !== nom) }))} className="size-5 shrink-0 accent-marque-600" />
                {nom}
              </label>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <input value={autre} onChange={(e) => setAutre(e.target.value)} onBlur={ajouterPiece} aria-label="Autre pièce" placeholder="Autre pièce" maxLength={160} className={CLASSE_CHAMP} />
          <button type="button" onClick={ajouterPiece} className="h-cible shrink-0 rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold">
            Ajouter
          </button>
        </div>
      </Bloc>
    </>
  );
}

// ------------------------------------------------------------------ étape 5

export function EtapeAvis({ d, changer }: PropsEtape) {
  return (
    <>
      <Bloc titre="Avis du pôle BTP">
        <Choix nom="Avis" options={AVIS_VISITE} valeur={d.avis} onChange={(avis) => changer({ avis })} />
      </Bloc>
      <Champ libelle="Conclusion">
        <textarea value={d.conclusion} onChange={(e) => changer({ conclusion: e.target.value })} rows={5} maxLength={4000} placeholder="Ce qu'il faut retenir, et ce qui conditionne la suite." className={ZONE} />
      </Champ>
      <label className={`${CARTE} flex items-start gap-3 text-sm`}>
        <input type="checkbox" checked={d.recommandations} onChange={(e) => changer({ recommandations: e.target.checked })} className="mt-0.5 size-5 shrink-0 accent-marque-600" />
        <span>
          <span className="block font-semibold">Joindre les recommandations générales</span>
          <span className="block text-xs text-[var(--encre-douce)]">Le texte de la maison sur la gestion d&apos;un ouvrage, en annexe. Rien à retaper.</span>
        </span>
      </label>
      <p className="text-xs text-[var(--encre-faible)]">Vous signerez le rapport juste après l&apos;avoir transmis. Le responsable de projets le relit, puis signe à son tour.</p>
    </>
  );
}

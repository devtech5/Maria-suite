"use client";

import { useMemo, useState } from "react";

import { CLASSE_CHAMP, Pastille } from "@/components/ui/primitives";
import { ajouterSaisie, retirerSaisie } from "@/lib/hors-ligne/base-locale";
import type { ChantierLocal, PageJournalLocale } from "@/lib/hors-ligne/instantane";
import { heureDans, jourDans, type DonneesJournal, type Mutation } from "@/lib/hors-ligne/regles";
import { newId } from "@/lib/ids";

import type { DonneesEcran } from "./ecran";

export const CLASSE_CARTE = "rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm";
export const CLASSE_BOUTON_SECONDAIRE =
  "inline-flex h-9 items-center justify-center rounded-lg border border-[var(--filet)] px-3 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";
export const CLASSE_BOUTON_PRINCIPAL =
  "inline-flex h-10 items-center justify-center rounded-xl bg-marque-600 px-4 text-sm font-bold text-white hover:bg-marque-700 disabled:opacity-50";

const dateCourte = (jour: string) => jour.split("-").reverse().join("/");
const heureDe = (iso: string, fuseau: string) => heureDans(fuseau, new Date(iso));

/** Quantité en millièmes, rendue comme on la saisit (« 2.5 »). */
function quantiteSaisie(milliemes: number): string {
  const reste = milliemes % 1000;
  return reste === 0 ? String(milliemes / 1000) : `${Math.floor(milliemes / 1000)}.${String(reste).padStart(3, "0").replace(/0+$/, "")}`;
}

export function OngletChantiers({ donnees }: { donnees: DonneesEcran }) {
  const { inst } = donnees;
  const [choisi, setChoisi] = useState(inst.chantiers[0]?.id ?? "");
  const chantier = inst.chantiers.find((c) => c.id === choisi) ?? inst.chantiers[0];
  if (!chantier) return null;

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Chantier</span>
        <select value={chantier.id} onChange={(e) => setChoisi(e.target.value)} className={CLASSE_CHAMP}>
          {inst.chantiers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} · {c.nom}
            </option>
          ))}
        </select>
      </label>
      {chantier.rediger && <JournalDuJour key={`j-${chantier.id}`} chantier={chantier} donnees={donnees} />}
      {chantier.pointer && <Pointage key={`p-${chantier.id}`} chantier={chantier} donnees={donnees} />}
      <PagesRecentes chantier={chantier} libelles={inst.libelles.statutsJournal} meteos={inst.libelles.meteos} />
    </div>
  );
}

// ------------------------------------------------------------------ journal

function JournalDuJour({ chantier, donnees }: { chantier: ChantierLocal; donnees: DonneesEcran }) {
  const { inst, saisies } = donnees;
  const jour = jourDans(inst.fuseau, new Date());
  // La page connue du serveur ne vaut que pour le jour de l'instantané.
  const page: PageJournalLocale | null = inst.jour === jour ? chantier.pageDuJour : null;
  const enFile = saisies.find(
    (s) => s.mutation.type === "journal.enregistrer" && s.mutation.donnees.projetId === chantier.id && s.mutation.donnees.jour === jour,
  ) as { mutation: Extract<Mutation, { type: "journal.enregistrer" }>; etat: string } | undefined;
  const depart: DonneesJournal = enFile?.mutation.donnees ?? {
    projetId: chantier.id,
    jour,
    meteo: page?.meteo ?? "",
    arretIntemperies: page?.arretIntemperies ?? false,
    effectifOuvriers: String(page?.effectifOuvriers ?? ""),
    effectifEncadrement: String(page?.effectifEncadrement ?? ""),
    effectifSousTraitants: String(page?.effectifSousTraitants ?? ""),
    travauxRealises: page?.travauxRealises ?? "",
    avancement: page?.avancement === null || page?.avancement === undefined ? "" : String(page.avancement),
    epiConformes: page?.epiConformes === true ? "oui" : page?.epiConformes === false ? "non" : "",
    securite: page?.securite ?? "",
    incidents: page?.incidents ?? "",
    decisions: page?.decisions ?? "",
    observations: page?.observations ?? "",
    materiels: (page?.materiels ?? []).map((m) => ({ sens: m.sens, designation: m.designation, quantite: quantiteSaisie(m.quantite), unite: m.unite, reference: m.reference ?? "" })),
    soumettre: false,
  };
  const [retour, setRetour] = useState<string | null>(null);
  const figee = page?.statut === "valide";

  async function enregistrer(d: FormData) {
    const texte = (c: string) => String(d.get(c) ?? "").trim();
    const soumettre = texte("soumettre") === "1";
    if (soumettre && !texte("travauxRealises")) return setRetour("Décrivez les travaux réalisés avant de soumettre la page.");
    const nouvelles: DonneesJournal = {
      ...depart,
      meteo: texte("meteo"),
      arretIntemperies: texte("arretIntemperies") === "1",
      effectifOuvriers: texte("effectifOuvriers"),
      effectifEncadrement: texte("effectifEncadrement"),
      effectifSousTraitants: texte("effectifSousTraitants"),
      travauxRealises: texte("travauxRealises"),
      avancement: texte("avancement"),
      epiConformes: (texte("epiConformes") as DonneesJournal["epiConformes"]) || "",
      securite: texte("securite"),
      incidents: texte("incidents"),
      decisions: texte("decisions"),
      observations: texte("observations"),
      soumettre,
      forcer: false,
    };
    // Une seule saisie par page et par jour : la nouvelle remplace celle en attente.
    const baseVersion = enFile ? enFile.mutation.baseVersion : (page?.version ?? null);
    if (enFile) await retirerSaisie(enFile.mutation.id);
    const m = await ajouterSaisie({ type: "journal.enregistrer", baseVersion, donnees: nouvelles });
    setRetour(m ? (soumettre ? "Page gardée sur l'appareil : elle sera soumise au retour du réseau." : "Page gardée sur l'appareil, à envoyer.") : "L'appareil est verrouillé : rouvrez le mode hors ligne.");
  }

  return (
    <section className={CLASSE_CARTE}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Journal du {dateCourte(jour)}</h2>
        {enFile ? <Pastille ton="alerte">À envoyer</Pastille> : page ? <Pastille>{donnees.inst.libelles.statutsJournal[page.statut] ?? page.statut}</Pastille> : null}
      </div>
      {page?.commentaire && page.statut === "a_reprendre" && <p className="mt-2 rounded-lg bg-alerte-50 px-3 py-2 text-sm text-alerte-600">À reprendre : {page.commentaire}</p>}
      {figee ? (
        <p className="mt-3 text-sm text-[var(--encre-douce)]">Cette page est validée : elle ne se modifie plus.</p>
      ) : (
        <form action={enregistrer} className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Météo</span>
            <select name="meteo" defaultValue={depart.meteo} className={CLASSE_CHAMP}>
              <option value="">—</option>
              {donnees.inst.libelles.meteos.map((m) => (
                <option key={m.cle} value={m.cle}>
                  {m.libelle}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-end gap-2 pb-2 text-sm">
            <input type="checkbox" name="arretIntemperies" value="1" defaultChecked={depart.arretIntemperies} className="size-4" />
            Arrêt pour intempéries
          </label>
          {(
            [
              ["effectifOuvriers", "Ouvriers"],
              ["effectifEncadrement", "Encadrement"],
              ["effectifSousTraitants", "Sous-traitants"],
              ["avancement", "Avancement (%)"],
            ] as const
          ).map(([nom, libelle]) => (
            <label key={nom} className="block">
              <span className="mb-1 block text-sm font-medium">{libelle}</span>
              <input name={nom} inputMode="numeric" pattern="\d*" defaultValue={depart[nom]} className={CLASSE_CHAMP} />
            </label>
          ))}
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-sm font-medium">Travaux réalisés</span>
            <textarea name="travauxRealises" rows={3} defaultValue={depart.travauxRealises} className={`${CLASSE_CHAMP} h-auto py-2`} />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">EPI conformes</span>
            <select name="epiConformes" defaultValue={depart.epiConformes} className={CLASSE_CHAMP}>
              <option value="">—</option>
              <option value="oui">Oui</option>
              <option value="non">Non</option>
            </select>
          </label>
          {(
            [
              ["securite", "Sécurité"],
              ["incidents", "Incidents"],
              ["decisions", "Décisions"],
              ["observations", "Observations"],
            ] as const
          ).map(([nom, libelle]) => (
            <label key={nom} className="block sm:col-span-2">
              <span className="mb-1 block text-sm font-medium">{libelle}</span>
              <textarea name={nom} rows={2} defaultValue={depart[nom]} className={`${CLASSE_CHAMP} h-auto py-2`} />
            </label>
          ))}
          <p className="text-xs text-[var(--encre-faible)] sm:col-span-2">Photos et matériel se saisissent en ligne : ceux déjà enregistrés sont gardés.</p>
          {retour && (
            <p role="status" className="rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-sm sm:col-span-2">
              {retour}
            </p>
          )}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="submit" name="soumettre" value="" className={CLASSE_BOUTON_SECONDAIRE}>
              Enregistrer
            </button>
            <button type="submit" name="soumettre" value="1" className={CLASSE_BOUTON_PRINCIPAL}>
              Soumettre au conducteur
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

// ----------------------------------------------------------------- pointage

interface PresenceAffichee {
  id: string;
  nom: string;
  arrivee: string;
  depart: string | null;
  locale: boolean;
}

function Pointage({ chantier, donnees }: { chantier: ChantierLocal; donnees: DonneesEcran }) {
  const { inst, saisies } = donnees;
  const jour = jourDans(inst.fuseau, new Date());
  const [retour, setRetour] = useState<string | null>(null);

  const presences = useMemo<PresenceAffichee[]>(() => {
    const liste: PresenceAffichee[] = (inst.jour === jour ? chantier.presences : []).map((p) => ({
      id: p.id,
      nom: p.nom,
      arrivee: heureDe(p.arrivee, inst.fuseau),
      depart: p.depart ? heureDe(p.depart, inst.fuseau) : null,
      locale: false,
    }));
    for (const s of saisies) {
      const m = s.mutation;
      if (m.type === "presence.arrivee" && m.donnees.projetId === chantier.id && m.donnees.jour === jour) {
        const w = inst.intervenants.find((i) => i.id === m.donnees.workerId);
        liste.push({ id: m.donnees.presenceId, nom: w?.nom ?? "Intervenant", arrivee: m.donnees.heure, depart: null, locale: true });
      }
    }
    for (const s of saisies) {
      const m = s.mutation;
      if (m.type === "presence.depart" && m.donnees.projetId === chantier.id) {
        const p = liste.find((l) => l.id === m.donnees.presenceId);
        if (p) {
          p.depart = m.donnees.heure;
          p.locale = true;
        }
      }
    }
    return liste;
  }, [chantier, inst, jour, saisies]);

  const presents = new Set(
    [
      ...(inst.jour === jour ? chantier.presences.map((p) => p.workerId) : []),
      ...saisies.flatMap((s) => (s.mutation.type === "presence.arrivee" && s.mutation.donnees.projetId === chantier.id && s.mutation.donnees.jour === jour ? [s.mutation.donnees.workerId] : [])),
    ],
  );
  const libres = inst.intervenants.filter((w) => !presents.has(w.id));

  async function arrivee(d: FormData) {
    const workerId = String(d.get("workerId") ?? "");
    const heure = String(d.get("heure") ?? "");
    if (!workerId) return setRetour("Choisissez un intervenant.");
    const m = await ajouterSaisie({ type: "presence.arrivee", baseVersion: null, donnees: { projetId: chantier.id, jour, presenceId: newId(), workerId, heure } });
    setRetour(m ? "Arrivée gardée sur l'appareil." : "L'appareil est verrouillé.");
  }

  async function depart(presenceId: string, fraction: number) {
    const heure = heureDans(inst.fuseau, new Date());
    const m = await ajouterSaisie({ type: "presence.depart", baseVersion: null, donnees: { projetId: chantier.id, presenceId, heure, fraction } });
    setRetour(m ? "Départ gardé sur l'appareil." : "L'appareil est verrouillé.");
  }

  return (
    <section className={CLASSE_CARTE}>
      <h2 className="font-semibold">Pointage du {dateCourte(jour)}</h2>
      <form action={arrivee} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="block min-w-48 flex-1">
          <span className="mb-1 block text-sm font-medium">Intervenant</span>
          <select name="workerId" className={CLASSE_CHAMP} defaultValue="">
            <option value="">Choisir…</option>
            {libres.map((w) => (
              <option key={w.id} value={w.id}>
                {w.nom} · {w.qualification}
              </option>
            ))}
          </select>
        </label>
        <label className="block w-28">
          <span className="mb-1 block text-sm font-medium">Arrivée</span>
          <input name="heure" type="time" required defaultValue={heureDans(inst.fuseau, new Date())} className={CLASSE_CHAMP} />
        </label>
        <button type="submit" className={CLASSE_BOUTON_PRINCIPAL}>
          Pointer l&apos;arrivée
        </button>
      </form>
      {retour && (
        <p role="status" className="mt-3 rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-sm">
          {retour}
        </p>
      )}
      <ul className="mt-3 divide-y divide-[var(--filet)]">
        {presences.length === 0 && <li className="py-2 text-sm text-[var(--encre-faible)]">Personne n&apos;est encore pointé aujourd&apos;hui.</li>}
        {presences.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>
              <strong>{p.nom}</strong> · {p.arrivee}
              {p.depart ? ` → ${p.depart}` : ""} {p.locale && <Pastille ton="alerte">À envoyer</Pastille>}
            </span>
            {!p.depart && (
              <span className="flex gap-1">
                {inst.libelles.fractions.map((f) => (
                  <button key={f.valeur} type="button" onClick={() => void depart(p.id, f.valeur)} className={CLASSE_BOUTON_SECONDAIRE}>
                    Départ · {f.libelle}
                  </button>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ----------------------------------------------------------- pages récentes

function PagesRecentes({ chantier, libelles, meteos }: { chantier: ChantierLocal; libelles: Record<string, string>; meteos: { cle: string; libelle: string }[] }) {
  if (chantier.journaux.length === 0) return null;
  return (
    <section className={CLASSE_CARTE}>
      <h2 className="font-semibold">Pages récentes du journal</h2>
      <ul className="mt-2 divide-y divide-[var(--filet)] text-sm">
        {chantier.journaux.map((j) => (
          <li key={j.jour} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              <strong>{dateCourte(j.jour)}</strong> · {meteos.find((m) => m.cle === j.meteo)?.libelle ?? "—"} · {j.effectif} pers.
              {j.avancement !== null ? ` · ${j.avancement} %` : ""}
              {j.redacteur ? ` · ${j.redacteur}` : ""}
            </span>
            <Pastille ton={j.statut === "valide" ? "valide" : j.statut === "a_reprendre" ? "alerte" : "neutre"}>{libelles[j.statut] ?? j.statut}</Pastille>
          </li>
        ))}
      </ul>
    </section>
  );
}

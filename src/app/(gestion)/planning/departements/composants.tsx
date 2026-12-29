"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP, Tableau, Td, Th } from "@/components/ui/primitives";
import { agirSurPlanning, creerPlanning, enregistrerPlanning, supprimerPlanning } from "@/modules/planning/agenda-actions";
import type { GesteDepartement } from "@/modules/planning/departement-regles";

interface Option {
  id: string;
  nom: string;
}

const SECONDAIRE = "h-cible rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";
const PRINCIPAL = "h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50";

export function NouveauPlanning({ services, parDefaut, projets, debut, fin }: { services: { id: string; libelle: string }[]; parDefaut: string; projets: Option[]; debut: string; fin: string }) {
  const routeur = useRouter();
  return (
    <FormulaireRepliable
      libelle="Nouveau planning"
      titre="Proposer un planning"
      valider="Continuer"
      action={async (d) => {
        const r = await creerPlanning(d);
        if (r.ok && r.id) routeur.push(`/planning/departements/${r.id}`);
        return r;
      }}
    >
      <div className="grid gap-4 text-left sm:grid-cols-2">
        <Champ libelle="Département">
          <select name="serviceId" defaultValue={parDefaut} className={CLASSE_CHAMP}>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.libelle}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Titre">
          <input name="titre" required minLength={2} maxLength={160} placeholder="Semaine de coulage" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Du">
          <input type="date" name="debut" required defaultValue={debut} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Au">
          <input type="date" name="fin" required defaultValue={fin} className={CLASSE_CHAMP} />
        </Champ>
        <div className="sm:col-span-2">
          <ChoixProjets projets={projets} />
        </div>
      </div>
    </FormulaireRepliable>
  );
}

function ChoixProjets({ projets, choisis, changer }: { projets: Option[]; choisis?: string[]; changer?: (ids: string[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Projets lancés</legend>
      <div className="grid max-h-44 gap-x-4 overflow-y-auto rounded-lg border border-[var(--filet)] p-2 sm:grid-cols-2">
        {projets.map((p) => (
          <label key={p.id} className="flex items-center gap-2 py-1 text-sm">
            <input
              type="checkbox"
              name="projetIds"
              value={p.id}
              className="size-4"
              {...(choisis && changer ? { checked: choisis.includes(p.id), onChange: (e: React.ChangeEvent<HTMLInputElement>) => changer(e.target.checked ? [...choisis, p.id] : choisis.filter((x) => x !== p.id)) } : { defaultChecked: projets.length === 1 })}
            />
            {p.nom}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface LigneAffichee {
  jour: string;
  debut: string;
  fin: string;
  activite: string;
  lieu: string;
  surTerrain: boolean;
  titreJour: string;
  projet: string;
  qui: string;
}

export function LignesPlanning({ lignes }: { lignes: LigneAffichee[] }) {
  return (
    <Tableau>
      <thead>
        <tr>
          <Th>Jour</Th>
          <Th>Heures</Th>
          <Th>Projet</Th>
          <Th>Activité</Th>
          <Th>Qui</Th>
          <Th>Lieu</Th>
        </tr>
      </thead>
      <tbody>
        {lignes.map((l, i) => (
          <tr key={i}>
            <Td fort>{l.titreJour}</Td>
            <Td chiffres>{l.debut ? `${l.debut} à ${l.fin}` : "Journée"}</Td>
            <Td>{l.projet}</Td>
            <Td>{l.activite}</Td>
            <Td>{l.qui}</Td>
            <Td>{[l.lieu, l.surTerrain ? "terrain" : null].filter(Boolean).join(", ")}</Td>
          </tr>
        ))}
      </tbody>
    </Tableau>
  );
}

export function GestesPlanning({ id, version, gestes, valide }: { id: string; version: number; gestes: GesteDepartement[]; valide: boolean }) {
  const { resultat, enCours, lancer } = useOperation();
  const renvoyer = async () => {
    const motif = await saisir({
      titre: valide ? "Rouvrir ce planning ?" : "Renvoyer au département",
      detail: valide ? "Il quitte le planning commun jusqu'à sa prochaine validation." : undefined,
      libelle: "Ce qu'il faut corriger",
      minimum: 3,
      maximum: 1000,
      action: valide ? "Rouvrir" : "Renvoyer",
    });
    if (motif) lancer(() => agirSurPlanning(id, version, "renvoyer", motif));
  };
  return (
    <div className="flex flex-col items-end">
      <div className="flex gap-2">
        {gestes.includes("renvoyer") && (
          <button type="button" disabled={enCours} onClick={renvoyer} className={SECONDAIRE}>
            {valide ? "Rouvrir" : "Renvoyer"}
          </button>
        )}
        {gestes.includes("valider") && (
          <button type="button" disabled={enCours} onClick={() => lancer(() => agirSurPlanning(id, version, "valider", null))} className={PRINCIPAL}>
            Valider le planning
          </button>
        )}
      </div>
      <Retour resultat={resultat} />
    </div>
  );
}

interface LigneSaisie {
  jour: string;
  debut: string;
  fin: string;
  projetId: string;
  activite: string;
  userId: string;
  lieu: string;
  surTerrain: boolean;
}
type LigneCle = LigneSaisie & { cle: number };

export function EditeurPlanning({
  id,
  version,
  depart,
  projets,
  membres,
  brouillon,
}: {
  id: string;
  version: number;
  depart: { titre: string; debut: string; fin: string; projetIds: string[]; lignes: LigneSaisie[] };
  projets: Option[];
  membres: { userId: string; nom: string }[];
  brouillon: boolean;
}) {
  const [titre, setTitre] = useState(depart.titre);
  const [debut, setDebut] = useState(depart.debut);
  const [fin, setFin] = useState(depart.fin);
  const [projetIds, setProjetIds] = useState(depart.projetIds);
  const [lignes, setLignes] = useState<LigneCle[]>(() => depart.lignes.map((l, cle) => ({ ...l, cle })));
  const [suivante, setSuivante] = useState(depart.lignes.length);
  const { resultat, enCours, lancer } = useOperation();
  const routeur = useRouter();
  const changer = (cle: number, r: Partial<LigneSaisie>) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...r } : l)));
  const choisis = projets.filter((p) => projetIds.includes(p.id));

  const ajouter = () => {
    const modele = lignes.at(-1);
    setLignes((ls) => [...ls, { cle: suivante, jour: modele?.jour ?? debut, debut: modele?.debut ?? "08:00", fin: modele?.fin ?? "12:00", projetId: modele?.projetId ?? choisis[0]?.id ?? "", activite: "", userId: "", lieu: modele?.lieu ?? "", surTerrain: modele?.surTerrain ?? true }]);
    setSuivante((n) => n + 1);
  };
  // `cle` ne sert qu'à l'écran.
  const saisie = () => ({ titre, debut, fin, projetIds, lignes: lignes.map((l) => ({ jour: l.jour, debut: l.debut, fin: l.fin, projetId: l.projetId, activite: l.activite, userId: l.userId, lieu: l.lieu, surTerrain: l.surTerrain })) });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const geste = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
        lancer(async () => {
          const r = await enregistrerPlanning(id, version, saisie());
          return geste === "proposer" && r.ok && r.version ? agirSurPlanning(id, r.version, "proposer", null) : r;
        });
      }}
      className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4"
    >
      <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto]">
        <Champ libelle="Titre">
          <input required minLength={2} maxLength={160} value={titre} onChange={(e) => setTitre(e.target.value)} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Du">
          <input type="date" required value={debut} onChange={(e) => setDebut(e.target.value)} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Au">
          <input type="date" required min={debut} value={fin} onChange={(e) => setFin(e.target.value)} className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <div className="mt-4">
        <ChoixProjets projets={projets} choisis={projetIds} changer={setProjetIds} />
      </div>

      <h2 className="mb-2 mt-5 text-sm font-semibold">Activités</h2>
      <ul className="space-y-3">
        {lignes.map((l) => (
          <li key={l.cle} className="grid grid-cols-2 gap-2 rounded-lg bg-[var(--surface-creuse)] p-2 lg:grid-cols-12">
            <input type="date" required min={debut} max={fin} value={l.jour} onChange={(e) => changer(l.cle, { jour: e.target.value })} aria-label="Jour" className={`${CLASSE_CHAMP} col-span-2`} />
            <input type="time" value={l.debut} required={Boolean(l.fin)} onChange={(e) => changer(l.cle, { debut: e.target.value })} aria-label="De" title="Laissez les deux heures vides pour la journée" className={`${CLASSE_CHAMP} lg:col-span-2`} />
            <input type="time" value={l.fin} required={Boolean(l.debut)} onChange={(e) => changer(l.cle, { fin: e.target.value })} aria-label="À" title="Laissez les deux heures vides pour la journée" className={`${CLASSE_CHAMP} lg:col-span-2`} />
            <input required minLength={2} maxLength={160} value={l.activite} onChange={(e) => changer(l.cle, { activite: e.target.value })} placeholder="Activité" aria-label="Activité" className={`${CLASSE_CHAMP} col-span-2 lg:col-span-6`} />
            <select required value={choisis.some((p) => p.id === l.projetId) ? l.projetId : ""} onChange={(e) => changer(l.cle, { projetId: e.target.value })} aria-label="Projet" className={`${CLASSE_CHAMP} col-span-2 lg:col-span-3`}>
              <option value="" disabled>
                Projet
              </option>
              {choisis.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nom}
                </option>
              ))}
            </select>
            <select value={l.userId} onChange={(e) => changer(l.cle, { userId: e.target.value })} aria-label="Qui" className={`${CLASSE_CHAMP} col-span-2 lg:col-span-3`}>
              <option value="">Personne à désigner</option>
              {membres.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.nom}
                </option>
              ))}
            </select>
            <input maxLength={160} value={l.lieu} onChange={(e) => changer(l.cle, { lieu: e.target.value })} placeholder="Lieu" aria-label="Lieu" className={`${CLASSE_CHAMP} col-span-2 lg:col-span-3`} />
            <label className="flex items-center gap-2 text-sm lg:col-span-2">
              <input type="checkbox" checked={l.surTerrain} onChange={(e) => changer(l.cle, { surTerrain: e.target.checked })} className="size-4" /> Sur le terrain
            </label>
            <button type="button" onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))} aria-label={`Retirer ${l.activite || "cette activité"}`} className="h-cible rounded-lg text-sm text-danger-600 hover:bg-danger-50">
              Retirer
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={ajouter} className="mt-3 text-sm font-semibold text-marque-600 hover:underline">
        Ajouter une activité
      </button>
      <Retour resultat={resultat} />
      <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-[var(--filet)] pt-4">
        {brouillon && (
          <button
            type="button"
            disabled={enCours}
            onClick={async () => (await confirmer("Supprimer ce brouillon ?")) && lancer(() => supprimerPlanning(id, version), () => routeur.push("/planning/departements"))}
            className="mr-auto h-cible rounded-lg px-3 text-sm font-medium text-danger-600 hover:bg-danger-50"
          >
            Supprimer le brouillon
          </button>
        )}
        <button type="submit" disabled={enCours} className={SECONDAIRE}>
          Enregistrer
        </button>
        <button type="submit" value="proposer" disabled={enCours || lignes.length === 0} className={PRINCIPAL}>
          Proposer à la direction
        </button>
      </div>
    </form>
  );
}

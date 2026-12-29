"use client";

import { useRouter } from "next/navigation";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { Pastille } from "@/components/ui/primitives";
import { oublierBrouillon } from "@/lib/hors-ligne/brouillons-visite";
import { recevoirPiece, renvoyerVisite, supprimerVisite, validerVisite } from "@/modules/projets/visites-actions";
import type { PieceSuivie } from "@/modules/projets/visites-regles";

const jour = (d: string) => d.split("-").reverse().join("/");

export function RelireVisite({ id }: { id: string }) {
  const { resultat, enCours, lancer } = useOperation();
  const renvoyer = async () => {
    const motif = await saisir({ titre: "Renvoyer à l'auteur", detail: "Il reçoit votre message et peut corriger son rapport.", libelle: "Ce qu'il faut corriger", minimum: 3, maximum: 1000, action: "Renvoyer" });
    if (motif !== null) lancer(() => renvoyerVisite(id, motif));
  };
  const valider = async () => {
    if (await confirmer("Valider ce rapport ? Il ne pourra plus être modifié, et la direction sera prévenue.", { action: "Valider" })) lancer(() => validerVisite(id, ""));
  };
  return (
    <section className="mb-5 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4">
      <h2 className="font-semibold">Ce rapport attend votre relecture</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={enCours} onClick={() => void valider()} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
          Valider
        </button>
        <button type="button" disabled={enCours} onClick={() => void renvoyer()} className="h-cible rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50">
          Renvoyer à l&apos;auteur
        </button>
      </div>
      <Retour resultat={resultat} />
    </section>
  );
}

export function SupprimerVisite({ id }: { id: string }) {
  const routeur = useRouter();
  const { resultat, enCours, lancer } = useOperation();
  const supprimer = async () => {
    if (!(await confirmer("Supprimer ce brouillon ?", { action: "Supprimer", danger: true }))) return;
    lancer(
      () => supprimerVisite(id),
      () => {
        void oublierBrouillon(id);
        routeur.push("/projets/visites");
      },
    );
  };
  return (
    <>
      <button type="button" disabled={enCours} onClick={() => void supprimer()} className="h-cible rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold text-danger-600 hover:bg-[var(--surface-creuse)] disabled:opacity-50">
        Supprimer
      </button>
      {resultat && !resultat.ok && <Retour resultat={resultat} />}
    </>
  );
}

/** Les pièces demandées après la visite, à cocher quand elles arrivent. */
export function PiecesVisite({ id, pieces, tenir }: { id: string; pieces: PieceSuivie[]; tenir: boolean }) {
  const { resultat, enCours, lancer } = useOperation();
  return (
    <>
      <ul className="divide-y divide-[var(--filet)]">
        {pieces.map((p) => (
          <li key={p.nom} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
            <span className="min-w-0 flex-1 basis-48">{p.nom}</span>
            <Pastille ton={p.recueLe ? "valide" : "alerte"}>{p.recueLe ? `Reçue le ${jour(p.recueLe)}` : `Demandée le ${jour(p.demandeeLe)}`}</Pastille>
            {tenir && (
              <button type="button" disabled={enCours} onClick={() => lancer(() => recevoirPiece(id, p.nom, !p.recueLe))} className="min-h-11 text-sm font-semibold text-marque-600 hover:underline disabled:opacity-50 dark:text-[var(--encre)]" aria-label={`${p.recueLe ? "Annuler la réception" : "Marquer reçue"} : ${p.nom}`}>
                {p.recueLe ? "Annuler" : "Reçue"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {resultat && !resultat.ok && <Retour resultat={resultat} />}
    </>
  );
}

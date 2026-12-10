"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";

import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { annulerAttestation, delivrerAttestation, type EtatAttestation } from "@/modules/personnes/actions-attestations";

export function FormulaireAttestation({
  collaborateurs,
  signataireNom,
}: {
  collaborateurs: { id: string; nom: string; matricule: string; poste: string }[];
  signataireNom: string;
}) {
  const [etat, action, enCours] = useActionState<EtatAttestation, FormData>(delivrerAttestation, {});

  return (
    <form action={action} className="mb-6 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 sm:p-5">
      <h2 className="mb-3 text-base font-semibold">Délivrer une attestation de travail</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Champ libelle="Collaborateur *" precision="Seuls les collaborateurs en poste figurent ici.">
          <select name="employeeId" required defaultValue="" className={CLASSE_CHAMP}>
            <option value="" disabled>
              Choisir…
            </option>
            {collaborateurs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom} · {c.matricule} · {c.poste}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Signataire *">
          <input name="signataireNom" required maxLength={120} defaultValue={signataireNom} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Qualité du signataire *">
          <input name="signataireQualite" required maxLength={120} placeholder="Gérant, Responsable RH…" className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={enCours || collaborateurs.length === 0} className="h-cible rounded-lg bg-nuit px-4 text-sm font-semibold text-white hover:bg-nuit-profond disabled:opacity-50">
          {enCours ? "Délivrance…" : "Délivrer l'attestation"}
        </button>
        {etat.message && (
          <p role="status" className={`text-sm ${etat.ok ? "text-valide-600" : "text-danger-600"}`}>
            {etat.message}{" "}
            {etat.ok && etat.id && (
              <Link href={`/imprimer/attestation-travail/${etat.id}`} className="font-semibold underline">
                Imprimer
              </Link>
            )}
          </p>
        )}
      </div>
    </form>
  );
}

export function AnnulerAttestation({ id }: { id: string }) {
  const [ouvert, setOuvert] = useState(false);
  const [motif, setMotif] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  if (!ouvert) {
    return (
      <button type="button" onClick={() => setOuvert(true)} className="text-sm text-danger-600 hover:underline">
        Annuler
      </button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <input value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={300} placeholder="Motif" aria-label="Motif de l'annulation" className="h-9 w-40 rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-2 text-sm" />
      <button
        type="button"
        disabled={enCours || !motif.trim()}
        onClick={() =>
          demarrer(async () => {
            const r = await annulerAttestation(id, motif);
            setMessage(r.ok ? null : r.message);
            if (r.ok) setOuvert(false);
          })
        }
        className="h-9 rounded-lg bg-danger-600 px-3 text-sm font-semibold text-white disabled:opacity-50"
      >
        Confirmer
      </button>
      <button type="button" onClick={() => setOuvert(false)} className="text-sm text-[var(--encre-douce)] hover:underline">
        Retour
      </button>
      {message && <span className="text-xs text-danger-600">{message}</span>}
    </span>
  );
}

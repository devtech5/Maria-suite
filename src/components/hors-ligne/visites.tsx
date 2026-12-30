"use client";

import { useCallback, useEffect, useState } from "react";

import { Pastille } from "@/components/ui/primitives";
import { EditeurVisite } from "@/components/visites/editeur";
import { brouillonsLocaux, type BrouillonVisite } from "@/lib/hors-ligne/brouillons-visite";
import { EVENEMENT } from "@/lib/hors-ligne/base-locale";
import type { ChoixVisiteLocal } from "@/lib/hors-ligne/instantane";
import { newId } from "@/lib/ids";
import { visiteVide } from "@/modules/projets/visites-regles";

import { CLASSE_BOUTON_PRINCIPAL, CLASSE_BOUTON_SECONDAIRE, CLASSE_CARTE } from "./chantiers";
import { fuseauEntreprise } from "@/lib/reglages";

const FIN = {
  transmis: "Rapport transmis.",
  enregistre: "Correction enregistrée.",
  en_attente: "Rapport gardé sur l'appareil : il sera transmis au retour du réseau.",
  quitte: null,
} as const;

const jourLocal = () => new Intl.DateTimeFormat("fr-CA", { timeZone: fuseauEntreprise() }).format(new Date());

/** Rapports de visite sans réseau : commencer, reprendre, terminer. Le même écran de saisie qu'en ligne. */
export function OngletVisites({ choix }: { choix: ChoixVisiteLocal }) {
  const [brouillons, setBrouillons] = useState<BrouillonVisite[]>([]);
  const [ouvert, setOuvert] = useState<Pick<BrouillonVisite, "id" | "version" | "donnees"> | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const relire = useCallback(async () => setBrouillons(await brouillonsLocaux()), []);
  useEffect(() => {
    const premier = window.setTimeout(() => void relire(), 0);
    window.addEventListener(EVENEMENT, relire);
    return () => {
      window.clearTimeout(premier);
      window.removeEventListener(EVENEMENT, relire);
    };
  }, [relire]);

  if (ouvert) {
    return (
      <EditeurVisite
        key={ouvert.id}
        id={ouvert.id}
        initiales={ouvert.donnees}
        version={ouvert.version}
        choix={choix}
        aujourdhui={jourLocal()}
        onFin={(issue) => {
          setMessage(FIN[issue]);
          setOuvert(null);
          void relire();
        }}
      />
    );
  }

  return (
    <div className="space-y-3">
      {message && (
        <p role="status" className="rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-sm">
          {message}
        </p>
      )}
      <button type="button" onClick={() => setOuvert({ id: newId(), version: null, donnees: visiteVide(jourLocal()) })} className={CLASSE_BOUTON_PRINCIPAL}>
        Nouveau rapport de visite
      </button>
      {brouillons.length === 0 && <p className={`${CLASSE_CARTE} text-sm text-[var(--encre-douce)]`}>Aucun rapport de visite en cours sur cet appareil.</p>}
      {brouillons.map((b) => (
        <article key={b.id} className={CLASSE_CARTE}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-semibold">{b.donnees.site || "Visite sans nom"}</h3>
              <p className="text-sm text-[var(--encre-douce)]">
                {b.donnees.jour.split("-").reverse().join("/")} · {b.donnees.photos.length} photo{b.donnees.photos.length > 1 ? "s" : ""}
              </p>
            </div>
            <EtatBrouillon b={b} />
          </div>
          {b.message && <p className="mt-2 text-sm text-danger-600">{b.message}</p>}
          <button type="button" onClick={() => setOuvert(b)} className={`${CLASSE_BOUTON_SECONDAIRE} mt-3`}>
            Reprendre
          </button>
        </article>
      ))}
    </div>
  );
}

export function EtatBrouillon({ b }: { b: BrouillonVisite }) {
  if (b.message) return <Pastille ton="danger">À revoir</Pastille>;
  if (b.synchronise) return <Pastille>Brouillon</Pastille>;
  return <Pastille ton="alerte">{b.transmettre ? "À transmettre" : "À envoyer"}</Pastille>;
}

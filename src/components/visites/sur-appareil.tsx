"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { EtatBrouillon } from "@/components/hors-ligne/visites";
import { confirmer } from "@/components/ui/dialogues";
import { brouillonsLocaux, oublierBrouillon, type BrouillonVisite } from "@/lib/hors-ligne/brouillons-visite";
import { EVENEMENT } from "@/lib/hors-ligne/base-locale";

/** Ce que cet appareil garde et que le serveur n'a pas encore : sans cela, un rapport commencé sans réseau semblerait perdu. */
export function VisitesSurAppareil() {
  const [liste, setListe] = useState<BrouillonVisite[]>([]);
  useEffect(() => {
    const relire = async () => setListe((await brouillonsLocaux()).filter((b) => !b.synchronise));
    void relire();
    window.addEventListener(EVENEMENT, relire);
    return () => window.removeEventListener(EVENEMENT, relire);
  }, []);
  if (liste.length === 0) return null;

  const abandonner = async (b: BrouillonVisite) => {
    if (await confirmer("Abandonner ce qui n'est pas envoyé ? Cette saisie et ses photos seront effacées de l'appareil.", { action: "Abandonner", danger: true })) await oublierBrouillon(b.id);
  };

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold">Sur cet appareil, pas encore envoyé</h2>
      <ul className="space-y-2">
        {liste.map((b) => (
          <li key={b.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-alerte-500 bg-[var(--surface)] p-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{b.donnees.site || "Visite sans nom"}</p>
              <p className="text-sm text-[var(--encre-douce)]">{b.message || `Visite du ${b.donnees.jour.split("-").reverse().join("/")}, ${b.donnees.photos.length} photo${b.donnees.photos.length > 1 ? "s" : ""}`}</p>
            </div>
            <EtatBrouillon b={b} />
            <Link href={b.version === null ? `/projets/visites/nouveau?id=${b.id}` : `/projets/visites/${b.id}/modifier`} className="h-cible inline-flex items-center rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700">
              Reprendre
            </Link>
            <button type="button" onClick={() => void abandonner(b)} className="min-h-11 px-2 text-sm font-semibold text-danger-600 hover:underline">
              Abandonner
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

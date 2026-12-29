"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { avertir, saisir } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { CLASSE_CHAMP } from "@/components/ui/primitives";
import { retirerSignature, signerFiche } from "@/modules/documents/visas/actions";
import type { PlaceASigner } from "@/modules/documents/visas/donnees";
import type { VisasEcran } from "@/modules/documents/visas/ecran";

import { Marque } from "./marque";
import { SaisirSignature, type Pose } from "./saisir-signature";

const MOMENT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" });

/**
 * Au-dessus d'une fiche : qui a signé, qui manque, et le bouton pour signer.
 * Hors de la feuille A4, pour garder une taille de doigt sur téléphone, et
 * absente à l'impression, où la fiche se signe aussi sur papier.
 */
export function BarreVisas({ etat }: { etat: VisasEcran }) {
  const [ouverte, setOuverte] = useState<PlaceASigner | null>(null);
  const [enCours, demarrer] = useTransition();
  const router = useRouter();
  if (etat.cases.length === 0) return null;

  const retirer = async (id: string) => {
    const motif = await saisir({ titre: "Retirer cette signature", detail: "La case redevient à signer. La signature retirée reste au registre, avec votre motif.", libelle: "Motif", minimum: 3, maximum: 500, action: "Retirer" });
    if (motif === null) return;
    demarrer(async () => {
      const r = await retirerSignature(id, motif);
      if (r.ok) router.refresh();
      else await avertir(r.message);
    });
  };

  return (
    <section aria-label="Signatures de la fiche" className="mx-auto mb-4 w-full max-w-[210mm] rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 print:hidden">
      <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {etat.cases.map((c) => {
          const signe = c.visa && !c.visa.perimee ? c.visa : null;
          return (
            <li key={c.place} className="flex min-w-0 items-start gap-2">
              <span aria-hidden className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${signe ? "bg-valide-500 text-white" : "bg-[var(--surface-creuse)] text-[var(--encre-faible)]"}`}>
                {signe ? "✓" : "·"}
              </span>
              <span className="min-w-0">
                <span className="block font-semibold">{c.qualite}</span>
                <span className="block text-xs text-[var(--encre-faible)]">
                  {signe ? `${signe.nom}, le ${MOMENT.format(new Date(signe.signeLe))}` : c.visa ? "À signer de nouveau : la fiche a changé" : (c.nom ?? "Pas encore signé")}
                </span>
                {signe?.retirable && (
                  <button type="button" disabled={enCours} onClick={() => retirer(signe.id)} className="text-xs font-semibold text-danger-600 hover:underline">
                    Retirer
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {etat.aSigner.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {etat.aSigner.map((p) => (
            <button
              key={`${p.place}-${p.facon}`}
              type="button"
              onClick={() => setOuverte(p)}
              className={`h-cible rounded-lg px-4 text-sm font-semibold max-sm:w-full ${p.facon === "compte" ? "bg-marque-600 text-white hover:bg-marque-700" : "border border-[var(--filet)] bg-[var(--surface)] hover:bg-[var(--surface-creuse)]"}`}
            >
              {p.facon === "compte" ? `Signer : ${p.qualite}` : `Faire signer ici : ${p.nom || p.qualite}`}
            </button>
          ))}
        </div>
      )}
      {etat.aSigner.length === 0 && etat.plusTard.length > 0 && (
        <p className="mt-3 text-sm text-[var(--encre-douce)]">
          Votre tour ({etat.plusTard[0].qualite}) viendra après : {etat.plusTard[0].apres}.
        </p>
      )}

      <Fenetre
        ouverte={ouverte !== null}
        titre={ouverte?.facon === "sur_place" ? `Signature : ${ouverte.nom || ouverte.qualite}` : "Votre signature"}
        sousTitre={ouverte?.facon === "sur_place" ? "Passez l'appareil à la personne présente : c'est elle qui signe." : ouverte?.pourOrdre ? `Vous signez pour ordre de ${ouverte.pourOrdre}.` : undefined}
        onFermer={() => setOuverte(null)}
        retenir
      >
        {ouverte && (
          <Signer
            key={`${ouverte.place}-${ouverte.facon}`}
            place={ouverte}
            gardee={etat.gardee}
            onFini={() => {
              setOuverte(null);
              router.refresh();
            }}
          />
        )}
      </Fenetre>
    </section>
  );
}

function Signer({ place, gardee, onFini }: { place: PlaceASigner; gardee: string | null; onFini: () => void }) {
  const surPlace = place.facon === "sur_place";
  const [nom, setNom] = useState(place.nom);
  const [pose, setPose] = useState<Pose | null>(null);
  const [garder, setGarder] = useState(!surPlace);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  const valider = () =>
    demarrer(async () => {
      if (!pose) return;
      setErreur(null);
      const r = await signerFiche({ billet: place.billet, mode: pose.mode, signature: pose.signature, garder: garder && !surPlace, nom });
      if (r.ok) onFini();
      else setErreur(r.message);
    });

  if (!pose) {
    return (
      <>
        {place.nom === "" && (
          <label className="block px-5 pt-4">
            <span className="mb-1.5 block text-sm font-medium">Nom de la personne qui signe</span>
            <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} className={CLASSE_CHAMP} />
          </label>
        )}
        <SaisirSignature nom={nom} gardee={!surPlace && gardee ? { signature: gardee, paraphe: null } : null} avecParaphe={false} proposerGarder={!surPlace} garder={garder} onGarder={setGarder} onValider={setPose} />
      </>
    );
  }
  return (
    <div className="px-5 py-4">
      <div className="h-40 rounded-xl border border-[var(--filet)] bg-white p-4">
        <Marque mode={pose.mode} valeur={pose.signature} />
      </div>
      <p className="mt-3 text-sm">
        {surPlace ? `${nom || "La personne présente"} a lu cette fiche et la signe.` : "J'ai lu cette fiche et je la signe."} La date, l&apos;adresse et l&apos;appareil sont enregistrés comme preuve.
      </p>
      {erreur && (
        <p role="alert" className="mt-3 rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-600">
          {erreur}
        </p>
      )}
      <button type="button" disabled={enCours} onClick={valider} className="mt-4 h-touche w-full rounded-xl bg-valide-500 text-base font-semibold text-white disabled:opacity-50">
        {enCours ? "Enregistrement…" : "Valider la signature"}
      </button>
      <button type="button" disabled={enCours} onClick={() => setPose(null)} className="mt-1 h-10 w-full text-sm font-semibold text-[var(--encre-douce)] hover:underline">
        Recommencer
      </button>
    </div>
  );
}

"use client";

import { useState } from "react";

import { PadSignature } from "@/components/pv/signature";
import { CLASSE_CHAMP } from "@/components/ui/primitives";
import { initiales, verifierSaisie, type ModeTrace } from "@/modules/documents/signatures/regles";

import { Marque } from "./marque";

export interface Pose {
  mode: ModeTrace;
  signature: string;
  paraphe: string | null;
}

type Facon = "gardee" | ModeTrace;
const LIBELLE_FACON: Record<Facon, string> = { gardee: "Ma signature", dessinee: "Dessiner", tapee: "Taper" };

/** Dessiner au doigt, taper son nom, ou reprendre sa signature gardée. */
export function SaisirSignature({
  nom,
  gardee,
  avecParaphe,
  proposerGarder,
  garder,
  onGarder,
  onValider,
}: {
  nom: string;
  gardee: { signature: string; paraphe: string | null } | null;
  avecParaphe: boolean;
  proposerGarder: boolean;
  garder: boolean;
  onGarder: (v: boolean) => void;
  onValider: (p: Pose) => void;
}) {
  const [facon, setFacon] = useState<Facon>(gardee ? "gardee" : "dessinee");
  const [trace, setTrace] = useState("");
  const [traceParaphe, setTraceParaphe] = useState("");
  const [tape, setTape] = useState(nom);
  const [tapeParaphe, setTapeParaphe] = useState(initiales(nom));
  const [erreur, setErreur] = useState<string | null>(null);
  const facons: Facon[] = gardee ? ["gardee", "dessinee", "tapee"] : ["dessinee", "tapee"];
  // Une signature gardée sans paraphe : il se dessine cette fois-ci, et se garde avec elle.
  const parapheADessiner = avecParaphe && (facon === "dessinee" || (facon === "gardee" && !gardee?.paraphe));

  const valider = () => {
    const p: Pose =
      facon === "tapee"
        ? { mode: "tapee", signature: tape, paraphe: avecParaphe ? tapeParaphe : null }
        : { mode: "dessinee", signature: facon === "gardee" ? gardee!.signature : trace, paraphe: avecParaphe ? (parapheADessiner ? traceParaphe : gardee!.paraphe) : null };
    const v = verifierSaisie({ ...p, mentions: {} }, avecParaphe ? [{ id: "paraphe", type: "paraphe" }] : []);
    if (!v.ok) return setErreur(v.message);
    onValider({ mode: v.valeur.mode, signature: v.valeur.signature, paraphe: v.valeur.paraphe });
  };

  return (
    <div className="flex flex-1 flex-col px-5 py-4">
      <div role="tablist" aria-label="Façon de signer" className="mb-4 flex gap-1 rounded-lg bg-[var(--surface-creuse)] p-1">
        {facons.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={facon === f}
            onClick={() => {
              setFacon(f);
              setErreur(null);
            }}
            className={`h-10 flex-1 rounded-md text-sm font-semibold ${facon === f ? "bg-[var(--surface)] shadow-sm" : "text-[var(--encre-douce)]"}`}
          >
            {LIBELLE_FACON[f]}
          </button>
        ))}
      </div>

      {facon === "gardee" && gardee && (
        <div className="h-40 rounded-xl border border-[var(--filet)] bg-white p-4">
          <Marque mode="dessinee" valeur={gardee.signature} />
        </div>
      )}
      {facon === "dessinee" && (
        <>
          <p className="mb-2 text-sm text-[var(--encre-douce)]">Signez avec le doigt dans le cadre. Sur ordinateur, à la souris.</p>
          <PadSignature onChange={setTrace} />
        </>
      )}
      {facon === "tapee" && (
        <>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Votre nom</span>
            <input value={tape} onChange={(e) => setTape(e.target.value)} maxLength={60} className={CLASSE_CHAMP} />
          </label>
          <div className="mt-3 h-24 rounded-xl border border-[var(--filet)] bg-white p-3">{tape.trim() && <Marque mode="tapee" valeur={tape} />}</div>
        </>
      )}

      {parapheADessiner && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-medium">Votre paraphe (initiales)</p>
          <div className="max-w-xs">
            <PadSignature onChange={setTraceParaphe} />
          </div>
        </div>
      )}
      {avecParaphe && facon === "tapee" && (
        <label className="mt-4 block max-w-40">
          <span className="mb-1.5 block text-sm font-medium">Paraphe (initiales)</span>
          <input value={tapeParaphe} onChange={(e) => setTapeParaphe(e.target.value)} maxLength={8} className={CLASSE_CHAMP} />
        </label>
      )}

      {proposerGarder && facon !== "tapee" && (
        <label className="mt-4 flex items-start gap-3 text-sm">
          <input type="checkbox" checked={garder} onChange={(e) => onGarder(e.target.checked)} className="mt-0.5 size-5 shrink-0" />
          <span>Garder ma signature pour les prochains documents. Vous seul pouvez l&apos;utiliser.</span>
        </label>
      )}
      {erreur && (
        <p role="alert" className="mt-4 rounded-lg bg-danger-50 px-3 py-2.5 text-sm font-medium text-danger-600">
          {erreur}
        </p>
      )}
      <button type="button" onClick={valider} className="mt-5 h-touche w-full shrink-0 rounded-xl bg-marque-600 text-base font-semibold text-white">
        Poser ma signature
      </button>
    </div>
  );
}

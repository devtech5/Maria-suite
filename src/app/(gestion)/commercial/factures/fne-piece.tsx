"use client";

import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP, Pastille } from "@/components/ui/primitives";
import { certifierFne, proposerFne, verifierFne } from "@/modules/fne/actions";
import { DEVISES_FNE, MODELES, PAIEMENTS, type ModeleFne, type PaiementFne } from "@/modules/fne/regles";
import type { CertificationVue } from "@/modules/fne/service";
import type { PieceListee } from "@/modules/facturation/requetes";

export interface SuiviFne {
  environnement: "test" | "production";
  certifications: Record<string, CertificationVue>;
}

/** Une facture émise, ou l'avoir d'une facture certifiée, que la DGI ne connaît pas encore. */
export function aCertifier(piece: PieceListee, fne: SuiviFne | null): boolean {
  if (!fne || piece.statut !== "emise" || piece.nature === "devis") return false;
  if (fne.certifications[piece.id]?.statut === "certifiee") return false;
  return piece.nature === "facture" || (piece.origineId !== null && fne.certifications[piece.origineId]?.statut === "certifiee");
}

const BOUTON = "h-cible rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";
const PRINCIPAL = "h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50";

/** Certification d'une pièce auprès de la DGI, sous son détail. Facultative : elle n'arrête aucun autre geste. */
export function FnePiece({ piece, fne, gerer }: { piece: PieceListee; fne: SuiviFne; gerer: boolean }) {
  const op = useOperation();
  const [ouvert, setOuvert] = useState<"envoi" | "rattacher" | null>(null);
  const [modele, setModele] = useState<ModeleFne>("B2B");
  const [paiement, setPaiement] = useState<PaiementFne>("deferred");
  const [devise, setDevise] = useState("EUR");
  const [cours, setCours] = useState("");
  const [reference, setReference] = useState("");
  const [jeton, setJeton] = useState("");

  const c = fne.certifications[piece.id];
  if (!c && !aCertifier(piece, fne)) return null;
  const essai = fne.environnement === "test";
  const facture = piece.nature === "facture";

  const envoyer = () =>
    op.lancer(async () => {
      const etranger = facture && modele === "B2F";
      const valeur = Number(cours.trim().replace(/\s/g, "").replace(",", "."));
      if (etranger && !(valeur > 0)) return { ok: false, message: "Indiquez le cours de la devise." };
      const r = await certifierFne(piece.id, { modele, paiement, devise: etranger ? devise : null, cours: etranger ? valeur : null });
      if (r.ok) setOuvert(null);
      return r;
    });

  return (
    <div className="space-y-3 border-t border-[var(--filet)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">Facture normalisée (FNE){essai && " · essai, sans valeur fiscale"}</p>
        {c?.statut === "certifiee" ? (
          <Pastille ton={essai ? "neutre" : "valide"}>{essai ? "Certifiée en essai" : "Certifiée"}</Pastille>
        ) : c?.statut === "incertaine" ? (
          <Pastille ton="danger">À vérifier</Pastille>
        ) : c?.statut === "echec" ? (
          <Pastille ton="alerte">Refusée</Pastille>
        ) : (
          <Pastille ton="neutre">{c ? "Envoi en cours" : "Non certifiée"}</Pastille>
        )}
      </div>

      {c?.statut === "certifiee" && (
        <p className="text-sm text-[var(--encre-douce)]">
          Numéro FNE <span className="chiffres font-medium text-[var(--encre)]">{c.reference}</span>. Il s&apos;imprime sur la pièce avec son code QR.
        </p>
      )}
      {c?.erreur && c.statut !== "certifiee" && !op.resultat && <p className="text-sm text-[var(--encre-douce)]">{c.erreur}</p>}

      {gerer && c?.statut === "incertaine" && (
        <>
          <p className="text-sm">Cherchez {piece.numero} dans l&apos;espace FNE de la DGI. La renvoyer sans vérifier pourrait la certifier deux fois.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={op.enCours} onClick={() => setOuvert("rattacher")} className={BOUTON}>
              Elle y est
            </button>
            <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => verifierFne(piece.id, null))} className={BOUTON}>
              Elle n&apos;y est pas
            </button>
          </div>
        </>
      )}

      {ouvert === "rattacher" && c?.statut === "incertaine" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            op.lancer(() => verifierFne(piece.id, { reference, jeton }));
          }}
          className="grid gap-3 sm:grid-cols-2"
        >
          <Champ libelle="Numéro FNE">
            <input required value={reference} onChange={(e) => setReference(e.target.value)} className={CLASSE_CHAMP} />
          </Champ>
          <Champ libelle="Lien du code QR">
            <input required value={jeton} onChange={(e) => setJeton(e.target.value)} className={CLASSE_CHAMP} />
          </Champ>
          <div>
            <button type="submit" disabled={op.enCours} className={PRINCIPAL}>
              Rattacher
            </button>
          </div>
        </form>
      )}

      {gerer && piece.statut === "emise" && (!c || c.statut === "echec") && ouvert !== "envoi" && (
        <button
          type="button"
          disabled={op.enCours}
          onClick={() => {
            if (!facture) return envoyer();
            setOuvert("envoi");
            void proposerFne(piece.id).then((p) => {
              if (!p) return;
              setModele(p.modele);
              setPaiement(p.paiement);
            });
          }}
          className={BOUTON}
        >
          {op.enCours ? "Envoi à la DGI…" : c ? "Renvoyer à la DGI" : facture ? "Certifier la facture" : "Certifier l'avoir"}
        </button>
      )}

      {ouvert === "envoi" && (!c || c.statut === "echec") && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            envoyer();
          }}
          className="grid gap-3 sm:grid-cols-2"
        >
          <Champ libelle="Type de client">
            <select value={modele} onChange={(e) => setModele(e.target.value as ModeleFne)} className={CLASSE_CHAMP}>
              {Object.entries(MODELES).map(([code, nom]) => (
                <option key={code} value={code}>
                  {nom}
                </option>
              ))}
            </select>
          </Champ>
          <Champ libelle="Mode de paiement">
            <select value={paiement} onChange={(e) => setPaiement(e.target.value as PaiementFne)} className={CLASSE_CHAMP}>
              {Object.entries(PAIEMENTS).map(([code, nom]) => (
                <option key={code} value={code}>
                  {nom}
                </option>
              ))}
            </select>
          </Champ>
          {modele === "B2F" && (
            <>
              <Champ libelle="Devise du client">
                <select value={devise} onChange={(e) => setDevise(e.target.value)} className={CLASSE_CHAMP}>
                  {DEVISES_FNE.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </Champ>
              <Champ libelle="Cours, en francs CFA pour 1">
                <input required inputMode="decimal" value={cours} onChange={(e) => setCours(e.target.value)} placeholder="655,957" className={`${CLASSE_CHAMP} chiffres`} />
              </Champ>
            </>
          )}
          <div className="flex items-center gap-3 sm:col-span-2">
            <button type="submit" disabled={op.enCours} className={PRINCIPAL}>
              {op.enCours ? "Envoi à la DGI…" : "Envoyer à la DGI"}
            </button>
            <button type="button" onClick={() => setOuvert(null)} className="min-h-11 text-sm text-[var(--encre-douce)] hover:underline">
              Plus tard
            </button>
          </div>
        </form>
      )}
      <Retour resultat={op.resultat} />
    </div>
  );
}

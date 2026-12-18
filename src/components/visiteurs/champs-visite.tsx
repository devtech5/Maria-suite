"use client";

import { useState } from "react";

import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { LONGUEURS, PIECES_IDENTITE } from "@/modules/visiteurs/regles";

import { PrisePhoto } from "@/components/ui/prise-photo";

export interface ValeursVisite {
  nom?: string;
  telephone?: string | null;
  societe?: string | null;
  motif?: string;
  typePiece?: string | null;
  numeroPiece?: string | null;
  visiteUserId?: string | null;
  visiteLibelle?: string | null;
}

/** Jour et heures d'une visite : vides à l'accueil (maintenant), remplis pour reprendre le cahier. */
export interface HorairesVisite {
  /** Le jour de l'entreprise, AAAA-MM-JJ : borne haute du calendrier. */
  aujourdhui: string;
  jour?: string;
  arrivee?: string;
  depart?: string | null;
  /** Corriger une visite arrivée : le jour et l'arrivée sont requis. */
  correction?: boolean;
}

/**
 * Les champs d'une visite : qui vient, pour qui, pourquoi ; la pièce
 * d'identité et ses photos à l'arrivée (`arrivee`), pas à l'annonce.
 */
export function ChampsVisite({
  personnes,
  valeurs = {},
  arrivee,
  pieceExigee = true,
  horaires,
  photos = true,
}: {
  personnes: { id: string; nom: string }[];
  valeurs?: ValeursVisite;
  arrivee: boolean;
  pieceExigee?: boolean;
  /** Montre le jour, l'heure d'arrivée et l'heure de départ. */
  horaires?: HorairesVisite;
  /** Prise des photos de la pièce (pas en correction : la fiche les reprend). */
  photos?: boolean;
}) {
  const [jour, setJour] = useState(horaires?.jour ?? horaires?.aujourdhui ?? "");
  const passee = Boolean(horaires && jour && jour < horaires.aujourdhui);
  // Une visite reprise du cahier n'a pas toujours sa pièce relevée.
  const pieceRequise = pieceExigee && !passee && !horaires?.correction;
  return (
    <div className="space-y-3">
      {horaires && (
        <div className="rounded-xl border border-[var(--filet)] bg-[var(--surface-creuse)] p-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <Champ libelle="Date de la visite">
              <input name="jour" type="date" required max={horaires.aujourdhui} value={jour} onChange={(e) => setJour(e.target.value)} className={CLASSE_CHAMP} />
            </Champ>
            <Champ libelle={passee || horaires.correction ? "Heure d'arrivée" : "Heure d'arrivée (vide : maintenant)"}>
              <input name="heureArrivee" type="time" required={passee || horaires.correction} defaultValue={horaires.arrivee ?? ""} className={CLASSE_CHAMP} />
            </Champ>
            <Champ libelle={passee ? "Heure de départ" : "Heure de départ (vide : encore là)"}>
              <input name="heureDepart" type="time" required={passee} defaultValue={horaires.depart ?? ""} className={CLASSE_CHAMP} />
            </Champ>
          </div>
          {!horaires.correction && (
            <p className="mt-2 text-xs text-[var(--encre-faible)]">
              Pour reporter une visite du cahier de l&apos;accueil, choisissez sa date et ses heures : elle s&apos;inscrit au registre comme sortie, sans prévenir la personne visitée.
            </p>
          )}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Champ libelle="Nom et prénoms">
          <input name="nom" required maxLength={LONGUEURS.nom} defaultValue={valeurs.nom ?? ""} autoComplete="off" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Téléphone" precision={arrivee ? undefined : "Pour lui envoyer son QR d'entrée par WhatsApp."}>
          <input name="telephone" type="tel" maxLength={LONGUEURS.telephone} defaultValue={valeurs.telephone ?? ""} placeholder="07 07 12 34 56" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Société (facultatif)">
          <input name="societe" maxLength={LONGUEURS.societe} defaultValue={valeurs.societe ?? ""} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Motif de la visite">
          <input name="motif" required maxLength={LONGUEURS.motif} defaultValue={valeurs.motif ?? ""} placeholder="Rendez-vous, livraison, entretien…" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Personne visitée">
          <select name="visiteUserId" defaultValue={valeurs.visiteUserId ?? ""} className={CLASSE_CHAMP}>
            <option value="">— Aucune, ou hors de la liste —</option>
            {personnes.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Service ou personne (sans compte)">
          <input name="visiteLibelle" maxLength={120} defaultValue={valeurs.visiteLibelle ?? ""} placeholder="Direction technique, chef de chantier…" className={CLASSE_CHAMP} />
        </Champ>
      </div>

      {arrivee && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Champ libelle={pieceRequise ? "Pièce d'identité" : "Pièce d'identité (facultative ici)"}>
              <select name="typePiece" required={pieceRequise} defaultValue={valeurs.typePiece ?? (horaires?.correction ? "" : "cni")} className={CLASSE_CHAMP}>
                {!pieceRequise && <option value="">— Aucune —</option>}
                {Object.entries(PIECES_IDENTITE).map(([cle, libelle]) => (
                  <option key={cle} value={cle}>
                    {libelle}
                  </option>
                ))}
              </select>
            </Champ>
            <Champ libelle="Numéro de la pièce">
              <input name="numeroPiece" required={pieceRequise} maxLength={LONGUEURS.numeroPiece} defaultValue={valeurs.numeroPiece ?? ""} autoComplete="off" className={`${CLASSE_CHAMP} uppercase`} />
            </Champ>
          </div>
          {photos && (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <PrisePhoto nom="photo_recto" libelle="Pièce — recto" />
                <PrisePhoto nom="photo_verso" libelle="Pièce — verso" />
                <PrisePhoto nom="photo_visiteur" libelle="Visiteur (facultatif)" />
              </div>
              <p className="text-xs text-[var(--encre-faible)]">
                Données personnelles : les photos s&apos;effacent d&apos;elles-mêmes trois mois après la visite. Le registre (nom, heures, motif) reste.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}

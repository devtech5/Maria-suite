"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { ChoixPostes } from "@/components/personnes/choix-postes";
import { Portrait, reduirePhoto } from "@/components/personnes/photo";
import { useApercu } from "@/components/ui/apercu";
import { confirmer } from "@/components/ui/dialogues";
import { Retour, useOperation, type Resultat } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ, Pastille, type TonPastille } from "@/components/ui/primitives";
import { CIVILITES, LIENS_URGENCE, PAIEMENTS_SALAIRE } from "@/modules/personnes/calcul";
import { optionsPoste } from "@/modules/personnes/postes";
import { cleService, optionsService } from "@/modules/personnes/services";
import {
  ajouterPiece,
  changerPhoto,
  modifierEtatCivil,
  modifierEtatProfessionnel,
  ouvrirPiece,
  retirerPiece,
} from "@/modules/personnes/actions-dossier";
import {
  CATEGORIES_PERMIS,
  GROUPES_PIECE,
  NATURES_PIECE,
  PIECES,
  type EtatPiece,
  type NaturePiece,
} from "@/modules/personnes/pieces";
import { Fenetre } from "@/components/ui/fenetre";
import { domainePrincipal, domainesTexte, motifAdressePro } from "@/lib/reglages";
import { exempleTelephone } from "@/lib/pays";

export interface PieceAffichee {
  id: string;
  nature: NaturePiece;
  numero: string | null;
  organisme: string | null;
  precision: string | null;
  delivreeLe: string | null;
  expireLe: string | null;
  nomFichier: string | null;
  notes: string | null;
  etat: EtatPiece;
  jours: number | null;
}

const ETAT: Record<EtatPiece, { libelle: (j: number | null) => string; ton: TonPastille }> = {
  valide: { libelle: () => "Valide", ton: "valide" },
  expire_bientot: { libelle: (j) => (j === 0 ? "Expire aujourd'hui" : `Expire dans ${j} j`), ton: "alerte" },
  expiree: { libelle: () => "Expirée", ton: "danger" },
  remplacee: { libelle: () => "Remplacée", ton: "neutre" },
  sans_echeance: { libelle: () => "Sans échéance", ton: "neutre" },
};

function dateFr(iso: string | null): string {
  if (!iso) return "";
  const [a, m, j] = iso.split("-");
  return `${j}/${m}/${a}`;
}

/** Pièces du dossier, rangées par groupe. Le fichier s'ouvre au clic, tracé. */
export function ListePieces({ pieces, peutGerer }: { pieces: PieceAffichee[]; peutGerer: boolean }) {
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [enCours, demarrer] = useTransition();
  const routeur = useRouter();
  const apercu = useApercu();

  if (pieces.length === 0) {
    return <p className="text-sm text-[var(--encre-faible)]">Aucune pièce au dossier.</p>;
  }

  function ouvrir(p: PieceAffichee, titre: string) {
    setResultat(null);
    apercu.ouvrir({ titre, nomFichier: p.nomFichier, signer: () => ouvrirPiece(p.id) });
  }

  async function retirer(id: string, libelle: string) {
    if (!(await confirmer(`Retirer « ${libelle} » du dossier ? Le fichier sera effacé.`))) return;
    setResultat(null);
    demarrer(async () => {
      const r = await retirerPiece(id);
      setResultat(r);
      if (r.ok) routeur.refresh();
    });
  }

  return (
    <div className="space-y-5">
      {GROUPES_PIECE.map((groupe) => {
        const dugroupe = pieces.filter((p) => PIECES[p.nature].groupe === groupe.cle);
        if (dugroupe.length === 0) return null;
        return (
          <section key={groupe.cle}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--encre-faible)]">{groupe.libelle}</h3>
            <ul className="divide-y divide-[var(--filet)] rounded-xl border border-[var(--filet)] bg-[var(--surface)]">
              {dugroupe.map((p) => {
                const def = PIECES[p.nature];
                const titre = p.nature === "autre" || p.nature === "diplome" ? (p.precision ?? def.libelle) : def.libelle;
                const etat = ETAT[p.etat];
                return (
                  <li key={p.id} className={`flex flex-wrap items-start gap-3 p-3 ${p.etat === "remplacee" ? "opacity-60" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {titre}
                        <Pastille ton={etat.ton}>{etat.libelle(p.jours)}</Pastille>
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--encre-douce)]">
                        {[
                          p.numero && `${def.numero ?? "N°"} : ${p.numero}`,
                          p.organisme,
                          p.nature !== "autre" && p.nature !== "diplome" && p.precision,
                          p.delivreeLe && `délivrée le ${dateFr(p.delivreeLe)}`,
                          p.expireLe && `valable jusqu'au ${dateFr(p.expireLe)}`,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </p>
                      {p.notes && <p className="mt-0.5 text-xs text-[var(--encre-faible)]">{p.notes}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      {p.nomFichier ? (
                        <button
                          type="button"
                          onClick={() => ouvrir(p, titre)}
                          className="h-8 rounded-lg border border-[var(--filet)] px-3 text-xs font-medium hover:bg-[var(--surface-creuse)]"
                          title={p.nomFichier}
                        >
                          Ouvrir
                        </button>
                      ) : (
                        <span className="text-xs text-[var(--encre-faible)]">Sans fichier</span>
                      )}
                      {peutGerer && (
                        <button
                          type="button"
                          disabled={enCours}
                          onClick={() => retirer(p.id, titre)}
                          className="h-8 rounded-lg px-2 text-xs text-danger-600 hover:bg-danger-50"
                        >
                          Retirer
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <Retour resultat={resultat} />
      {apercu.fenetre}
    </div>
  );
}

/** Ajout d'une pièce : le formulaire ne montre que les champs que la nature porte. */
export function FormulairePiece({
  employeeId,
  depotActif,
  natureInitiale = "cni",
  libelle = "Ajouter une pièce d'identité",
  secondaire = false,
}: {
  employeeId: string;
  depotActif: boolean;
  /** Pièce présélectionnée : « Joindre le contrat » ouvre sur le contrat de travail. */
  natureInitiale?: NaturePiece;
  libelle?: string;
  /** Bouton clair, à côté du bouton principal. */
  secondaire?: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [nature, setNature] = useState<NaturePiece>(natureInitiale);
  const formulaire = useRef<HTMLFormElement>(null);
  const op = useOperation();
  const def = PIECES[nature];

  return (
    <>
      <button
        type="button"
        onClick={() => setOuvert(true)}
        className={
          secondaire
            ? "h-cible rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)]"
            : "h-cible rounded-lg bg-marque-500 px-4 text-sm font-semibold text-white hover:bg-marque-600"
        }
      >
        {libelle}
      </button>
      <Fenetre ouverte={ouvert} titre="Nouvelle pièce" presentation="ample" onFermer={() => setOuvert(false)}>
        <form
          ref={formulaire}
          onSubmit={(e) => {
            e.preventDefault();
            const donnees = new FormData(e.currentTarget);
            op.lancer(
              () => ajouterPiece(employeeId, donnees),
              () => {
                formulaire.current?.reset();
                setOuvert(false);
              },
            );
          }}
          className="space-y-4 px-5 py-4"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Champ libelle="Pièce">
              <select name="nature" value={nature} onChange={(e) => setNature(e.target.value as NaturePiece)} className={CLASSE_CHAMP}>
                {GROUPES_PIECE.map((g) => (
                  <optgroup key={g.cle} label={g.libelle}>
                    {NATURES_PIECE.filter((n) => PIECES[n].groupe === g.cle).map((n) => (
                      <option key={n} value={n}>
                        {PIECES[n].libelle}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </Champ>
            {nature === "permis" ? (
              <fieldset>
                <legend className="mb-1.5 block text-sm font-medium">Catégories du permis</legend>
                <span className="flex h-cible flex-wrap items-center gap-3 text-sm">
                  {CATEGORIES_PERMIS.map((c) => (
                    <label key={c} className="flex items-center gap-1.5">
                      <input type="checkbox" name="categories" value={c} className="size-4 accent-marque-600" /> {c}
                    </label>
                  ))}
                </span>
              </fieldset>
            ) : (
              def.precision && (
                <Champ libelle={def.precision}>
                  <input name="precision" required={nature === "autre"} className={CLASSE_CHAMP} />
                </Champ>
              )
            )}
            {def.numero && (
              <Champ libelle={def.numero}>
                <input name="numero" className={`${CLASSE_CHAMP} chiffres`} autoComplete="off" />
              </Champ>
            )}
            {def.organisme && (
              <Champ libelle={def.organisme}>
                <input name="organisme" className={CLASSE_CHAMP} />
              </Champ>
            )}
            {def.delivrance && (
              <Champ libelle={def.libelleDelivrance ?? "Délivrée le"}>
                <input name="delivreeLe" type="date" className={`${CLASSE_CHAMP} chiffres`} />
              </Champ>
            )}
            {def.expiration && (
              <Champ libelle={def.libelleExpiration ?? "Valable jusqu'au"} precision="Une alerte prévient 30 jours avant.">
                <input name="expireLe" type="date" className={`${CLASSE_CHAMP} chiffres`} />
              </Champ>
            )}
            <Champ
              libelle={def.fichierRequis ? "Document" : "Scan ou photo (facultatif)"}
              precision={depotActif ? "PDF, photo ou Word, 15 Mo au plus." : "Dépôt de fichiers inactif : la pièce s'enregistre sans fichier."}
            >
              <input
                name="fichier"
                type="file"
                data-televersement
                disabled={!depotActif}
                required={def.fichierRequis && depotActif}
                accept="application/pdf,image/jpeg,image/png,image/webp,.doc,.docx"
                className="block w-full text-sm file:mr-3 file:h-9 file:rounded-lg file:border file:border-[var(--filet)] file:bg-[var(--surface)] file:px-3"
              />
            </Champ>
            <Champ libelle="Remarque">
              <input name="notes" className={CLASSE_CHAMP} />
            </Champ>
          </div>
          <div className="flex items-center justify-end gap-3">
            <Retour resultat={op.resultat} />
            <button type="submit" disabled={op.enCours} className="h-cible rounded-lg bg-marque-500 px-5 text-sm font-semibold text-white disabled:opacity-50">
              {op.enCours ? "Envoi…" : "Enregistrer la pièce"}
            </button>
          </div>
        </form>
      </Fenetre>
    </>
  );
}

export interface EtatCivilAffiche {
  nom: string;
  civilite: string | null;
  dateNaissance: string | null;
  lieuNaissance: string | null;
  nationalite: string | null;
  sexe: string | null;
  situationFamiliale: string | null;
  enfantsACharge: number | null;
  contactUrgence: string | null;
  contactUrgenceLien: string | null;
  contactUrgenceTelephone: string | null;
  telephone: string | null;
  email: string | null;
  adresse: string | null;
  numeroCnps: string | null;
  anniversaireAnnonce: boolean;
}

export const SITUATIONS: Record<string, string> = {
  celibataire: "Célibataire",
  marie: "Marié(e)",
  union_libre: "Union libre",
  divorce: "Divorcé(e)",
  veuf: "Veuf ou veuve",
};

/** État civil et coordonnées, modifiables par qui tient les dossiers. */
export function FormulaireEtatCivil({ employeeId, initial }: { employeeId: string; initial: EtatCivilAffiche }) {
  const op = useOperation();
  const v = (cle: keyof EtatCivilAffiche) => (initial[cle] ?? "").toString();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const donnees = new FormData(e.currentTarget);
        op.lancer(() => modifierEtatCivil(employeeId, donnees));
      }}
      className="space-y-4"
    >
      <Champ libelle="Nom et prénoms" precision="Corrige aussi le nom de son compte, s'il ouvre l'application.">
        <input name="nom" required minLength={2} maxLength={200} defaultValue={v("nom")} className={CLASSE_CHAMP} />
      </Champ>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <Champ libelle="Date de naissance">
            <input name="dateNaissance" type="date" defaultValue={v("dateNaissance")} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          {/* Hors du libellé du champ : une case dans un <label> qui en contient déjà un serait ambiguë. */}
          <label className="mt-1.5 flex items-start gap-2 text-xs text-[var(--encre-douce)]">
            <input type="checkbox" name="anniversaireAnnonce" value="oui" defaultChecked={initial.anniversaireAnnonce} className="mt-0.5 size-4 accent-marque-600" />
            <span>Annoncer son anniversaire à l&apos;équipe (le jour et le mois, jamais l&apos;âge). Décoché, seule la direction est prévenue.</span>
          </label>
        </div>
        <Champ libelle="Lieu de naissance">
          <input name="lieuNaissance" defaultValue={v("lieuNaissance")} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Nationalité">
          <input name="nationalite" defaultValue={v("nationalite")} placeholder="Ivoirienne" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Civilité">
          <select name="civilite" defaultValue={v("civilite")} className={CLASSE_CHAMP}>
            <option value="">—</option>
            {Object.entries(CIVILITES).map(([cle, libelle]) => (
              <option key={cle} value={cle}>
                {libelle}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Sexe">
          <select name="sexe" defaultValue={v("sexe")} className={CLASSE_CHAMP}>
            <option value="">—</option>
            <option value="F">Femme</option>
            <option value="M">Homme</option>
          </select>
        </Champ>
        <Champ libelle="Situation familiale">
          <select name="situationFamiliale" defaultValue={v("situationFamiliale")} className={CLASSE_CHAMP}>
            <option value="">—</option>
            {Object.entries(SITUATIONS).map(([cle, libelle]) => (
              <option key={cle} value={cle}>
                {libelle}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Enfants à charge" precision="Compte dans les parts de l'impôt sur salaire.">
          <input name="enfantsACharge" type="number" min={0} max={30} defaultValue={v("enfantsACharge")} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Téléphone">
          <input name="telephone" defaultValue={v("telephone")} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Adresse électronique">
          <input name="email" type="email" defaultValue={v("email")} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Numéro CNPS">
          <input name="numeroCnps" defaultValue={v("numeroCnps")} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Adresse">
          <input name="adresse" defaultValue={v("adresse")} placeholder="Commune, quartier, repère" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Personne à prévenir" precision="En cas d'urgence : nom et prénoms.">
          <input name="contactUrgence" defaultValue={v("contactUrgence")} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Lien avec le collaborateur">
          <select name="contactUrgenceLien" defaultValue={v("contactUrgenceLien")} className={CLASSE_CHAMP}>
            <option value="">—</option>
            {Object.entries(LIENS_URGENCE).map(([cle, libelle]) => (
              <option key={cle} value={cle}>
                {libelle}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Téléphone de la personne à prévenir">
          <input name="contactUrgenceTelephone" type="tel" defaultValue={v("contactUrgenceTelephone")} placeholder="07 00 00 00 00" className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
      </div>
      <div className="flex items-center justify-end gap-3">
        <Retour resultat={op.resultat} />
        <button type="submit" disabled={op.enCours} className="h-cible rounded-lg bg-marque-500 px-5 text-sm font-semibold text-white disabled:opacity-50">
          {op.enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
}

export interface EtatProfessionnelAffiche {
  emailProfessionnel: string | null;
  telephoneProfessionnel: string | null;
  poste: string;
  postesAutres: string[];
  service: string | null;
  superieurId: string | null;
  finPeriodeEssai: string | null;
  paiementSalaire: string | null;
  coordonneesPaiement: string | null;
}

/**
 * État professionnel : ce qui se modifie. Matricule, contrat et dates
 * d'entrée s'affichent au-dessus, en lecture : ils viennent de l'embauche et
 * le matricule en dérive.
 */
export function FormulaireEtatProfessionnel({
  employeeId,
  initial,
  collegues,
  postes,
  services,
}: {
  employeeId: string;
  initial: EtatProfessionnelAffiche;
  collegues: { id: string; nom: string; poste: string; actif: boolean }[];
  /** Postes actifs du référentiel. Le poste actuel s'y ajoute s'il n'y figure plus. */
  postes: string[];
  /** Services actifs du référentiel. Le service actuel s'y ajoute s'il n'y figure plus. */
  services: string[];
}) {
  const op = useOperation();
  const v = (cle: keyof EtatProfessionnelAffiche) => (initial[cle] ?? "").toString();
  const choixServices = optionsService(services, initial.service);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const donnees = new FormData(e.currentTarget);
        op.lancer(() => modifierEtatProfessionnel(employeeId, donnees));
      }}
      className="space-y-4"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Champ libelle="Contact professionnel" precision="Le numéro utilisé pour l'entreprise, distinct du numéro personnel ; visible de toute l'équipe.">
          <input name="telephoneProfessionnel" type="tel" maxLength={30} defaultValue={v("telephoneProfessionnel")} placeholder={exempleTelephone()} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Adresse e-mail professionnelle" precision="Celle de l'entreprise, distincte de l'adresse personnelle.">
          <input name="emailProfessionnel" type="email" maxLength={120} pattern={motifAdressePro()} title={`Une adresse se terminant par ${domainesTexte()}`} defaultValue={v("emailProfessionnel")} placeholder={`prenom.nom@${domainePrincipal()}`} className={CLASSE_CHAMP} />
        </Champ>
        <ChoixPostes postes={optionsPoste(postes, [initial.poste, ...initial.postesAutres])} principal={initial.poste} autres={initial.postesAutres} />
        <Champ libelle="Service">
          <select name="service" defaultValue={choixServices.find((o) => cleService(o) === cleService(initial.service ?? "")) ?? ""} className={CLASSE_CHAMP}>
            <option value="">— Aucun —</option>
            {choixServices.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Supérieur hiérarchique">
          <select name="superieurId" defaultValue={v("superieurId")} className={CLASSE_CHAMP}>
            <option value="">— Aucun —</option>
            {collegues.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom} · {c.poste}
                {c.actif ? "" : " (sorti)"}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Fin de la période d'essai" precision="Vide s'il n'y a pas d'essai.">
          <input name="finPeriodeEssai" type="date" defaultValue={v("finPeriodeEssai")} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Paiement du salaire">
          <select name="paiementSalaire" defaultValue={v("paiementSalaire")} className={CLASSE_CHAMP}>
            <option value="">—</option>
            {Object.entries(PAIEMENTS_SALAIRE).map(([cle, libelle]) => (
              <option key={cle} value={cle}>
                {libelle}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="RIB ou n° Mobile Money">
          <input name="coordonneesPaiement" maxLength={60} defaultValue={v("coordonneesPaiement")} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
      </div>
      <div className="flex items-center justify-end gap-3">
        <Retour resultat={op.resultat} />
        <button type="submit" disabled={op.enCours} className="h-cible rounded-lg bg-marque-500 px-5 text-sm font-semibold text-white disabled:opacity-50">
          {op.enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
}

/** Photo de la fiche, changée sur place. */
export function PhotoSalarie({ employeeId, photo, nom, peutGerer }: { employeeId: string; photo: string | null; nom: string; peutGerer: boolean }) {
  const champ = useRef<HTMLInputElement>(null);
  const op = useOperation();
  const [erreur, setErreur] = useState<string | null>(null);

  return (
    <div className="flex flex-col items-center gap-2">
      <Portrait photo={photo} nom={nom} taille="grande" forme="portrait" />
      {peutGerer && (
        <>
          <input
            ref={champ}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            aria-label="Choisir une photo"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              setErreur(null);
              try {
                const reduite = await reduirePhoto(f);
                op.lancer(() => changerPhoto(employeeId, reduite));
              } catch (err) {
                setErreur(err instanceof Error ? err.message : "Photo illisible.");
              }
            }}
          />
          <div className="flex gap-2 text-xs">
            <button type="button" disabled={op.enCours} onClick={() => champ.current?.click()} className="text-marque-600 hover:underline">
              {photo ? "Changer" : "Ajouter une photo"}
            </button>
            {photo && (
              <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => changerPhoto(employeeId, null))} className="text-danger-600 hover:underline">
                Retirer
              </button>
            )}
          </div>
          {erreur && <p className="text-xs text-danger-600">{erreur}</p>}
          {op.resultat && !op.resultat.ok && <p className="text-xs text-danger-600">{op.resultat.message}</p>}
        </>
      )}
    </div>
  );
}

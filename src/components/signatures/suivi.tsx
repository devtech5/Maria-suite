"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { useApercu } from "@/components/ui/apercu";
import { confirmer, saisir } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP, Pastille } from "@/components/ui/primitives";
import { annulerDemande, corrigerSignataire, ouvrirPdfDemande, prolongerDemande, relancerDemande, renouvelerCode } from "@/modules/documents/signatures/actions";
import type { MarquePosee } from "@/modules/documents/signatures/donnees";
import { CODE_ESSAIS_MAX, LIBELLE_ETAT, type EtatSignataire } from "@/modules/documents/signatures/regles";

import { MarquesDePage } from "./marque";
import { PdfDemande } from "./pdf-demande";

export interface SignataireSuivi {
  id: string;
  nom: string;
  fonction: string | null;
  interne: boolean;
  moi: boolean;
  email: string | null;
  telephone: string | null;
  etat: EtatSignataire;
  /** « 29 déc. 2026 à 09:12 », selon l'état. */
  quand: string | null;
  motifRefus: string | null;
  /** Pour qui gère la demande : lien personnel, message prêt à envoyer, code. */
  lien: string | null;
  message: string | null;
  code: string | null;
  codeBloque: boolean;
}

const TON: Record<EtatSignataire, "valide" | "danger" | "alerte" | "marque" | "neutre"> = { signe: "valide", refuse: "danger", consulte: "alerte", invite: "marque", attente: "neutre" };
const PETIT = "h-9 rounded-lg border border-[var(--filet)] px-3 text-xs font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50 inline-flex items-center";

/** Où en est chacun, et ce que le demandeur peut faire pour lui. */
export function SignatairesSuivi({ signataires, ouverte, sequentiel }: { signataires: SignataireSuivi[]; ouverte: boolean; sequentiel: boolean }) {
  return (
    <ol className="space-y-2">
      {signataires.map((s, i) => (
        <LigneSignataire key={s.id} s={s} rang={sequentiel ? i + 1 : null} ouverte={ouverte} />
      ))}
    </ol>
  );
}

function LigneSignataire({ s, rang, ouverte }: { s: SignataireSuivi; rang: number | null; ouverte: boolean }) {
  const op = useOperation();
  const [copie, setCopie] = useState(false);
  const [corrige, setCorrige] = useState(false);
  const attendu = ouverte && (s.etat === "invite" || s.etat === "consulte");
  const aVenir = ouverte && s.etat === "attente";

  return (
    <li className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        {rang !== null && <span className="chiffres grid size-6 shrink-0 place-items-center rounded-full bg-[var(--surface-creuse)] text-xs font-bold">{rang}</span>}
        <div className="min-w-0 flex-1 basis-40">
          <p className="text-sm font-semibold">
            {s.nom}
            {s.moi && <span className="font-normal text-[var(--encre-faible)]"> (vous)</span>}
          </p>
          <p className="text-xs text-[var(--encre-faible)]">{[s.fonction, s.interne ? "Collaborateur" : "Extérieur", s.telephone, s.email].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="text-right">
          <Pastille ton={TON[s.etat]}>{LIBELLE_ETAT[s.etat]}</Pastille>
          {s.quand && <p className="chiffres mt-1 text-xs text-[var(--encre-faible)]">{s.quand}</p>}
        </div>
      </div>
      {s.motifRefus && <p className="mt-3 rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-600">{s.motifRefus}</p>}

      {attendu && s.moi && (
        <Link href={`/a-signer/${s.id}`} className="mt-3 inline-flex h-cible items-center rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white">
          Lire et signer
        </Link>
      )}
      {s.lien && s.message && (attendu || aVenir) && (
        <div className="mt-3 border-t border-[var(--filet)] pt-3">
          {s.code && (
            <p className="mb-3 text-sm">
              Code à donner de vive voix : <strong className="chiffres text-base tracking-widest">{s.code}</strong>
              {s.codeBloque && <span className="block text-xs font-semibold text-danger-600">Bloqué après {CODE_ESSAIS_MAX} essais. Donnez-lui un nouveau code.</span>}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {attendu && (
              <>
                <a href={`https://wa.me/${(s.telephone ?? "").replace(/\D/g, "")}?text=${encodeURIComponent(s.message)}`} target="_blank" rel="noreferrer" className={PETIT}>
                  Envoyer par WhatsApp
                </a>
                <button
                  type="button"
                  className={PETIT}
                  onClick={async () => {
                    await navigator.clipboard.writeText(s.lien!);
                    setCopie(true);
                    setTimeout(() => setCopie(false), 2500);
                  }}
                >
                  {copie ? "Lien copié" : "Copier le lien"}
                </button>
                <a href={s.lien} target="_blank" rel="noreferrer" className={PETIT} title="Ouvre l'écran de signature ici : passez votre téléphone au signataire">
                  Faire signer sur cet appareil
                </a>
              </>
            )}
            {s.code && (
              <button type="button" disabled={op.enCours} className={PETIT} onClick={() => op.lancer(() => renouvelerCode(s.id))}>
                Nouveau code
              </button>
            )}
            <button type="button" className={PETIT} onClick={() => setCorrige(true)}>
              Corriger ses coordonnées
            </button>
          </div>
          <Retour resultat={op.resultat} />
          <Fenetre ouverte={corrige} titre={`Coordonnées de ${s.nom}`} sousTitre="Le lien déjà envoyé cesse de fonctionner ; un nouveau le remplace." onFermer={() => setCorrige(false)}>
            <form
              className="space-y-4 px-5 py-4"
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                op.lancer(() => corrigerSignataire(s.id, { telephone: String(d.get("telephone") ?? ""), email: String(d.get("email") ?? "") }), () => setCorrige(false));
              }}
            >
              <Champ libelle="Téléphone (WhatsApp)">
                <input name="telephone" type="tel" defaultValue={s.telephone ?? ""} className={`${CLASSE_CHAMP} chiffres`} />
              </Champ>
              <Champ libelle="E-mail">
                <input name="email" type="email" defaultValue={s.email ?? ""} className={CLASSE_CHAMP} />
              </Champ>
              {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
              <div className="flex justify-end">
                <button type="submit" disabled={op.enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
                  Enregistrer
                </button>
              </div>
            </form>
          </Fenetre>
        </div>
      )}
    </li>
  );
}

/** Relancer, reporter, annuler ; ouvrir le PDF signé. */
export function GestesDemande({ demandeId, reference, ouverte, reprenable, signee, gere }: { demandeId: string; reference: string; ouverte: boolean; /** En cours ou expirée. */ reprenable: boolean; signee: boolean; gere: boolean }) {
  const op = useOperation();
  const { ouvrir, fenetre } = useApercu();
  const [report, setReport] = useState(false);
  const bouton = "h-cible rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";
  const voir = (titre: string, original: boolean): ReactNode => (
    <button
      type="button"
      onClick={() => ouvrir({ titre, nomFichier: `${reference}${original ? "" : "-signe"}.pdf`, typeMime: "application/pdf", signer: () => ouvrirPdfDemande(demandeId, original) })}
      className={original ? bouton : "h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700"}
    >
      {titre}
    </button>
  );

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {signee && voir("PDF signé et certificat", false)}
        {signee && voir("Document d'origine", true)}
        {gere && ouverte && (
          <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => relancerDemande(demandeId))} className={bouton}>
            Relancer maintenant
          </button>
        )}
        {gere && reprenable && (
          <>
            <button type="button" disabled={op.enCours} onClick={() => setReport(true)} className={bouton}>
              Reporter la date limite
            </button>
            <button
              type="button"
              disabled={op.enCours}
              onClick={async () => {
                if (!(await confirmer("Annuler cette demande ? Plus personne ne pourra signer. Les signatures déjà données ne serviront pas."))) return;
                const motif = await saisir({ titre: "Pourquoi l'annuler ?", libelle: "Motif, transmis aux signataires", minimum: 3, maximum: 500, action: "Annuler la demande" });
                if (motif) op.lancer(() => annulerDemande(demandeId, motif));
              }}
              className="h-cible rounded-lg px-3 text-sm font-semibold text-danger-600 hover:bg-danger-50"
            >
              Annuler la demande
            </button>
          </>
        )}
      </div>
      <Retour resultat={op.resultat} />
      {fenetre}
      <Fenetre ouverte={report} titre="Reporter la date limite" sousTitre="Les liens déjà envoyés restent valables." onFermer={() => setReport(false)}>
        <form
          className="space-y-4 px-5 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            const jour = String(new FormData(e.currentTarget).get("echeance") ?? "");
            op.lancer(() => prolongerDemande(demandeId, jour), () => setReport(false));
          }}
        >
          <Champ libelle="Nouvelle date limite">
            <input name="echeance" type="date" required className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
          <div className="flex justify-end">
            <button type="submit" disabled={op.enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
              Reporter
            </button>
          </div>
        </form>
      </Fenetre>
    </div>
  );
}

/** Le document avec les signatures déjà posées. L'exemplaire signé, lui, les porte déjà. */
export function DocumentSuivi({ demandeId, statut, marques }: { demandeId: string; statut: string; marques: MarquePosee[] }) {
  return <PdfDemande demandeId={demandeId} version={statut} calque={(page) => (statut === "signee" ? null : <MarquesDePage marques={marques} page={page} />)} />;
}

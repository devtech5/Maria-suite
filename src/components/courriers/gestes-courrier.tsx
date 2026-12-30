"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { BoutonApercu } from "@/components/ui/apercu";
import { confirmer } from "@/components/ui/dialogues";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP, CLASSE_CHAMP_COMPACT } from "@/components/ui/primitives";
import type { DepartementChoix } from "@/modules/besoins/requetes";
import { accuserCourrier, envoyerCourrier, examinerCourrier, imputerCourrier, ouvrirOriginal, reorienterCourrier, reprendreCourrier, reprendreImputation, retirerCourrier, soumettreCourrier, traiterCourrier } from "@/modules/courriers/actions";
import { CANAUX_ENVOI, DEPARTEMENTS_MAX, INSTRUCTIONS_MAX, MOTIF_RENVOI_MAX, PRIORITES, REPONSE_MAX, type CanalEnvoi, type GestesExamen, type StatutImputation } from "@/modules/courriers/regles";
import { exempleTelephone } from "@/lib/pays";

const BOUTON = "h-9 inline-flex items-center justify-center rounded-lg px-3 text-sm font-semibold disabled:opacity-50";
const SECONDAIRE = `${BOUTON} border border-[var(--filet)] hover:bg-[var(--surface-creuse)]`;
const PRINCIPAL = `${BOUTON} bg-marque-600 text-white hover:bg-marque-700`;
const ZONE = "w-full rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-3.5 py-2.5 text-sm outline-none focus:border-marque-500";

export interface PersonneChoix {
  serviceId: string;
  userId: string;
  nom: string;
}

export function BoutonImputer({ id, departements, personnes, aujourdhui }: { id: string; departements: DepartementChoix[]; personnes: PersonneChoix[]; aujourdhui: string }) {
  return (
    <FormulaireRepliable libelle="Imputer" titre="Imputer le courrier" action={(d) => imputerCourrier(id, d)} valider="Imputer">
      <ChampsImputation departements={departements} personnes={personnes} aujourdhui={aujourdhui} />
    </FormulaireRepliable>
  );
}

function ChampsImputation({ departements, personnes, aujourdhui }: { departements: DepartementChoix[]; personnes: PersonneChoix[]; aujourdhui: string }) {
  const [choisis, setChoisis] = useState<string[]>([]);
  const eux = choisis.length === 1 ? personnes.filter((p) => p.serviceId === choisis[0]) : [];
  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Départements concernés</legend>
        <div className="max-h-64 divide-y divide-[var(--filet)] overflow-y-auto rounded-lg border border-[var(--filet)]">
          {departements.map((d) => (
            <label key={d.id} className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
              <input
                type="checkbox"
                name="serviceIds"
                value={d.id}
                checked={choisis.includes(d.id)}
                disabled={!choisis.includes(d.id) && choisis.length >= DEPARTEMENTS_MAX}
                onChange={(e) => setChoisis((c) => (e.target.checked ? [...c, d.id] : c.filter((x) => x !== d.id)))}
                className="size-5 shrink-0"
              />
              <span>
                {d.libelle}
                {d.sansCompte && <span className="block text-xs text-[var(--encre-faible)]">Personne n&apos;y a encore de compte : la direction recevra le courrier.</span>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {eux.length > 0 && (
        <Champ libelle="À l'attention de" precision="Facultatif. Sinon, tout le département le reçoit.">
          <select key={choisis[0]} name="destinataireUserId" defaultValue="" className={CLASSE_CHAMP}>
            <option value="">— Tout le département —</option>
            {eux.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.nom}
              </option>
            ))}
          </select>
        </Champ>
      )}
      <Champ libelle="Instructions">
        <textarea name="instructions" rows={3} maxLength={INSTRUCTIONS_MAX} placeholder="Pour avis, pour suite à donner, pour information…" className={ZONE} />
      </Champ>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Réponse attendue le" precision="Facultatif.">
          <input type="date" name="delaiReponse" min={aujourdhui} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Priorité">
          <select name="priorite" defaultValue="normale" className={CLASSE_CHAMP}>
            {Object.entries(PRIORITES).map(([cle, libelle]) => (
              <option key={cle} value={cle}>
                {libelle}
              </option>
            ))}
          </select>
        </Champ>
      </div>
      <p className="text-xs text-[var(--encre-faible)]">Une fois transmis, le courrier ne se modifie plus.</p>
    </div>
  );
}

export function BoutonEnvoyer({ id }: { id: string }) {
  return (
    <FormulaireRepliable libelle="Envoyer" titre="Envoyer le courrier" action={(d) => envoyerCourrier(id, d)} valider="Envoyer">
      <ChampsEnvoi />
    </FormulaireRepliable>
  );
}

function ChampsEnvoi() {
  const [canal, setCanal] = useState<CanalEnvoi>("email");
  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Moyen d'envoi" className="grid grid-cols-2 gap-2">
        {(Object.keys(CANAUX_ENVOI) as CanalEnvoi[]).map((c) => (
          <label key={c} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold ${canal === c ? "border-marque-600 bg-marque-600 text-white" : "border-[var(--filet)]"}`}>
            <input type="radio" name="canal" value={c} checked={canal === c} onChange={() => setCanal(c)} className="sr-only" />
            {CANAUX_ENVOI[c]}
          </label>
        ))}
      </div>
      <Champ libelle={canal === "email" ? "Adresse e-mail" : "Numéro WhatsApp"}>
        <input key={canal} name="destinataire" required type={canal === "email" ? "email" : "tel"} placeholder={canal === "email" ? "contact@societe.ci" : exempleTelephone()} className={CLASSE_CHAMP} />
      </Champ>
      <Champ libelle="Message" precision="Facultatif.">
        <textarea name="message" rows={3} maxLength={2000} placeholder={"Bonjour,\nVeuillez trouver notre courrier."} className={ZONE} />
      </Champ>
      <p className="text-xs text-[var(--encre-faible)]">Le destinataire reçoit un lien, valable 60 jours, qui ouvre le courrier sur papier à en-tête et permet de l&apos;imprimer. Une fois transmis, le courrier ne se modifie plus.</p>
    </div>
  );
}

/** Le premier pas : rien ne sort avant l'examen. `direct` : la PDG valide son propre courrier. */
export function BoutonSoumettre({ id, direct }: { id: string; direct: boolean }) {
  const op = useOperation();
  return (
    <div>
      <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => soumettreCourrier(id))} className={`${PRINCIPAL} h-cible`}>
        {direct ? "Valider mon courrier" : "Soumettre à la vérification"}
      </button>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </div>
  );
}

export function BoutonReprendre({ id, valide }: { id: string; valide: boolean }) {
  const op = useOperation();
  const question = valide ? "Reprendre ce courrier pour le corriger ? Sa validation tombe : il repassera par la vérification et la validation." : "Reprendre ce courrier pour le corriger ? Son examen repartira au début.";
  return (
    <div>
      <button type="button" disabled={op.enCours} onClick={async () => (await confirmer(question, { action: "Reprendre" })) && op.lancer(() => reprendreCourrier(id))} className={`${SECONDAIRE} h-cible`}>
        Reprendre pour corriger
      </button>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </div>
  );
}

/** La décision de qui vérifie ou valide. `version` : celle qu'il a sous les yeux. */
export function GestesExamenCourrier({ id, version, gestes }: { id: string; version: number; gestes: GestesExamen }) {
  const op = useOperation();
  const [renvoi, setRenvoi] = useState(false);
  const [motif, setMotif] = useState("");
  const decider = (geste: "verifier" | "valider") => op.lancer(() => examinerCourrier(id, geste, version));
  return (
    <div className="mt-3">
      <div className="actions-ligne flex flex-wrap gap-2">
        {gestes.verifier && (
          <button type="button" disabled={op.enCours} onClick={() => decider("verifier")} className={PRINCIPAL}>
            Déclarer conforme
          </button>
        )}
        {gestes.valider && (
          <button
            type="button"
            disabled={op.enCours}
            onClick={async () => (await confirmer("Valider définitivement ce courrier ? Il pourra s'imprimer et partir chez son destinataire.", { action: "Valider" })) && decider("valider")}
            className={gestes.verifier ? SECONDAIRE : PRINCIPAL}
          >
            Valider
          </button>
        )}
        {gestes.renvoyer && (
          <button type="button" disabled={op.enCours} aria-expanded={renvoi} onClick={() => setRenvoi((r) => !r)} className={SECONDAIRE}>
            Renvoyer
          </button>
        )}
      </div>
      {renvoi && gestes.renvoyer && (
        <div className="mt-2 space-y-2 rounded-xl bg-[var(--surface-creuse)] p-3">
          <textarea value={motif} onChange={(e) => setMotif(e.target.value)} rows={3} maxLength={MOTIF_RENVOI_MAX} aria-label="Ce qu'il faut corriger" placeholder="Ce qu'il faut corriger" className={ZONE} />
          <button type="button" disabled={op.enCours || !motif.trim()} onClick={() => op.lancer(() => examinerCourrier(id, "renvoyer", version, motif))} className={`${PRINCIPAL} h-cible`}>
            Renvoyer à l&apos;auteur
          </button>
        </div>
      )}
      <Retour resultat={op.resultat} />
    </div>
  );
}

export function BoutonRetirer({ id, numero }: { id: string; numero: string }) {
  const op = useOperation();
  const routeur = useRouter();
  return (
    <div>
      <button
        type="button"
        disabled={op.enCours}
        onClick={async () => (await confirmer(`Retirer le courrier ${numero} ? Il quitte la liste ; son numéro n'est pas réattribué.`)) && op.lancer(() => retirerCourrier(id), () => routeur.push("/courriers"))}
        className="h-cible rounded-lg border border-[var(--filet)] px-3.5 text-sm font-medium text-danger-600 hover:bg-[var(--surface-creuse)]"
      >
        Retirer
      </button>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </div>
  );
}

export function BoutonOriginal({ id, nom, type }: { id: string; nom: string; type: string | null }) {
  return (
    <BoutonApercu piece={{ titre: nom, nomFichier: nom, typeMime: type, signer: () => ouvrirOriginal(id) }} className="max-w-full truncate text-left text-sm font-semibold text-marque-600 hover:underline">
      {nom}
    </BoutonApercu>
  );
}

/** Ce que le département fait du courrier qui lui est imputé. */
export function GestesImputation({ id, statut, serviceId, traiter, reprendre, departements }: { id: string; statut: StatutImputation; serviceId: string; traiter: boolean; reprendre: boolean; departements: DepartementChoix[] }) {
  const op = useOperation();
  const [panneau, setPanneau] = useState<"repondre" | "orienter" | null>(null);
  const [vers, setVers] = useState("");
  const [mot, setMot] = useState("");
  if (!traiter && !reprendre) return null;
  const basculer = (p: "repondre" | "orienter") => setPanneau((avant) => (avant === p ? null : p));
  return (
    <div className="mt-3">
      <div className="actions-ligne flex flex-wrap gap-2">
        {traiter && statut === "impute" && (
          <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => accuserCourrier(id))} className={PRINCIPAL}>
            Accuser réception
          </button>
        )}
        {traiter && (
          <>
            <button type="button" disabled={op.enCours} aria-expanded={panneau === "repondre"} onClick={() => basculer("repondre")} className={statut === "recu" ? PRINCIPAL : SECONDAIRE}>
              Répondre
            </button>
            <Link href={`/courriers/nouveau?reponse=${id}`} className={SECONDAIRE}>
              Répondre par courrier
            </Link>
            <button type="button" disabled={op.enCours} aria-expanded={panneau === "orienter"} onClick={() => basculer("orienter")} className={SECONDAIRE}>
              Réorienter
            </button>
          </>
        )}
        {reprendre && (
          <button type="button" disabled={op.enCours} onClick={async () => (await confirmer("Reprendre cette imputation ? Le département ne verra plus le courrier.")) && op.lancer(() => reprendreImputation(id))} className={`${SECONDAIRE} text-danger-600`}>
            Reprendre
          </button>
        )}
      </div>
      {panneau === "repondre" && traiter && (
        <div className="mt-2 space-y-2 rounded-xl bg-[var(--surface-creuse)] p-3">
          <textarea value={mot} onChange={(e) => setMot(e.target.value)} rows={4} maxLength={REPONSE_MAX} aria-label="Votre réponse" placeholder="Votre réponse, ou ce qui a été fait" className={ZONE} />
          <button type="button" disabled={op.enCours || !mot.trim()} onClick={() => op.lancer(() => traiterCourrier(id, mot))} className={`${PRINCIPAL} h-cible`}>
            Répondre et clôturer
          </button>
        </div>
      )}
      {panneau === "orienter" && traiter && (
        <div className="mt-2 flex flex-wrap gap-2 rounded-xl bg-[var(--surface-creuse)] p-3">
          <select value={vers} onChange={(e) => setVers(e.target.value)} aria-label="Bon département" className={`${CLASSE_CHAMP_COMPACT} min-w-0 flex-1 basis-40`}>
            <option value="">— Le bon département —</option>
            {departements
              .filter((d) => d.id !== serviceId)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.libelle}
                </option>
              ))}
          </select>
          <button type="button" disabled={op.enCours || !vers} onClick={() => op.lancer(() => reorienterCourrier(id, vers))} className={`${PRINCIPAL} h-cible`}>
            Transmettre
          </button>
        </div>
      )}
      <Retour resultat={op.resultat} />
    </div>
  );
}

/** Remettre à l'expéditeur la réponse qu'on vient d'écrire : elle clôt l'imputation. */
export function BoutonRemettre({ imputationId, courrierId, a }: { imputationId: string; courrierId: string; a: string }) {
  const op = useOperation();
  return (
    <div>
      <button type="button" disabled={op.enCours} onClick={async () => (await confirmer(`Remettre cette réponse à ${a} ? Elle ne se modifiera plus.`, { action: "Remettre" })) && op.lancer(() => traiterCourrier(imputationId, "", courrierId))} className={`${PRINCIPAL} h-cible`}>
        Remettre la réponse
      </button>
      <Retour resultat={op.resultat} />
    </div>
  );
}

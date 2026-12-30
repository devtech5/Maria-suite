import type { ReactNode } from "react";

import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import { GrilleVisas } from "@/components/signatures/grille-visas";
import type { IdentiteEntreprise } from "@/lib/identite";
import { parametre } from "@/lib/parametres";
import { dateLocale, villeEntreprise } from "@/lib/reglages";
import { CATEGORIES, SANCTIONS, joursCalendaires } from "@/modules/discipline/regles";
import type { DossierVue } from "@/modules/discipline/requetes";
import type { CaseImprimee } from "@/modules/documents/visas/regles";
import { CIVILITES, civiliteConnue } from "@/modules/personnes/calcul";

export type PieceDiscipline = "rapport" | "demande" | "sanction";
export const TITRES_PIECE: Record<PieceDiscipline, string> = { rapport: "Rapport des faits", demande: "Demande d'explications", sanction: "Notification de sanction" };

const JOUR = dateLocale({ dateStyle: "long" });
const jour = (iso: string) => JOUR.format(new Date(`${iso}T12:00:00Z`));

/** Texte saisi, imprimé tel quel. */
const Cite = ({ children }: { children: ReactNode }) => (
  <p className="whitespace-pre-wrap border-l-2 border-black/40 pl-[3mm]" translate="no">
    {children}
  </p>
);

/** Le rapport, la demande et la notification d'un dossier, sur papier à en-tête. */
export function DocumentDiscipline({ identite, dossier: d, piece, cases, reglement }: { identite: IdentiteEntreprise; dossier: DossierVue; piece: PieceDiscipline; cases: readonly CaseImprimee[]; reglement: boolean }) {
  const civilite = d.civilite && civiliteConnue(d.civilite) ? `${CIVILITES[d.civilite]} ` : "";
  const date = piece === "rapport" ? d.createdAt : piece === "demande" ? d.demandeeLe! : d.decideLe!;
  const base = reglement ? "au règlement intérieur et au droit du travail" : "au droit du travail";
  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">{TITRES_PIECE[piece]}</p>
        <p className="text-[9pt]">
          N° <span className="font-semibold">{d.numero}</span> · Confidentiel
        </p>
      </TitreDocument>

      {piece === "sanction" && d.annuleLe && <p className="mt-[5mm] border-2 border-red-700 px-[3mm] py-[2mm] text-center font-bold uppercase text-red-700">Sanction annulée le {JOUR.format(d.annuleLe)}</p>}

      <div className="mt-[5mm] text-[10pt] leading-[1.5]">
        <p>{piece === "rapport" ? "Collaborateur concerné :" : "À l'attention de"}</p>
        <p className="font-bold" translate="no">
          {civilite}
          {d.nom}
        </p>
        <p>
          {d.poste}, matricule {d.matricule}
        </p>
        {piece !== "rapport" && <p className="mt-[2mm] text-[9pt] italic">Remise en main propre contre décharge</p>}
      </div>

      <div className="mt-[5mm] space-y-[2.5mm] text-[10pt] leading-[1.45]">{piece === "rapport" ? <Rapport d={d} /> : piece === "demande" ? <Demande d={d} base={base} /> : <Notification d={d} base={base} />}</div>

      {/* D'un bloc : des cases de signature seules sur une feuille ne disent plus ce qu'on signe. */}
      <div className="break-inside-avoid">
        <p className="mt-[5mm] text-right text-[10pt]">
          Fait à {identite.ville ?? villeEntreprise()}, le {JOUR.format(date)}
        </p>
        <GrilleVisas cases={cases} hauteur="28mm" />
      </div>
    </FeuilleA4>
  );
}

function Rapport({ d }: { d: DossierVue }) {
  const lignes: [string, string][] = [
    ["Nature des faits", CATEGORIES[d.categorie].libelle],
    ["Date des faits", jour(d.faitsLe)],
    ["Lieu", d.lieu ?? "Non précisé"],
    ["Connus de l'entreprise le", jour(d.connuLe)],
    ["Témoins", d.temoins ?? "Aucun indiqué"],
    ["Sanction proposée", d.sanctionProposee ? SANCTIONS[d.sanctionProposee].libelle : "Aucune"],
    ["Rapporté par", d.signaleParNom ?? "—"],
  ];
  return (
    <>
      <dl className="grid grid-cols-[54mm_1fr] gap-y-[1.5mm]">
        {lignes.map(([titre, valeur]) => (
          <div key={titre} className="contents">
            <dt className="font-semibold">{titre}</dt>
            <dd>{valeur}</dd>
          </div>
        ))}
      </dl>
      <p className="pt-[2mm] font-semibold">Description des faits</p>
      <Cite>{d.faits}</Cite>
      <p>La proposition ci-dessus est un avis. La décision revient à la direction, après les explications de la personne.</p>
    </>
  );
}

const lesFaits = (d: DossierVue) => `${CATEGORIES[d.categorie].libelle}, le ${jour(d.faitsLe)}${d.lieu ? ` (${d.lieu})` : ""}.`;

function Demande({ d, base }: { d: DossierVue; base: string }) {
  return (
    <>
      <p>Les faits suivants nous ont été rapportés :</p>
      <p className="font-semibold">{lesFaits(d)}</p>
      <Cite>{d.faits}</Cite>
      <p>
        Conformément {base}, nous vous demandons de nous donner vos explications, par écrit ou oralement, dans un délai de {d.delaiHeures} heures à compter de la remise de cette lettre.
      </p>
      <p>Vous pouvez vous faire assister par le délégué du personnel ou par un collègue de votre choix.</p>
      <p>Cette demande n&apos;est pas une sanction. Sans réponse de votre part dans ce délai, la direction pourra se prononcer sur les éléments dont elle dispose.</p>
    </>
  );
}

function Notification({ d, base }: { d: DossierVue; base: string }) {
  const jours = d.miseAPiedDebut && d.miseAPiedFin ? joursCalendaires(d.miseAPiedDebut, d.miseAPiedFin) : 0;
  return (
    <>
      <p>
        Le {JOUR.format(d.demandeeLe!)}, nous vous avons demandé des explications sur les faits suivants : {lesFaits(d)}
      </p>
      <p>{d.explications ? `Vous nous les avez données le ${JOUR.format(d.expliqueLe!)}. Nous les avons examinées.` : "Vous n'avez pas donné d'explications dans le délai qui vous était accordé."}</p>
      <p>Pour les motifs ci-dessous, et conformément {base}, nous vous notifions la sanction suivante :</p>
      <div className="border-2 border-black/70 px-[4mm] py-[2.5mm] text-center">
        <p className="text-[12pt] font-bold uppercase">
          {d.sanction === "avertissement" ? "Avertissement écrit" : d.sanction === "licenciement" ? `Licenciement${d.fauteLourde ? " pour faute lourde" : ""}` : `Mise à pied sans salaire de ${jours} jour${jours > 1 ? "s" : ""}`}
        </p>
        {jours > 0 && <p>{jours > 1 ? `Du ${jour(d.miseAPiedDebut!)} au ${jour(d.miseAPiedFin!)} inclus` : `Le ${jour(d.miseAPiedDebut!)}`}</p>}
      </div>
      <p className="font-semibold">Motifs</p>
      <Cite>{d.motifs}</Cite>
      <p>
        Vous pouvez contester cette décision par une réclamation écrite à la direction, qui vous répondra sous {parametre("disciplineRecoursJours")} jours, puis auprès de l&apos;inspection du travail et du tribunal du travail.
      </p>
      <p className="text-[9pt]">Copie : inspection du travail ; délégué du personnel s&apos;il y en a un ; dossier individuel.</p>
    </>
  );
}

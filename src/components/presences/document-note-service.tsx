import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import { GrilleVisas, ZoneVisa } from "@/components/signatures/grille-visas";
import type { IdentiteEntreprise } from "@/lib/identite";
import { villeEntreprise } from "@/lib/reglages";
import type { CaseImprimee } from "@/modules/documents/visas/regles";
import type { NoteVue } from "@/modules/presences/notes";
import { jourEntier } from "@/modules/presences/notes-regles";

/** La note de service sur papier à en-tête. Tant qu'elle n'est pas publiée, elle s'imprime marquée « projet » ; annulée, barrée de son motif. */
export function DocumentNoteService({ identite, note: n, jour, cases }: { identite: IdentiteEntreprise; note: NoteVue; jour: string; cases: CaseImprimee[] }) {
  const pdg = cases.find((c) => c.place === "pdg");
  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">Note de service</p>
        {n.numero && (
          <p className="text-[9pt]">
            N° <span className="font-semibold">{n.numero}</span>
          </p>
        )}
      </TitreDocument>

      {n.statut !== "publiee" && (
        <p className="mt-[6mm] border-2 border-red-700 px-[3mm] py-[2mm] text-center text-[10pt] font-bold uppercase text-red-700">
          {n.statut === "annulee" ? `Note annulée — ${n.motifAnnulation}` : "Projet, non publié"}
        </p>
      )}

      <p className="mt-[12mm] text-[10.5pt]">
        <span className="font-bold">Destinataires :</span> l&apos;ensemble du personnel
      </p>
      <p className="mt-[3mm] text-[10.5pt]">
        <span className="font-bold">Objet :</span> <span translate="no">{n.objet}</span>
      </p>

      <div className="mt-[9mm] space-y-[5mm] text-justify text-[11pt] leading-[1.7]" translate="no">
        {n.corps.split(/\n+/).filter(Boolean).map((p, rang) => (
          <p key={rang}>{p}</p>
        ))}
      </div>

      <p className="mt-[12mm] text-right text-[11pt]">
        Fait à {identite.ville ?? villeEntreprise()}, le {jourEntier(jour)}
      </p>

      <div className="mt-[8mm] ml-auto w-[80mm] text-center text-[10pt] [break-inside:avoid]">
        <p className="font-semibold">{pdg?.qualite ?? "La Direction"}</p>
        <div className="mt-[3mm] flex h-[32mm] border border-dashed border-black/40 p-[1mm]" aria-label="Signature et cachet">
          <ZoneVisa c={pdg} className="flex-1" />
        </div>
        {pdg?.nom && <p className="mt-[2mm] font-semibold">{pdg.nom}</p>}
      </div>
      <GrilleVisas cases={cases.filter((c) => c.place !== "pdg")} />
    </FeuilleA4>
  );
}

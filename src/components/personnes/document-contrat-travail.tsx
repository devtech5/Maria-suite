import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import type { IdentiteEntreprise } from "@/lib/identite";
import { dateLongue } from "@/modules/personnes/attestations";
import { comparutionEmployeur, comparutionSalarie, LIBELLE_MODELE } from "@/modules/personnes/contrats";
import type { ContratTravail } from "@/modules/personnes/contrats-donnees";
import { GrilleVisas, ZoneVisa } from "@/components/signatures/grille-visas";
import type { CaseImprimee } from "@/modules/documents/visas/regles";
import { villeEntreprise } from "@/lib/reglages";

/**
 * Le contrat de travail sur papier à en-tête : parties, articles figés à la
 * génération, lieu et date, double cadre de signature précédé de « Lu et
 * approuvé ». Il court sur plusieurs pages : l'en-tête et le pied se
 * répètent (`FeuilleA4`), un article ne se coupe pas. Un contrat annulé
 * s'imprime barré de la mention.
 */
export function DocumentContratTravail({ identite, contrat: c, cases = [] }: { identite: IdentiteEntreprise; contrat: ContratTravail; cases?: CaseImprimee[] }) {
  const de = (place: string) => cases.find((x) => x.place === place);
  const d = c.donnees;
  const stage = d.modele === "stage";

  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">{LIBELLE_MODELE[d.modele]}</p>
        <p className="text-[9pt]">
          N° <span className="font-semibold">{c.numero}</span>
        </p>
      </TitreDocument>

      {c.annuleLe && (
        <p className="mt-[6mm] border-2 border-red-700 px-[3mm] py-[2mm] text-center text-[10pt] font-bold uppercase text-red-700">
          Contrat annulé — {c.motifAnnulation}
        </p>
      )}

      <div className="mt-[8mm] space-y-[3mm] text-justify text-[10pt] leading-[1.55]">
        <p className="font-semibold">Entre les soussignés :</p>
        <p>{comparutionEmployeur(d)}</p>
        <p className="text-center font-semibold">d&apos;une part,</p>
        <p className="font-semibold">Et :</p>
        <p>{comparutionSalarie(d)}</p>
        <p className="text-center font-semibold">d&apos;autre part,</p>
        <p>Il a été convenu et arrêté ce qui suit :</p>
      </div>

      <div className="mt-[5mm] space-y-[4mm] text-justify text-[10pt] leading-[1.55]">
        {c.articles.map((a, i) => (
          <section key={a.titre} className="break-inside-avoid">
            <h2 className="mb-[1mm] text-[10.5pt] font-bold">
              Article {i + 1} — {a.titre}
            </h2>
            {a.paragraphes.map((p) => (
              <p key={p} className="mb-[1.5mm]">
                {p}
              </p>
            ))}
          </section>
        ))}
      </div>

      <p className="mt-[8mm] break-inside-avoid text-right text-[10pt]">
        Fait à {identite.ville ?? villeEntreprise()}, le {dateLongue(c.genereLe)}, en deux exemplaires originaux.
      </p>

      <div className="mt-[6mm] grid break-inside-avoid grid-cols-2 gap-[10mm] text-center text-[10pt]">
        <div>
          <p className="font-semibold">{stage ? "Le Stagiaire" : "Le Salarié"}</p>
          <p className="text-[8.5pt] italic">« Lu et approuvé »</p>
          <div className="mt-[2mm] flex h-[30mm] border border-dashed border-black/40 p-[1mm]" aria-label="Signature du salarié">
            <ZoneVisa c={de("salarie")} className="flex-1" />
          </div>
          <p className="mt-[2mm] font-semibold">{d.nom}</p>
        </div>
        <div>
          <p className="font-semibold">Pour l&apos;Employeur</p>
          <p className="text-[8.5pt] italic">« Lu et approuvé »</p>
          <div className="mt-[2mm] flex h-[30mm] border border-dashed border-black/40 p-[1mm]" aria-label="Signature et cachet de l'employeur">
            <ZoneVisa c={de("employeur")} className="flex-1" />
          </div>
          <p className="mt-[2mm] font-semibold">{d.signataireNom}</p>
          <p className="text-[9pt]">{d.signataireQualite}</p>
        </div>
      </div>
      <GrilleVisas cases={cases.filter((x) => x.place !== "salarie" && x.place !== "employeur")} />
    </FeuilleA4>
  );
}

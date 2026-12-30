import type { Metadata } from "next";
import Link from "next/link";

import { EnTetePage } from "@/components/ui/primitives";
import { parametre } from "@/lib/parametres";
import { CATEGORIES, SANCTIONS } from "@/modules/discipline/regles";

export const metadata: Metadata = { title: "Fautes et sanctions" };

const CARTE = "rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm";

/** Ce que prévoit le règlement, lisible par tous : l'échelle, les fautes, la procédure et les droits de chacun. */
export default function PageSanctions() {
  const fautes = Object.entries(CATEGORIES);
  const etapes = [
    ["Le supérieur direct rapporte les faits", "Un rapport daté, avec ses pièces. Une remarque orale n'est pas une sanction."],
    ["La direction demande des explications", `Par écrit, remise contre décharge. La personne a ${parametre("disciplineReponseHeures")} heures pour répondre par écrit ou oralement, assistée d'un délégué du personnel ou d'un collègue de son choix.`],
    ["La direction décide", `Une sanction écrite et motivée, notifiée dans les ${parametre("disciplineSanctionJours")} jours ouvrables qui suivent les explications, ou un classement sans suite.`],
    ["Copie à l'inspection du travail", "Et au délégué du personnel, s'il y en a un. La décision est classée au dossier de la personne."],
  ];
  const garanties = [
    "La sanction est proportionnée à la faute et tient compte des antécédents.",
    "Les mêmes faits ne se sanctionnent pas deux fois, et jamais par une amende.",
    `Des faits connus depuis plus de ${parametre("disciplinePrescriptionMois")} mois ne se sanctionnent plus.`,
    `Une sanction de plus de ${parametre("disciplineAntecedentMois")} mois ne peut plus en appuyer une nouvelle.`,
    "Personne n'est sanctionné pour s'être retiré de bonne foi d'un danger, ni pour avoir subi ou signalé un harcèlement.",
    `Une sanction se conteste : réclamation écrite à la direction, qui répond sous ${parametre("disciplineRecoursJours")} jours, puis inspection du travail et tribunal du travail.`,
  ];
  return (
    <>
      <EnTetePage titre="Fautes et sanctions" sousTitre="L'échelle du règlement intérieur, la procédure et vos droits" />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={CARTE}>
          <h2 className="mb-3 font-bold">L&apos;échelle des sanctions</h2>
          <ol className="space-y-2">
            {Object.values(SANCTIONS).map((s, i) => (
              <li key={s.libelle} className="flex items-center gap-3 rounded-xl bg-[var(--surface-creuse)] px-3 py-2.5">
                <span className="chiffres flex size-7 shrink-0 items-center justify-center rounded-full bg-marque-600 text-sm font-bold text-white">{i + 1}</span>
                <span className="font-medium">{s.libelle}</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-[var(--encre-douce)]">
            L&apos;ordre va de la plus légère à la plus lourde. Une mise à pied se compte en jours de calendrier et n&apos;est pas payée. Un contrat à durée déterminée ne se rompt avant son terme que pour une faute lourde.
          </p>
        </section>

        <section className={CARTE}>
          <h2 className="mb-3 font-bold">La procédure</h2>
          <ol className="space-y-3">
            {etapes.map(([titre, texte], i) => (
              <li key={titre} className="flex gap-3">
                <span className="chiffres font-bold text-marque-600">{i + 1}.</span>
                <span>
                  <span className="block font-medium">{titre}</span>
                  <span className="block text-sm text-[var(--encre-douce)]">{texte}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className={CARTE}>
          <h2 className="mb-3 font-bold">Ce qui peut être sanctionné</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            {fautes.filter(([cle, f]) => !f.lourde && cle !== "autre").map(([cle, f]) => (
              <li key={cle}>{f.libelle}</li>
            ))}
          </ul>
          <h3 className="mb-2 mt-4 text-sm font-bold">Peut constituer une faute lourde</h3>
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            {fautes.filter(([, f]) => f.lourde).map(([cle, f]) => (
              <li key={cle}>{f.libelle}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-[var(--encre-douce)]">Ces listes ne sont pas limitatives. Seul le tribunal a le dernier mot sur la gravité d&apos;une faute.</p>
        </section>

        <section className={CARTE}>
          <h2 className="mb-3 font-bold">Vos garanties</h2>
          <ul className="list-disc space-y-2 pl-5 text-sm">
            {garanties.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
          <Link href="/reglement" className="mt-4 inline-block text-sm font-semibold text-marque-600 hover:underline">
            Lire le règlement intérieur
          </Link>
        </section>
      </div>
    </>
  );
}

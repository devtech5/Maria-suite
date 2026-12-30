import Link from "next/link";

import { EtatVide, Pastille } from "@/components/ui/primitives";
import { fmt, fmtDateIso } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { LIBELLE_STATUT_PASSATION, piecesManquantes } from "@/modules/activite-commerciale/regles";
import type { PassationVue } from "@/modules/activite-commerciale/requetes";

import { PasserAuxTravaux, RepondrePassation } from "./formulaires";

const TON = { transmise: "alerte", acceptee: "valide", renvoyee: "danger" } as const;

/** Les dossiers de passation, côté commercial comme côté travaux : les gestes offerts dépendent de qui regarde. */
export function ListePassations({
  passations,
  peutRepondre,
  peutCompleter,
  voitMontant,
  conducteurs,
  chantiers,
  vide,
}: {
  passations: PassationVue[];
  peutRepondre: (p: PassationVue) => boolean;
  peutCompleter: (p: PassationVue) => boolean;
  voitMontant: boolean;
  conducteurs: { userId: string; nom: string }[];
  chantiers: { id: string; nom: string }[];
  vide: string;
}) {
  if (passations.length === 0) return <EtatVide titre="Aucun dossier de passation" message={vide} />;
  return (
    <ul className="grid gap-3 lg:grid-cols-2">
      {passations.map((p) => {
        const manquantes = piecesManquantes(p.pieces);
        const repond = p.statut === "transmise" && peutRepondre(p);
        const complete = p.statut === "renvoyee" && peutCompleter(p);
        return (
          <li key={p.id} className="flex flex-col gap-3 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="chiffres text-xs text-[var(--encre-faible)]">
                  {p.numero} · {p.affaireNumero}
                </p>
                <h3 className="font-semibold">{p.affaireTitre}</h3>
                <p className="text-sm text-[var(--encre-douce)]">
                  {p.client}
                  {voitMontant && p.montant > 0 && <span className="chiffres"> · {fmt(p.montant)} {symboleCourt()}</span>}
                </p>
              </div>
              <Pastille ton={TON[p.statut]}>{LIBELLE_STATUT_PASSATION[p.statut]}</Pastille>
            </div>
            <p className="whitespace-pre-line text-sm">{p.perimetre}</p>
            <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
              {(
                [
                  ["Conducteur des travaux", p.destinataire],
                  ["Transmis par", p.auteur],
                  ["Début prévu", p.debutPrevu && fmtDateIso(p.debutPrevu)],
                  ["Fin prévue", p.finPrevue && fmtDateIso(p.finPrevue)],
                  ["Délais promis", p.delais],
                  ["Contact client", p.contactClient],
                  ["Vigilance", p.vigilance],
                ] as const
              ).map(([libelle, valeur]) =>
                valeur ? (
                  <div key={libelle}>
                    <dt className="text-xs text-[var(--encre-faible)]">{libelle}</dt>
                    <dd className="whitespace-pre-line">{valeur}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            <p className="text-sm">
              {manquantes.length === 0 ? (
                <span className="text-valide-600">Dossier complet</span>
              ) : (
                <span className="text-alerte-600">Manque : {manquantes.join(", ")}</span>
              )}
            </p>
            {p.statut === "renvoyee" && p.motifRenvoi && <p className="rounded-lg bg-danger-50 px-3 py-2 text-sm text-danger-600">Demandé par les travaux : {p.motifRenvoi}</p>}
            {(repond || complete || p.projetId) && (
              <div className="actions-ligne mt-auto flex flex-wrap items-center gap-2">
                {repond && <RepondrePassation id={p.id} manquantes={manquantes} />}
                {complete && <PasserAuxTravaux affaire={{ id: p.affaireId, titre: p.affaireTitre }} conducteurs={conducteurs} chantiers={chantiers} valeurs={p} />}
                {p.projetId && (
                  <Link href={`/projets/${p.projetId}`} className="text-sm font-semibold text-marque-600 hover:underline">
                    {p.projetCode} · {p.projet}
                  </Link>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

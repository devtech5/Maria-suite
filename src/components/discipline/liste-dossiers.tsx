import Link from "next/link";

import { Pastille, Tableau, Td, Th, type TonPastille } from "@/components/ui/primitives";
import { dateLocale } from "@/lib/reglages";
import { CATEGORIES, SANCTIONS, STATUTS, finReponse, peutEtreDecide, type Statut } from "@/modules/discipline/regles";
import type { DossierVue } from "@/modules/discipline/requetes";

const TON: Record<Statut, TonPastille> = { signale: "alerte", demande: "marque", explique: "alerte", sanctionne: "danger", classe: "neutre", annule: "neutre" };

const JOUR = dateLocale({ dateStyle: "medium" });
const QUAND = dateLocale({ dateStyle: "medium", timeStyle: "short" });

/** Où en est le dossier ; un délai de réponse passé le rend à décider, sans qu'aucun geste ne l'écrive. */
export function PastilleDossier({ d }: { d: DossierVue }) {
  const echu = d.statut === "demande" && peutEtreDecide(d, new Date());
  return <Pastille ton={echu ? "alerte" : TON[d.statut]}>{echu ? "Sans réponse, à décider" : STATUTS[d.statut]}</Pastille>;
}

function precision(d: DossierVue): string | null {
  if (d.sanction) return SANCTIONS[d.sanction].libelle;
  if (d.statut !== "demande") return null;
  const fin = finReponse(d);
  return fin ? `Réponse avant le ${QUAND.format(fin)}` : "Remise à confirmer";
}

export function ListeDossiers({ liste, avecNom = false }: { liste: DossierVue[]; avecNom?: boolean }) {
  return (
    <Tableau>
      <thead>
        <tr>
          <Th>N°</Th>
          {avecNom && <Th>Collaborateur</Th>}
          <Th>Faits</Th>
          <Th>Date des faits</Th>
          <Th>Où en est-on</Th>
          <Th aligne="droite"> </Th>
        </tr>
      </thead>
      <tbody>
        {liste.map((d) => {
          const detail = precision(d);
          return (
            <tr key={d.id}>
              <Td chiffres>{d.numero}</Td>
              {avecNom && (
                <Td fort>
                  {d.nom}
                  <span className="block text-xs font-normal text-[var(--encre-faible)]">{d.poste}</span>
                </Td>
              )}
              <Td>{CATEGORIES[d.categorie].libelle}</Td>
              <Td chiffres>{JOUR.format(new Date(`${d.faitsLe}T12:00:00Z`))}</Td>
              <Td>
                <PastilleDossier d={d} />
                {detail && <span className="mt-0.5 block text-xs text-[var(--encre-faible)]">{detail}</span>}
              </Td>
              <Td aligne="droite">
                <Link href={`/discipline/${d.id}`} className="font-semibold text-marque-600 hover:underline">
                  Ouvrir
                </Link>
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Tableau>
  );
}

import type { ReactNode } from "react";

import { ActionsPointage } from "@/components/presences/formulaires";
import { Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { heureLocale, jourLocal, minutesTravaillees, retardMinutes, type Horaire } from "@/modules/presences/calcul";
import { formatDuree, minutesEntre } from "@/modules/presences/permissions";
import type { PresenceDuJour } from "@/modules/presences/requetes";

const date = (j: string) => j.split("-").reverse().join("/");

/** Instant dans le fuseau de l'entreprise : « 03/12/2026 à 14:05 ». */
function instant(d: Date, fuseau: string): string {
  return `${date(jourLocal(d, fuseau))} à ${heureLocale(d, fuseau)}`;
}

/** Le détail d'un pointage, ouvert par « Afficher ». */
function FichePointage({ p, fuseau, retard, horaire }: { p: PresenceDuJour; fuseau: string; retard: number; horaire: Horaire }) {
  const fin = p.depart ?? p.derniere;
  const presence = Math.max(0, minutesEntre(p.arrivee, fin));
  const travail = minutesTravaillees(p.arrivee, fin, horaire);
  const lignes: [string, ReactNode][] = [
    ["Personne", p.poste ? `${p.nom} · ${p.poste}` : p.nom],
    ["Jour", date(p.jour)],
    ["Arrivée", retard > 0 ? `${p.arrivee} (retard de ${retard} min)` : p.arrivee],
    ["Dernière activité", p.derniere],
    ["Départ", p.depart ?? "Non pointé"],
    [p.depart ? "Temps de présence" : "Présence vue", formatDuree(presence)],
    ...(travail < presence ? [["Temps de travail, pause déduite", formatDuree(travail)] as [string, ReactNode]] : []),
    ["Pointage", <Pastille key="source" ton={p.source === "automatique" ? "valide" : "neutre"}>{p.source}</Pastille>],
  ];
  if (p.motif) lignes.push(["Motif", p.motif]);
  if (p.corrigeParNom) lignes.push(["Saisi ou corrigé par", p.corrigeParNom]);
  lignes.push(["Créé", instant(p.creeLe, fuseau)]);
  if (p.modifieLe.getTime() - p.creeLe.getTime() > 1000) lignes.push(["Dernière écriture", instant(p.modifieLe, fuseau)]);
  return (
    <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-[10rem_1fr]">
      {lignes.map(([terme, valeur]) => (
        <div key={terme} className="contents">
          <dt className="text-[var(--encre-faible)]">{terme}</dt>
          <dd className="font-medium">{valeur}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Les pointages d'un jour : arrivée, dernière activité, départ, source ; et
 * sur chaque ligne « Afficher », plus « Modifier » et « Supprimer » pour qui
 * administre les pointages.
 */
export function TablePointages({
  lignes,
  fuseau,
  horaire,
  tolerance,
  administrer,
  vide,
}: {
  lignes: PresenceDuJour[];
  fuseau: string;
  /** Horaires en vigueur le jour affiché. */
  horaire: Horaire;
  tolerance: number;
  administrer: boolean;
  /** Message quand aucune ligne ne s'affiche. */
  vide: string;
}) {
  return (
    <Tableau>
      <thead>
        <tr>
          <Th>Personne</Th>
          <Th>Arrivée</Th>
          <Th>Dernière activité</Th>
          <Th>Départ</Th>
          <Th>Pointage</Th>
          <Th aligne="droite"> </Th>
        </tr>
      </thead>
      <tbody>
        {lignes.map((p) => {
          const retard = retardMinutes(p.arrivee, horaire.heureArrivee, tolerance);
          return (
            <tr key={p.id}>
              <Td fort>
                {p.nom}
                {p.poste && <span className="block text-xs font-normal text-[var(--encre-faible)]">{p.poste}</span>}
              </Td>
              <Td chiffres>
                {p.arrivee} {retard > 0 && <Pastille ton="alerte">+{retard} min</Pastille>}
              </Td>
              <Td chiffres>{p.derniere}</Td>
              <Td chiffres>{p.depart ?? "—"}</Td>
              <Td>
                {p.source === "automatique" ? <Pastille ton="valide">automatique</Pastille> : <Pastille ton="neutre">manuel</Pastille>}
                {p.motif && <span className="block text-xs text-[var(--encre-faible)]">{p.motif}</span>}
              </Td>
              <Td aligne="droite">
                <ActionsPointage
                  valeurs={{ id: p.id, nom: p.nom, jour: date(p.jour), arrivee: p.arrivee, depart: p.depart, motif: p.motif }}
                  administrer={administrer}
                  fiche={<FichePointage p={p} fuseau={fuseau} retard={retard} horaire={horaire} />}
                />
              </Td>
            </tr>
          );
        })}
        {lignes.length === 0 && (
          <tr>
            <Td>
              <span className="text-[var(--encre-faible)]">{vide}</span>
            </Td>
          </tr>
        )}
      </tbody>
    </Tableau>
  );
}

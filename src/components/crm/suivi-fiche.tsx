"use client";

import Link from "next/link";

import { Pastille } from "@/components/ui/primitives";
import { fmt, fmtDateIso } from "@/lib/format";
import { LIBELLE_ETAPE, joursDepuis, sansContact, suiviEnRetard } from "@/modules/crm/regles";
import type { SuiviClient } from "@/modules/crm/requetes";
import { LIBELLE_CANAL } from "@/modules/prospection/regles";

import { AnnulerSuivi, CompteRenduSuivi, ModifierEtiquettes, NoterEchange, PlanifierSuivi } from "./gestes";

export interface ContexteCrm {
  aujourdhui: string;
  /** Noter un échange, planifier un suivi. */
  noter: boolean;
  /** Étiqueter. */
  etiqueter: boolean;
  membres: { userId: string; nom: string }[];
  etiquettesConnues: string[];
}

export const SUIVI_VIDE: SuiviClient = { etiquettes: [], dernierContact: null, prochainSuivi: null, echanges: [], envois: [], affaires: [] };

const ORIGINE: Record<string, string> = { devis: "Devis", facture: "Facture", avoir: "Avoir", relance: "Relance", campagne: "Campagne", essai: "Essai" };

/** Étiquettes du client, sous son nom. */
export function EtiquettesFiche({ tiersId, suivi, crm }: { tiersId: string; suivi: SuiviClient; crm: ContexteCrm }) {
  if (suivi.etiquettes.length === 0 && !crm.etiqueter) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {suivi.etiquettes.map((e) => (
        <span key={e} className="rounded-full bg-[var(--surface-creuse)] px-2.5 py-0.5 text-xs font-semibold">
          {e}
        </span>
      ))}
      {crm.etiqueter && <ModifierEtiquettes key={`${tiersId}-${suivi.etiquettes.join("|")}`} tiersId={tiersId} etiquettes={suivi.etiquettes} connues={crm.etiquettesConnues} />}
    </div>
  );
}

/**
 * La relation avec le client : dernier contact, suivis à faire, échanges
 * notés, affaires en cours et messages envoyés.
 */
export function SuiviFiche({ tiersId, nom, suivi, crm }: { tiersId: string; nom: string; suivi: SuiviClient; crm: ContexteCrm }) {
  const options = suivi.affaires.map((a) => ({ id: a.id, numero: a.numero, titre: a.titre }));
  const delai = suivi.dernierContact ? joursDepuis(suivi.dernierContact, crm.aujourdhui) : null;
  return (
    <div className="border-b border-[var(--filet)] p-4">
      <h3 className="mb-2 text-xs font-semibold text-[var(--encre-faible)]">Relation client</h3>

      <dl className="space-y-1.5 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-[var(--encre-faible)]">Dernier contact</dt>
          <dd className={`chiffres text-right ${sansContact(suivi.dernierContact, crm.aujourdhui) ? "font-semibold text-alerte-600" : ""}`}>
            {suivi.dernierContact ? `${fmtDateIso(suivi.dernierContact)} · ${delai === 0 ? "aujourd'hui" : `il y a ${delai} j`}` : "Jamais"}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-[var(--encre-faible)]">Prochain suivi</dt>
          <dd className={`chiffres text-right ${suivi.prochainSuivi && suivi.prochainSuivi < crm.aujourdhui ? "font-semibold text-danger-600" : ""}`}>
            {suivi.prochainSuivi ? fmtDateIso(suivi.prochainSuivi) : "—"}
          </dd>
        </div>
      </dl>

      {crm.noter && (
        <div className="mt-3 flex flex-wrap gap-2">
          <NoterEchange key={`n-${tiersId}`} tiersId={tiersId} nom={nom} aujourdhui={crm.aujourdhui} affaires={options} />
          <PlanifierSuivi key={`p-${tiersId}`} tiersId={tiersId} nom={nom} aujourdhui={crm.aujourdhui} affaires={options} membres={crm.membres} />
        </div>
      )}

      {suivi.affaires.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-xs font-semibold text-[var(--encre-faible)]">Affaires en cours</p>
          <ul className="space-y-1.5">
            {suivi.affaires.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 text-sm">
                <Link href={`/commercial/affaires#affaire-${a.id}`} className="min-w-0 truncate hover:underline">
                  <span className="chiffres text-xs text-[var(--encre-faible)]">{a.numero}</span> {a.titre}
                </Link>
                <span className="flex shrink-0 items-center gap-1.5">
                  <Pastille ton="marque">{LIBELLE_ETAPE[a.etape]}</Pastille>
                  <span className="chiffres font-semibold">{fmt(a.montant)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4">
        <p className="mb-1.5 text-xs font-semibold text-[var(--encre-faible)]">Échanges</p>
        {suivi.echanges.length === 0 ? (
          <p className="text-sm text-[var(--encre-faible)]">Aucun échange noté.</p>
        ) : (
          <ol className="space-y-2 border-l-2 border-[var(--filet)] pl-3">
            {suivi.echanges.map((e) => {
              const retard = suiviEnRetard(e, crm.aujourdhui);
              return (
                <li key={e.id} className="text-sm">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`chiffres text-xs ${retard ? "font-semibold text-danger-600" : "text-[var(--encre-faible)]"}`}>
                      {fmtDateIso(e.dateEchange)}
                      {e.heure ? ` ${e.heure}` : ""}
                    </span>
                    <Pastille>{LIBELLE_CANAL[e.canal]}</Pastille>
                    {e.statut === "prevue" && <Pastille ton={retard ? "danger" : "alerte"}>{retard ? "En retard" : "À faire"}</Pastille>}
                  </div>
                  <p className="font-medium">{e.objet}</p>
                  {e.compteRendu && <p className="whitespace-pre-line text-[var(--encre-douce)]">{e.compteRendu}</p>}
                  <p className="text-xs text-[var(--encre-faible)]">{e.statut === "prevue" ? (e.responsable ? `Par ${e.responsable}` : "") : e.auteur ? `Noté par ${e.auteur}` : ""}</p>
                  {crm.noter && e.statut === "prevue" && (
                    <div className="mt-1 flex items-center gap-2">
                      <CompteRenduSuivi echangeId={e.id} aujourdhui={crm.aujourdhui} />
                      <AnnulerSuivi echangeId={e.id} />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {suivi.envois.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-xs font-semibold text-[var(--encre-faible)]">Messages envoyés</p>
          <ul className="space-y-1">
            {suivi.envois.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 truncate">
                  {ORIGINE[m.origine] ?? m.origine} · {m.canal === "email" ? "E-mail" : "WhatsApp"}
                  {m.objet ? ` · ${m.objet}` : ""}
                </span>
                <span className={`chiffres shrink-0 ${m.statut === "envoye" ? "text-[var(--encre-faible)]" : "text-danger-600"}`}>
                  {m.statut === "envoye" ? fmtDateIso(m.le.slice(0, 10)) : "Échec"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

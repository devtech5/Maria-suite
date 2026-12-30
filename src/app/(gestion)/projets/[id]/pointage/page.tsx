import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ChoixJour } from "@/components/projets/journal-chantier";
import { AnnulationPresence, PointageArrivee, PointageDepart, VersementChantier } from "@/components/projets/pointage-chantier";
import { EnTetePage, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { accesChantier } from "@/modules/projets/journal-acces";
import { aujourdhuiLocal, bilanDuProjet, chantierOuvert, intervenantsActifs, presencesDuJour } from "@/modules/projets/journal";
import { afficherQuantite, dureeLisible, fractionProposee } from "@/modules/projets/journal-regles";
import { ajouterJours, heureLocale } from "@/modules/presences/calcul";

import { OngletsChantier } from "../onglets";

export const metadata: Metadata = { title: "Pointage du chantier" };

const DATE = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/**
 * Pointage du chantier : qui est arrivé, qui est parti, et pour combien. Le
 * départ d'un intervenant payé à la journée écrit son pointage ; le bilan dit,
 * par intervenant, ce que le chantier lui doit, ce qu'il a reçu et le reste.
 */
export default async function PagePointageChantier({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ jour?: string }> }) {
  const { id } = await params;
  const acces = await accesChantier(id);
  if (!acces || !acces.voir) notFound();
  const { session, projet } = acces;
  const aujourdhui = aujourdhuiLocal();
  const demande = (await searchParams).jour;
  const jour = demande && /^\d{4}-\d{2}-\d{2}$/.test(demande) && demande <= aujourdhui ? demande : aujourdhui;

  const [presences, intervenants, bilan] = await Promise.all([
    presencesDuJour(session.organizationId, id, jour),
    acces.pointer ? intervenantsActifs(session.organizationId) : Promise.resolve([]),
    bilanDuProjet(session.organizationId, id),
  ]);
  const ouvert = chantierOuvert(projet.statut);
  const pointer = ouvert && acces.pointer;
  const deja = new Set(presences.map((p) => p.workerId));
  const maintenant = new Date();
  const heureMaintenant = jour === aujourdhui ? heureLocale(maintenant) : "17:00";
  const chemin = `/projets/${id}/pointage`;
  const suivant = ajouterJours(jour, 1);
  const presents = presences.filter((p) => !p.depart).length;

  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/projets" className="text-marque-600 hover:underline">
          ← Projets
        </Link>
      </p>
      <EnTetePage titre={projet.nom} sousTitre={`${projet.code} · Pointage des intervenants`} />
      <OngletsChantier projetId={id} actif="pointage" />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={`${chemin}?jour=${ajouterJours(jour, -1)}`} className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3 text-sm hover:bg-[var(--surface-creuse)]" aria-label="Jour précédent">
          ←
        </Link>
        <ChoixJour jour={jour} max={aujourdhui} chemin={chemin} />
        {suivant <= aujourdhui && (
          <Link href={`${chemin}?jour=${suivant}`} className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3 text-sm hover:bg-[var(--surface-creuse)]" aria-label="Jour suivant">
            →
          </Link>
        )}
        <span className="ml-1 text-sm font-semibold first-letter:uppercase">{DATE.format(new Date(`${jour}T00:00:00Z`))}</span>
      </div>

      <section className="mb-8">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">
            Présences ({presences.length}
            {presents > 0 ? `, dont ${presents} sur place` : ""})
          </h2>
          {pointer && (
            <PointageArrivee
              projetId={id}
              jour={jour}
              heure={jour === aujourdhui ? heureMaintenant : "07:30"}
              intervenants={intervenants.filter((i) => !deja.has(i.id)).map((i) => ({ id: i.id, libelle: `${i.nom} · ${i.qualification} (${i.code})` }))}
            />
          )}
        </div>
        {presences.length === 0 ? (
          <p className="text-sm text-[var(--encre-faible)]">
            Personne n&apos;est pointé ce jour-là.{!acces.pointer ? " Le conducteur de travaux ou le chef de projet pointe les arrivées." : ""}
          </p>
        ) : (
          <Tableau>
            <thead>
              <tr>
                <Th>Intervenant</Th>
                <Th>Arrivée</Th>
                <Th>Départ</Th>
                <Th aligne="droite">Retenu</Th>
                <Th aligne="droite">Engagé</Th>
                {pointer && <Th aligne="droite"> </Th>}
              </tr>
            </thead>
            <tbody>
              {presences.map((p) => (
                <tr key={p.id}>
                  <Td fort>
                    {p.nom}
                    <span className="block text-xs font-normal text-[var(--encre-faible)]">
                      {p.qualification} · {p.code}
                    </span>
                  </Td>
                  <Td chiffres>{heureLocale(p.arrivee)}</Td>
                  <Td chiffres>
                    {p.depart ? (
                      <>
                        {heureLocale(p.depart)}
                        <span className="block text-xs text-[var(--encre-faible)]">{dureeLisible(p.arrivee, p.depart)}</span>
                      </>
                    ) : pointer ? (
                      <PointageDepart
                        projetId={id}
                        presenceId={p.id}
                        heure={heureMaintenant}
                        journee={p.mode === "journee"}
                        fractionProposee={jour === aujourdhui ? fractionProposee(p.arrivee, maintenant) : 1000}
                      />
                    ) : (
                      <span className="text-[var(--encre-faible)]">sur place</span>
                    )}
                  </Td>
                  <Td aligne="droite" chiffres>
                    {p.fraction === null ? "—" : p.mode === "journee" ? `${afficherQuantite(p.fraction)} j` : "présence"}
                  </Td>
                  <Td aligne="droite" chiffres>
                    {p.montant === null ? "—" : `${fmt(p.montant)} ${symboleCourt()}`}
                    {p.piece && <span className="block text-xs text-[var(--encre-faible)]">{p.piece}</span>}
                  </Td>
                  {pointer && (
                    <Td aligne="droite">
                      <AnnulationPresence projetId={id} presenceId={p.id} nom={p.nom} />
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </Tableau>
        )}
        <p className="mt-2 text-xs text-[var(--encre-faible)]">
          Au départ, un intervenant payé à la journée reçoit son pointage (journée ou demi-journée, au taux de sa fiche). À la tâche ou à l&apos;unité, il se pointe au
          rendement depuis le Personnel, en choisissant ce chantier.
        </p>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold">Bilan des intervenants sur ce chantier</h2>
        {bilan.lignes.length === 0 ? (
          <p className="text-sm text-[var(--encre-faible)]">Aucun pointage ni versement rattaché à ce chantier.</p>
        ) : (
          <Tableau>
            <thead>
              <tr>
                <Th>Intervenant</Th>
                <Th aligne="droite">Journées</Th>
                <Th aligne="droite">Dû</Th>
                <Th aligne="droite">Versé</Th>
                <Th aligne="droite">Avances</Th>
                <Th aligne="droite">Reste dû</Th>
                {acces.regler && <Th aligne="droite"> </Th>}
              </tr>
            </thead>
            <tbody>
              {bilan.lignes.map((l) => (
                <tr key={l.workerId}>
                  <Td fort>
                    {l.nom}
                    <span className="block text-xs font-normal text-[var(--encre-faible)]">
                      {l.qualification} · {l.code}
                    </span>
                  </Td>
                  <Td aligne="droite" chiffres>
                    {l.journees ? afficherQuantite(l.journees) : "—"}
                  </Td>
                  <Td aligne="droite" chiffres>
                    {fmt(l.du)}
                  </Td>
                  <Td aligne="droite" chiffres>
                    {fmt(l.verse)}
                  </Td>
                  <Td aligne="droite" chiffres>
                    {fmt(l.avances)}
                  </Td>
                  <Td aligne="droite" chiffres fort>
                    <span className={l.resteDu < 0 ? "text-alerte-600" : undefined}>{l.resteDu < 0 ? `− ${fmt(-l.resteDu)}` : fmt(l.resteDu)}</span>
                  </Td>
                  {acces.regler && (
                    <Td aligne="droite">
                      <VersementChantier projetId={id} workerId={l.workerId} nom={l.nom} resteDu={l.resteDu} />
                    </Td>
                  )}
                </tr>
              ))}
              <tr className="border-t-2 border-[var(--filet)]">
                <Td fort>Total</Td>
                <Td> </Td>
                <Td aligne="droite" chiffres fort>
                  {fmt(bilan.total.du)}
                </Td>
                <Td aligne="droite" chiffres fort>
                  {fmt(bilan.total.verse)}
                </Td>
                <Td aligne="droite" chiffres fort>
                  {fmt(bilan.total.avances)}
                </Td>
                <Td aligne="droite" chiffres fort>
                  {bilan.total.resteDu < 0 ? `− ${fmt(-bilan.total.resteDu)}` : fmt(bilan.total.resteDu)}
                </Td>
                {acces.regler && <Td> </Td>}
              </tr>
            </tbody>
          </Tableau>
        )}
        <p className="mt-2 text-xs text-[var(--encre-faible)]">
          Dû : pointages rattachés au chantier. Versé et avances : bons de paiement non annulés faits au titre du chantier. Reste dû négatif : l&apos;intervenant a reçu plus
          que son travail pointé.
        </p>
      </section>
    </>
  );
}

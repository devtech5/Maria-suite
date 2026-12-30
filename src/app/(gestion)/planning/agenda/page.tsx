import type { Metadata } from "next";
import Link from "next/link";

import { EnTeteImpression, PiedImpression } from "@/components/impression/impression-ecran";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { EnTetePage } from "@/components/ui/primitives";
import { identiteEntreprise } from "@/lib/identite";
import { accesPlanning } from "@/modules/planning/acces";
import { bornesSemaine, titreJour } from "@/modules/planning/affichage";
import { aReplacer, evenementsEntre } from "@/modules/planning/agenda";
import { prochainLibre, type GenreEvenement, type ModeEvenement } from "@/modules/planning/agenda-regles";
import { blocsDuJour, lundiDe, minutesEnHeure } from "@/modules/planning/calcul";
import { echelle } from "@/modules/planning/commun-regles";
import { jourReel } from "@/modules/planning/departement-regles";
import { litEvenement } from "@/modules/planning/deduites";
import { projetsLances } from "@/modules/planning/departement";
import { feriesSur, fuseauEntreprise, membresPlanning } from "@/modules/planning/requetes";
import type { EvenementAgenda } from "@/modules/planning/schema";
import { ajouterJours, heureLocale, instantLocal, jourLocal, minutesDe } from "@/modules/presences/calcul";

import { ActionsAgenda, AReplacer, ChoixTitulaire, GrilleAgenda, type EvenementAffiche } from "./composants";
import { deLaDirection } from "@/lib/reglages";

export const generateMetadata = (): Metadata => ({ title: `Agenda ${deLaDirection()}` });

/**
 * L'agenda de la Présidente, tenu par son assistant(e). Toute l'équipe le
 * lit ; un rendez-vous confidentiel s'y montre « Occupée », rien de plus.
 */
export default async function PageAgenda({ searchParams }: PageProps<"/planning/agenda">) {
  const { session, droits, titulaire, agenda } = await accesPlanning();
  const org = session.organizationId;
  const { semaine } = await searchParams;
  const maintenant = new Date();
  const [fuseau, identite] = await Promise.all([fuseauEntreprise(org), identiteEntreprise(org)]);
  const aujourdhui = jourLocal(maintenant, fuseau);
  const lundi = lundiDe(typeof semaine === "string" && jourReel(semaine) ? semaine : aujourdhui);
  const { du, au } = bornesSemaine(lundi, fuseau);
  const horizon = instantLocal(ajouterJours(aujourdhui, 40), "00:00", fuseau);
  const [evenements, enAttente, prochains, membres, projets, feries] = await Promise.all([
    evenementsEntre(org, du, au),
    agenda.tient ? aReplacer(org) : Promise.resolve([]),
    agenda.tient ? evenementsEntre(org, maintenant, horizon) : Promise.resolve([]),
    membresPlanning(org),
    agenda.tient ? projetsLances(org) : Promise.resolve([]),
    feriesSur(org, lundi < aujourdhui ? lundi : aujourdhui, ajouterJours(lundi > aujourdhui ? lundi : aujourdhui, 45)),
  ]);

  const lecteur = { userId: session.userId, droits };
  const noms = new Map(membres.map((m) => [m.userId, m.nom]));
  const affiche = (e: EvenementAgenda): EvenementAffiche => {
    const lu = agenda.tient || litEvenement(e, lecteur, titulaire?.userId ?? null);
    const dates = { jour: jourLocal(e.debut, fuseau), debut: heureLocale(e.debut, fuseau), jourFin: jourLocal(e.fin, fuseau), fin: heureLocale(e.fin, fuseau) };
    // Masqué au serveur : rien du rendez-vous confidentiel ne part vers le navigateur.
    if (!lu) return { ...dates, id: e.id, version: 0, lu: false, titre: "Occupée", genre: "autre", mode: "sur_place", lieu: null, lien: null, participants: [], participantsNoms: [], invites: null, projetId: null, note: null, confidentiel: true, urgent: e.urgent };
    return {
      ...dates,
      id: e.id,
      version: e.version,
      lu: true,
      titre: e.titre,
      genre: e.genre as GenreEvenement,
      mode: e.mode as ModeEvenement,
      lieu: e.lieu,
      lien: e.lien,
      participants: e.participants,
      participantsNoms: e.participants.map((p) => noms.get(p) ?? "Ancien membre"),
      invites: e.invites,
      projetId: e.projetId,
      note: e.note,
      confidentiel: e.confidentiel,
      urgent: e.urgent,
    };
  };

  const parId = new Map(evenements.map((e) => [e.id, affiche(e)]));
  const jours = Array.from({ length: 7 }, (_, i) => {
    const jour = ajouterJours(lundi, i);
    const blocs = blocsDuJour(
      jour,
      evenements.map((e) => ({ id: e.id, userId: "", statut: "occupe" as const, debut: e.debut, fin: e.fin, lieu: null, note: null, urgent: e.urgent })),
      fuseau,
    );
    return { jour, titre: titreJour(jour), aujourdhui: jour === aujourdhui, ferie: feries.has(jour), blocs: blocs.map((b) => ({ evenement: parId.get(b.id)!, debutMinutes: b.debutMinutes, finMinutes: b.finMinutes })) };
  });
  // Le week-end ne prend de la place que s'il porte un rendez-vous.
  const visibles = jours.filter((j, i) => i < 5 || j.blocs.length > 0 || j.aujourdhui);
  const { debut, fin } = echelle(jours.flatMap((j) => j.blocs.map((b) => ({ debutMinutes: b.debutMinutes, finMinutes: b.finMinutes, sansHeure: false }))));

  const propositions = enAttente.map((e) => {
    const place = prochainLibre(e.fin.getTime() - e.debut.getTime(), e.debut > maintenant ? e.debut : maintenant, prochains, fuseau, feries);
    return { evenement: affiche(e), place: place ? `${titreJour(jourLocal(place.debut, fuseau))} à ${heureLocale(place.debut, fuseau)}` : null };
  });

  const minuteActuelle = minutesDe(heureLocale(maintenant, fuseau));
  const debutUrgence = Math.min(1425, Math.ceil(minuteActuelle / 5) * 5);
  const saisie = agenda.tient
    ? {
        membres: membres.filter((m) => m.userId !== titulaire?.userId),
        projets: projets.map((p) => ({ id: p.id, nom: p.nom })),
        occupes: prochains.map((e) => ({ id: e.id, titre: e.titre, debut: `${jourLocal(e.debut, fuseau)}T${heureLocale(e.debut, fuseau)}`, fin: `${jourLocal(e.fin, fuseau)}T${heureLocale(e.fin, fuseau)}` })),
        maintenant: { jour: aujourdhui, debut: minutesEnHeure(debutUrgence), fin: minutesEnHeure(Math.min(1439, debutUrgence + 60)) },
        jourPropose: lundi > aujourdhui ? lundi : aujourdhui,
      }
    : null;
  const bouton = "flex h-10 items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 text-sm hover:bg-[var(--surface-creuse)]";

  return (
    <>
      <EnTeteImpression identite={identite} />
      <EnTetePage
        titre={`Agenda ${deLaDirection()}`}
        sousTitre={titulaire ? `${titulaire.nom}, semaine du ${titreJour(lundi)} au ${titreJour(ajouterJours(lundi, 6))}.` : `Semaine du ${titreJour(lundi)} au ${titreJour(ajouterJours(lundi, 6))}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <BoutonImprimer />
            {saisie && <ActionsAgenda saisie={saisie} />}
          </div>
        }
      />

      {agenda.tient && !titulaire && <p className="mb-4 rounded-xl border border-alerte-500 bg-alerte-50 px-4 py-3 text-sm text-alerte-600">Aucun compte ne tient le rôle de PDG. Choisissez ci-dessous à qui est cet agenda : ses rendez-vous s&apos;inscriront alors à son planning.</p>}
      {propositions.length > 0 && <AReplacer propositions={propositions} saisie={saisie!} />}

      <nav aria-label="Semaine" className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/planning/agenda?semaine=${ajouterJours(lundi, -7)}`} className={bouton}>
          ‹ Précédente
        </Link>
        <Link href="/planning/agenda" className={bouton}>
          Cette semaine
        </Link>
        <Link href={`/planning/agenda?semaine=${ajouterJours(lundi, 7)}`} className={bouton}>
          Suivante ›
        </Link>
      </nav>

      <GrilleAgenda jours={visibles} debut={debut} fin={fin} minute={minuteActuelle} saisie={saisie} />

      {agenda.tient && <ChoixTitulaire membres={membres} actuel={titulaire?.userId ?? ""} />}
      <PiedImpression identite={identite} />
    </>
  );
}

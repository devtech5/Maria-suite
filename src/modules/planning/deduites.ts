/**
 * Périodes déduites : ce que le planning sait sans qu'on le lui dise.
 *
 * Un congé accordé, une mission confiée, une réunion programmée disent déjà
 * où sera la personne. Les ressaisir en créneau, c'est risquer qu'ils
 * divergent — le congé avancé d'un jour dans Présences, resté à l'ancienne
 * date dans le planning. Ici, chaque pièce devient une période en lecture
 * seule, avec sa référence et le lien vers l'écran qui la tient ; elle se
 * corrige là-bas, jamais depuis le planning.
 *
 * Sans base ni React : les requêtes fournissent les lignes, ces fonctions
 * en tirent les périodes, à l'heure du fuseau de l'entreprise.
 */

import type { Statut as StatutReunion } from "@/modules/meeting/calcul";
import type { StatutMission } from "@/modules/missions/schema";
import { ajouterJours, instantLocal, jourLocal, jourSemaine, NATURES_CONGE, type NatureConge } from "@/modules/presences/calcul";

import { GENRES_DEHORS, type GenreEvenement, type LigneProgramme, type ModeEvenement } from "./agenda-regles";
import type { LignePlanning } from "./departement-regles";
import { chevauche, comparerPriorite, minutesEnHeure, type Creneau, type Origine, type SourcePeriode } from "./calcul";
import type { StatutPlanning } from "./schema";

export const SOURCES: Record<SourcePeriode, { libelle: string; statut: StatutPlanning; ouvrir: string }> = {
  conge: { libelle: "Congé", statut: "en_conge", ouvrir: "Voir le congé" },
  mission: { libelle: "Mission", statut: "en_mission", ouvrir: "Voir la mission" },
  reunion: { libelle: "Réunion", statut: "en_reunion", ouvrir: "Voir la réunion" },
  permission: { libelle: "Permission", statut: "absent", ouvrir: "Voir la permission" },
  ordre_mission: { libelle: "Ordre de mission", statut: "en_mission", ouvrir: "Voir l'ordre de mission" },
  perdiem: { libelle: "Perdiem", statut: "en_deplacement", ouvrir: "Voir le perdiem" },
  tache: { libelle: "Tâche", statut: "occupe", ouvrir: "Voir la tâche" },
  visite: { libelle: "Rendez-vous", statut: "en_reunion", ouvrir: "Voir le visiteur" },
  prospection: { libelle: "Prospection", statut: "occupe", ouvrir: "Voir la prospection" },
  chantier: { libelle: "Chantier", statut: "sur_terrain", ouvrir: "Voir la fiche de chantier" },
  agenda: { libelle: "Agenda", statut: "en_reunion", ouvrir: "Voir l'agenda" },
  departement: { libelle: "Planning du département", statut: "occupe", ouvrir: "Voir le planning du département" },
  semaine: { libelle: "Semaine type", statut: "occupe", ouvrir: "Voir la semaine type" },
};

/** « Mission LIV-2026-00003 · Livraison Bouaké » : la pièce d'où vient la période. */
export function libelleOrigine(o: Origine): string {
  return `${SOURCES[o.source].libelle}${o.reference ? ` ${o.reference}` : ""}${o.titre ? ` · ${o.titre}` : ""}`;
}

/** Une demi-journée de congé se coupe à midi, heure de l'entreprise. */
export const MIDI = "12:00";

/**
 * Une réunion ouverte qui déborde de sa durée prévue tient encore : on la
 * prolonge par tranches, tant que personne ne l'a terminée.
 */
export const PROLONGATION_REUNION_MS = 15 * 60_000;

/** Qui regarde le planning : ce qu'il peut ouvrir décide du titre et du lien. */
export interface Lecteur {
  userId: string;
  droits: ReadonlySet<string>;
}

function minuit(jour: string, fuseau: string): Date {
  return instantLocal(jour, "00:00", fuseau);
}

/** Minuit qui suit cet instant, heure locale. */
function finDuJour(instant: Date, fuseau: string): Date {
  return minuit(ajouterJours(jourLocal(instant, fuseau), 1), fuseau);
}

// --------------------------------------------------------------- congés

export interface CongeSource {
  id: string;
  numero: string;
  /** Compte du collaborateur : le planning appartient à un utilisateur. */
  userId: string;
  nature: NatureConge;
  debut: string;
  fin: string;
  /** Part l'après-midi du premier jour. */
  debutDemi: boolean;
  /** Rentre l'après-midi du dernier jour. */
  finDemi: boolean;
}

/**
 * La période d'un congé accordé. La nature (maladie, maternité…) ne se lit
 * qu'avec le droit d'ouvrir le congé : l'accueil sait que la personne est
 * absente, pas pourquoi.
 */
export function periodeConge(c: CongeSource, lecteur: Lecteur, fuseau: string): Creneau {
  const debut = instantLocal(c.debut, c.debutDemi ? MIDI : "00:00", fuseau);
  let fin = c.finDemi ? instantLocal(c.fin, MIDI, fuseau) : minuit(ajouterJours(c.fin, 1), fuseau);
  // Un seul jour, parti l'après-midi et « rentré l'après-midi » : c'est
  // l'après-midi qui est pris, comme le décompte le compte.
  if (fin <= debut) fin = minuit(ajouterJours(c.fin, 1), fuseau);
  const ouvre = lecteur.droits.has("conges.valider") || (lecteur.userId === c.userId && (lecteur.droits.has("conges.demander") || lecteur.droits.has("presences.consulter")));
  return {
    id: `conge:${c.id}`,
    userId: c.userId,
    // Qui peut ouvrir le congé y voit l'arrêt maladie ou le congé de maternité ;
    // les autres, un congé — comme pour sa nature.
    statut: ouvre && c.nature === "maladie" ? "arret_maladie" : ouvre && c.nature === "maternite" ? "conge_maternite" : SOURCES.conge.statut,
    debut,
    fin,
    lieu: null,
    note: null,
    origine: { source: "conge", reference: c.numero, titre: ouvre ? NATURES_CONGE[c.nature].libelle : null, lien: ouvre ? "/presences/conges" : null },
  };
}

// ------------------------------------------------------------- missions

export interface MissionSource {
  id: string;
  reference: string;
  titre: string;
  lieu: string | null;
  statut: StatutMission;
  /** Compte du collaborateur exécutant. Un intervenant sans compte ne tient pas de planning. */
  userId: string;
  echeanceLe: Date | null;
  debuteLe: Date | null;
  clotureLe: Date | null;
}

/**
 * La période d'une mission. Une mission ne porte pas d'heure de départ
 * prévue, seulement une échéance : tant qu'elle n'a pas commencé, elle
 * occupe la journée de l'échéance jusqu'à l'échéance. Commencée, elle part
 * de la première étape faite et tient jusqu'à l'échéance — ou, l'échéance
 * dépassée, jusqu'au soir : la personne est encore dehors. Close, elle
 * reste dans l'historique, du départ à la clôture.
 *
 * Nulle quand rien ne la situe : annulée, ou planifiée sans échéance.
 */
export function periodeMission(m: MissionSource, lecteur: Lecteur, maintenant: Date, fuseau: string): Creneau | null {
  // Une échéance à minuit pile ferme la journée précédente.
  const jourEcheance = m.echeanceLe ? jourLocal(new Date(m.echeanceLe.getTime() - 1), fuseau) : null;
  let debut: Date | null = null;
  let fin: Date | null = null;
  switch (m.statut) {
    case "annulee":
      return null;
    case "planifiee":
      if (m.echeanceLe && jourEcheance) [debut, fin] = [m.debuteLe ?? minuit(jourEcheance, fuseau), m.echeanceLe];
      break;
    case "en_cours":
      debut = m.debuteLe ?? (jourEcheance ? minuit(jourEcheance, fuseau) : null);
      fin = m.echeanceLe && m.echeanceLe > maintenant ? m.echeanceLe : finDuJour(maintenant, fuseau);
      break;
    case "terminee":
    case "echouee":
      fin = m.clotureLe ?? m.echeanceLe;
      debut = m.debuteLe ?? (fin ? minuit(jourLocal(new Date(fin.getTime() - 1), fuseau), fuseau) : null);
      break;
  }
  if (!debut || !fin || fin <= debut) return null;
  const ouvre = lecteur.droits.has("missions.consulter");
  return {
    id: `mission:${m.id}`,
    userId: m.userId,
    statut: SOURCES.mission.statut,
    debut,
    fin,
    lieu: m.lieu,
    note: null,
    // Toute l'équipe lit l'objet de la sortie (demande du 29 décembre 2026) ; ouvrir la mission reste un droit.
    origine: { source: "mission", reference: m.reference, titre: m.titre, lien: ouvre ? `/missions/suivi?mission=${m.id}` : null },
  };
}

// ------------------------------------------------------------- réunions

export interface ReunionSource {
  id: string;
  numero: string;
  titre: string;
  statut: StatutReunion;
  debutPrevu: Date;
  dureeMinutes: number;
  ouverteLe: Date | null;
  termineeLe: Date | null;
  organisateurUserId: string;
  /** Le participant dont on lit le planning. */
  userId: string;
  /** Ce participant est entré dans la salle. */
  rejoint: boolean;
  /** Celui qui lit le planning est lui-même invité à cette réunion. */
  lecteurInvite: boolean;
}

/**
 * La période d'une réunion pour l'un de ses invités. Programmée, elle tient
 * son heure et sa durée prévues ; ouverte, elle part de l'ouverture et se
 * prolonge si elle déborde. Terminée, elle ne reste qu'au planning de ceux
 * qui sont venus : un invité absent n'était pas en réunion.
 */
export function periodeReunion(r: ReunionSource, lecteur: Lecteur, maintenant: Date): Creneau | null {
  const finPrevue = new Date(r.debutPrevu.getTime() + r.dureeMinutes * 60_000);
  let debut = r.debutPrevu;
  let fin = finPrevue;
  switch (r.statut) {
    case "annulee":
      return null;
    case "planifiee":
      break;
    case "en_cours":
      debut = r.ouverteLe ?? r.debutPrevu;
      if (fin <= maintenant) fin = new Date(maintenant.getTime() + PROLONGATION_REUNION_MS);
      break;
    case "terminee":
      if (!r.rejoint || !r.termineeLe) return null;
      debut = r.ouverteLe ?? r.debutPrevu;
      fin = r.termineeLe;
      break;
  }
  if (fin <= debut) return null;
  // Même règle que l'écran de la réunion : invité, organisateur, ou droit d'organiser.
  const ouvre = lecteur.droits.has("meeting.participer") && (r.lecteurInvite || r.organisateurUserId === lecteur.userId || lecteur.droits.has("meeting.organiser"));
  return {
    id: `reunion:${r.id}`,
    userId: r.userId,
    statut: SOURCES.reunion.statut,
    debut,
    fin,
    lieu: null,
    note: null,
    origine: { source: "reunion", reference: r.numero, titre: ouvre ? r.titre : null, lien: ouvre ? `/meeting/${r.id}` : null },
  };
}

// --------------------------------------------------------- permissions

export interface PermissionSource {
  id: string;
  numero: string;
  userId: string;
  genre: string;
  debut: string;
  fin: string;
  heureDebut: string | null;
  heureFin: string | null;
}

/** Une permission accordée : ses heures, ou ses journées. Le motif ne sort jamais d'ici. */
export function periodePermission(p: PermissionSource, lecteur: Lecteur, fuseau: string): Creneau {
  const heures = p.genre === "heures" && p.heureDebut && p.heureFin;
  const ouvre = lecteur.droits.has("conges.valider") || (lecteur.userId === p.userId && lecteur.droits.has("conges.demander"));
  return {
    id: `permission:${p.id}`,
    userId: p.userId,
    statut: SOURCES.permission.statut,
    debut: heures ? instantLocal(p.debut, p.heureDebut!, fuseau) : minuit(p.debut, fuseau),
    fin: heures ? instantLocal(p.debut, p.heureFin!, fuseau) : minuit(ajouterJours(p.fin, 1), fuseau),
    lieu: null,
    note: null,
    origine: { source: "permission", reference: p.numero, titre: null, lien: ouvre ? "/presences/permissions" : null },
  };
}

// --------------------------------------------------- ordres de mission

export interface OrdreMissionSource {
  id: string;
  numero: string | null;
  destination: string;
  userId: string;
  depart: string;
  retour: string;
}

/** Un ordre validé : la personne est en mission du départ au retour, à cet endroit. Jamais les montants. */
export function periodeOrdreMission(o: OrdreMissionSource, lecteur: Lecteur, fuseau: string): Creneau {
  const ouvre = lecteur.userId === o.userId || ["missions.ordre.reviser", "missions.ordre.valider", "missions.ordre.regler"].some((d) => lecteur.droits.has(d));
  return {
    id: `ordre-mission:${o.id}:${o.userId}`,
    userId: o.userId,
    statut: SOURCES.ordre_mission.statut,
    debut: minuit(o.depart, fuseau),
    fin: minuit(ajouterJours(o.retour, 1), fuseau),
    lieu: o.destination,
    note: null,
    origine: { source: "ordre_mission", reference: o.numero ?? "", titre: null, lien: ouvre ? `/ordres-mission/${o.id}` : null },
  };
}

// ------------------------------------------------------------- perdiem

export interface PerdiemSource {
  id: string;
  numero: string;
  userId: string;
  debut: string;
  jours: number;
}

/** Un perdiem attribué dit que la personne est en déplacement ces jours-là ; jamais son montant. */
export function periodePerdiem(p: PerdiemSource, lecteur: Lecteur, fuseau: string): Creneau {
  return {
    id: `perdiem:${p.id}`,
    userId: p.userId,
    statut: SOURCES.perdiem.statut,
    debut: minuit(p.debut, fuseau),
    fin: minuit(ajouterJours(p.debut, p.jours), fuseau),
    lieu: null,
    note: null,
    origine: { source: "perdiem", reference: p.numero, titre: null, lien: lecteur.droits.has("perdiem.consulter") ? "/perdiem" : null },
  };
}

// -------------------------------------------------------------- tâches

export interface TacheSource {
  id: string;
  numero: string;
  titre: string;
  statut: "a_faire" | "en_cours" | "terminee" | "annulee";
  userId: string;
  dateDebut: string | null;
  echeance: string | null;
  heureDebut: string | null;
  heureFin: string | null;
  demarreeLe: Date | null;
  termineeLe: Date | null;
}

const auPlusTot = (...jours: (string | null)[]): string | null => jours.filter((j): j is string => j !== null).sort()[0] ?? null;

/**
 * Les jours où quelqu'un est sur une tâche. Avec des heures prévues, elle
 * occupe ce créneau chacun de ses jours ouvrés ; sans heures, elle figure à
 * la journée sans rendre la personne indisponible. Pas finie à l'échéance,
 * elle reste au planning jusqu'à aujourd'hui. Sans aucune date, rien.
 */
export function periodesTache(t: TacheSource, lecteur: Lecteur, maintenant: Date, fuseau: string): Creneau[] {
  if (t.statut === "annulee") return [];
  const aujourdhui = jourLocal(maintenant, fuseau);
  const demarree = t.demarreeLe ? jourLocal(t.demarreeLe, fuseau) : null;
  const terminee = t.statut === "terminee" && t.termineeLe ? jourLocal(t.termineeLe, fuseau) : null;
  const base = {
    userId: t.userId,
    lieu: null,
    note: null,
    origine: { source: "tache" as const, reference: t.numero, titre: t.titre, lien: lecteur.userId === t.userId || lecteur.droits.has("taches.attribuer") ? "/taches" : null },
  };

  const prevuDebut = t.dateDebut ?? t.echeance;
  const prevuFin = t.echeance ?? t.dateDebut;
  const creneaux: Creneau[] = [];
  if (t.heureDebut && t.heureFin && prevuDebut && prevuFin) {
    const dernier = terminee && terminee < prevuFin ? terminee : prevuFin;
    for (let jour = prevuDebut, n = 0; jour <= dernier && n < 366; jour = ajouterJours(jour, 1), n++) {
      if (prevuDebut !== prevuFin && jourSemaine(jour) >= 6) continue;
      creneaux.push({ ...base, id: `tache:${t.id}:${jour}`, statut: SOURCES.tache.statut, debut: instantLocal(jour, t.heureDebut, fuseau), fin: instantLocal(jour, t.heureFin, fuseau) });
    }
  }

  const debut = auPlusTot(prevuDebut, demarree) ?? terminee;
  if (!debut) return creneaux;
  const ouverteJusqua = t.statut === "en_cours" || (prevuFin !== null && prevuFin < aujourdhui) ? aujourdhui : debut;
  const fin = terminee ?? [prevuFin ?? debut, ouverteJusqua].sort()[1];
  // Les heures disent déjà les jours prévus : seul le retard s'y ajoute, à la journée.
  const reste = creneaux.length > 0 ? (prevuFin! < fin ? ajouterJours(prevuFin!, 1) : null) : debut;
  if (reste && reste <= fin) {
    creneaux.push({ ...base, id: `tache:${t.id}`, statut: SOURCES.tache.statut, debut: minuit(reste, fuseau), fin: minuit(ajouterJours(fin, 1), fuseau), sansHeure: true });
  }
  return creneaux;
}

// ------------------------------------------------- visiteurs, prospection

/** Durée supposée d'un rendez-vous dont on ne connaît que l'heure. */
export const DUREE_RENDEZ_VOUS_MS = 60 * 60_000;

export interface VisiteSource {
  id: string;
  numero: string;
  nom: string;
  statut: string;
  /** Le collaborateur visité. */
  userId: string;
  attenduLe: Date | null;
  arriveeLe: Date | null;
  sortieLe: Date | null;
}

/** Le rendez-vous d'un collaborateur avec un visiteur. Le nom du visiteur reste à qui le reçoit et à l'accueil. */
export function periodeVisite(v: VisiteSource, lecteur: Lecteur, maintenant: Date): Creneau | null {
  if (v.statut === "annulee") return null;
  const debut = v.arriveeLe ?? v.attenduLe;
  if (!debut) return null;
  const prevue = new Date(debut.getTime() + DUREE_RENDEZ_VOUS_MS);
  // Une sortie oubliée ne garde pas la personne en rendez-vous jusqu'au lendemain.
  const fin = v.sortieLe ?? (v.statut === "presente" && prevue <= maintenant && maintenant.getTime() - debut.getTime() < 8 * 3_600_000 ? new Date(maintenant.getTime() + PROLONGATION_REUNION_MS) : prevue);
  if (fin <= debut) return null;
  const ouvre = lecteur.userId === v.userId || lecteur.droits.has("visiteurs.superviser");
  return {
    id: `visite:${v.id}`,
    userId: v.userId,
    statut: SOURCES.visite.statut,
    debut,
    fin,
    lieu: null,
    note: null,
    origine: { source: "visite", reference: v.numero, titre: ouvre ? v.nom : null, lien: ouvre ? `/visiteurs/${v.id}` : null },
  };
}

export interface ProspectionSource {
  id: string;
  userId: string;
  canal: string;
  objet: string;
  prospect: string;
  jour: string;
  heure: string | null;
}

const PROSPECTION_DEHORS: Record<string, string> = { visite: "Visite client", rendez_vous: "Rendez-vous client", demonstration: "Démonstration" };
const PROSPECTION_BUREAU: Record<string, string> = { appel: "Appel client", whatsapp: "Message client", email: "E-mail client" };

/** Une action de prospection datée. L'équipe sait que le commercial est chez un client, pas lequel. */
export function periodeProspection(a: ProspectionSource, lecteur: Lecteur, fuseau: string): Creneau {
  const ouvre = lecteur.userId === a.userId || lecteur.droits.has("commercial.prospection.superviser");
  const debut = a.heure ? instantLocal(a.jour, a.heure, fuseau) : minuit(a.jour, fuseau);
  const genre = PROSPECTION_DEHORS[a.canal] ?? PROSPECTION_BUREAU[a.canal] ?? "Action commerciale";
  return {
    id: `prospection:${a.id}`,
    userId: a.userId,
    statut: a.canal in PROSPECTION_DEHORS ? "en_deplacement" : "occupe",
    debut,
    fin: a.heure ? new Date(debut.getTime() + DUREE_RENDEZ_VOUS_MS) : minuit(ajouterJours(a.jour, 1), fuseau),
    lieu: null,
    note: null,
    sansHeure: !a.heure,
    origine: { source: "prospection", reference: "", titre: ouvre ? `${genre} : ${a.prospect}, ${a.objet}` : genre, lien: ouvre ? "/commercial/prospection" : null },
  };
}

// ------------------------------------------------------------ chantiers

export interface FicheChantierSource {
  id: string;
  userId: string;
  projetId: string;
  projet: string;
  modele: string;
  jour: string;
}

/** Une fiche de chantier remise : son rédacteur était sur ce chantier ce jour-là. */
export function periodeChantier(f: FicheChantierSource, lecteur: Lecteur, fuseau: string): Creneau {
  return {
    id: `chantier:${f.id}`,
    userId: f.userId,
    statut: SOURCES.chantier.statut,
    debut: minuit(f.jour, fuseau),
    fin: minuit(ajouterJours(f.jour, 1), fuseau),
    lieu: null,
    note: null,
    sansHeure: true,
    origine: {
      source: "chantier",
      reference: "",
      titre: `${f.modele === "suivi" ? "Suivi des travaux" : "Journal"}, ${f.projet}`,
      lien: lecteur.droits.has("projet.consulter") ? `/projets/${f.projetId}/${f.modele}?jour=${f.jour}` : null,
    },
  };
}

// -------------------------------------------------- agenda, départements

export interface EvenementSource {
  id: string;
  titre: string;
  genre: GenreEvenement;
  mode: ModeEvenement;
  debut: Date;
  fin: Date;
  lieu: string | null;
  confidentiel: boolean;
  urgent: boolean;
  participants: string[];
}

/** Qui lit l'objet d'un rendez-vous confidentiel : qui tient l'agenda, sa titulaire, et ceux qui y sont conviés. */
export function litEvenement(e: { confidentiel: boolean; participants: readonly string[] }, lecteur: Lecteur, titulaireUserId: string | null): boolean {
  return !e.confidentiel || lecteur.droits.has("planning.direction.gerer") || lecteur.userId === titulaireUserId || e.participants.includes(lecteur.userId);
}

const STATUT_DU_GENRE: Partial<Record<GenreEvenement, StatutPlanning>> = { visite: "en_deplacement", deplacement: "en_deplacement", dossiers: "occupe", appel: "occupe", autre: "occupe" };

/** Un rendez-vous de l'agenda de la Présidente, au planning de l'un de ceux qui y sont. */
export function periodeEvenement(e: EvenementSource, userId: string, lecteur: Lecteur, titulaireUserId: string | null, fuseau: string): Creneau {
  const lit = litEvenement(e, lecteur, titulaireUserId);
  return {
    id: `agenda:${e.id}`,
    userId,
    statut: lit ? (STATUT_DU_GENRE[e.genre] ?? "en_reunion") : "occupe",
    debut: e.debut,
    fin: e.fin,
    lieu: lit ? e.lieu : null,
    note: null,
    urgent: e.urgent,
    origine: { source: "agenda", reference: "", titre: lit ? e.titre : null, lien: `/planning/agenda?semaine=${jourLocal(e.debut, fuseau)}` },
  };
}

export interface PlanningDepartementSource {
  id: string;
  numero: string;
  lignes: LignePlanning[];
  projets: ReadonlyMap<string, string>;
}

/** Une journée de terrain sans heures précises : le temps d'une journée de travail. */
const JOURNEE_TERRAIN = { debut: 480, fin: 1020 } as const;

/** Les lignes d'un planning de département validé, une par personne désignée. */
export function periodesDepartement(p: PlanningDepartementSource, fuseau: string): Creneau[] {
  return p.lignes.flatMap((l, i) => {
    if (!l.userId) return [];
    const heures = l.debutMinutes !== null && l.finMinutes !== null ? { debut: l.debutMinutes, fin: l.finMinutes } : l.surTerrain ? JOURNEE_TERRAIN : null;
    const projet = p.projets.get(l.projetId);
    return [
      {
        id: `departement:${p.id}:${i}`,
        userId: l.userId,
        statut: l.surTerrain ? ("sur_terrain" as const) : SOURCES.departement.statut,
        debut: heures ? instantLocal(l.jour, minutesEnHeure(heures.debut), fuseau) : minuit(l.jour, fuseau),
        fin: heures && heures.fin < 1440 ? instantLocal(l.jour, minutesEnHeure(heures.fin), fuseau) : minuit(ajouterJours(l.jour, 1), fuseau),
        lieu: l.lieu,
        note: null,
        sansHeure: !heures,
        origine: { source: "departement" as const, reference: p.numero, titre: projet ? `${l.activite}, ${projet}` : l.activite, lien: `/planning/departements/${p.id}` },
      },
    ];
  });
}

// -------------------------------------------------------- semaines types

export interface SemaineTypeSource {
  id: string;
  userId: string;
  nom: string;
  debut: string;
  fin: string | null;
  lignes: readonly LigneProgramme[];
}

/**
 * La semaine type d'un collaborateur, du jour `du` au jour `au` compris, hors
 * jours fériés. Au bureau, la ligne informe sans rendre indisponible ; sur
 * le terrain ou en déplacement, la personne est dehors.
 */
export function periodesSemaineType(s: SemaineTypeSource, du: string, au: string, fuseau: string, feries: ReadonlySet<string> = new Set()): Creneau[] {
  const premier = du > s.debut ? du : s.debut;
  const dernier = s.fin !== null && s.fin < au ? s.fin : au;
  const creneaux: Creneau[] = [];
  for (let jour = premier, n = 0; jour <= dernier && n < 370; jour = ajouterJours(jour, 1), n++) {
    if (feries.has(jour)) continue;
    for (const l of s.lignes) {
      if (l.jour !== jourSemaine(jour)) continue;
      const dehors = GENRES_DEHORS.has(l.genre);
      creneaux.push({
        id: `semaine:${s.id}:${l.cle}:${jour}`,
        userId: s.userId,
        statut: dehors ? "sur_terrain" : l.genre === "reunion" ? "en_reunion" : SOURCES.semaine.statut,
        debut: instantLocal(jour, minutesEnHeure(l.debutMinutes), fuseau),
        fin: l.finMinutes >= 1440 ? minuit(ajouterJours(jour, 1), fuseau) : instantLocal(jour, minutesEnHeure(l.finMinutes), fuseau),
        lieu: l.lieu,
        note: l.livrable,
        habituel: !dehors,
        origine: { source: "semaine", reference: "", titre: l.titre, lien: null },
      });
    }
  }
  return creneaux;
}

const ABSENCES: ReadonlySet<StatutPlanning> = new Set(["en_conge", "absent", "arret_maladie", "conge_maternite"]);

/** Une absence efface la semaine type : personne ne tient sa tournée pendant son congé. */
export function sansSemaineTypeAbsente(creneaux: readonly Creneau[]): Creneau[] {
  const absences = creneaux.filter((c) => c.origine?.source !== "semaine" && ABSENCES.has(c.statut));
  return creneaux.filter((c) => c.origine?.source !== "semaine" || !absences.some((a) => a.userId === c.userId && chevauche(a, c)));
}

// --------------------------------------------------------------- fusion

/**
 * Créneaux saisis et périodes déduites, en une liste : celles qui touchent
 * la fenêtre, dans l'ordre du début, et à début égal dans l'ordre de
 * priorité de `etatActuel`. Rien n'est écarté pour un chevauchement : une
 * réunion pendant une mission est un fait, et la semaine montre les deux.
 */
export function fusionner(creneaux: readonly Creneau[], deduites: readonly (Creneau | null)[], fenetre?: { du: Date; au: Date }): Creneau[] {
  return [...creneaux, ...deduites.filter((c): c is Creneau => c !== null)]
    .filter((c) => !fenetre || chevauche(c, { debut: fenetre.du, fin: fenetre.au }))
    .sort((a, b) => a.debut.getTime() - b.debut.getTime() || comparerPriorite(a, b));
}

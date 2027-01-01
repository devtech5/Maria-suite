import type { CleIcone } from "@/lib/navigation";

/**
 * Présentation des notifications : à quel module chacune se rattache, sous
 * quel jour elle se range, et comment celles d'un même module s'empilent.
 *
 * Règles pures, sans base ni navigateur : la cloche et la page
 * « Notifications » les partagent.
 */

export interface Famille {
  libelle: string;
  icone: CleIcone;
}

const FAMILLES: Record<string, Famille> = {
  tache: { libelle: "Tâches", icone: "taches" },
  depense: { libelle: "Dépenses", icone: "projets" },
  bon: { libelle: "Bons de caisse", icone: "tresorerie" },
  commande: { libelle: "Commandes internes", icone: "tresorerie" },
  conge: { libelle: "Congés et permissions", icone: "presences" },
  planning: { libelle: "Planning et agenda", icone: "planning" },
  presence: { libelle: "Présences", icone: "presences" },
  paie: { libelle: "Paie", icone: "personnel" },
  anniversaire: { libelle: "Anniversaires", icone: "anniversaires" },
  pv: { libelle: "Procès-verbaux", icone: "documents" },
  reunion: { libelle: "Meeting", icone: "meeting" },
  message: { libelle: "Messagerie", icone: "messagerie" },
  campagne: { libelle: "Communication", icone: "communication" },
  courrier: { libelle: "Courrier", icone: "courrier" },
  transmission: { libelle: "Transmissions", icone: "transmissions" },
  besoin: { libelle: "Expression de besoins", icone: "achats" },
  support: { libelle: "Support", icone: "support" },
  audit: { libelle: "Audit interne", icone: "audit" },
  consultant: { libelle: "Consultants", icone: "prestataires" },
  magasin: { libelle: "Magasins de chantier", icone: "stock" },
  projet: { libelle: "Projets", icone: "projets" },
  reglement: { libelle: "Règlement intérieur", icone: "reglement" },
  visiteur: { libelle: "Visiteurs", icone: "visiteurs" },
  comptabilite: { libelle: "Comptabilité", icone: "comptabilite" },
  signature: { libelle: "Signatures", icone: "documents" },
  budget: { libelle: "Budgets", icone: "comptabilite" },
  ordre_mission: { libelle: "Ordres de mission", icone: "missions" },
  crm: { libelle: "Relation client", icone: "commercial" },
};

const AUTRE: Famille = { libelle: "Notifications", icone: "communication" };

/** Le module d'une notification, d'après sa catégorie. Une catégorie inconnue reste lisible. */
export function familleDe(categorie: string): Famille {
  return FAMILLES[categorie] ?? AUTRE;
}

export interface NotificationAffichee {
  id: string;
  categorie: string;
  titre: string;
  corps: string | null;
  lien: string | null;
  lue: boolean;
  /** Instant de création, ISO 8601. */
  le: string;
}

/** Les notifications d'un même module, un même jour : la plus récente en tête. */
export interface Pile<N extends NotificationAffichee = NotificationAffichee> {
  cle: string;
  categorie: string;
  famille: Famille;
  notifications: N[];
  nonLues: number;
}

export interface Jour<N extends NotificationAffichee = NotificationAffichee> {
  cle: string;
  libelle: string;
  piles: Pile<N>[];
}

/** Le jour civil d'un instant dans le fuseau donné, en `AAAA-MM-JJ`. */
export function jourCivil(instant: Date, fuseau: string): string {
  const parties = new Intl.DateTimeFormat("en-CA", { timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(instant);
  const v = (t: string) => parties.find((p) => p.type === t)?.value ?? "";
  return `${v("year")}-${v("month")}-${v("day")}`;
}

function jourPrecedent(jour: string): string {
  const [a, m, j] = jour.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1, j - 1));
  return d.toISOString().slice(0, 10);
}

/** « Aujourd'hui », « Hier », sinon la date en clair. */
export function libelleJour(jour: string, maintenant: Date, fuseau: string): string {
  const aujourdhui = jourCivil(maintenant, fuseau);
  if (jour === aujourdhui) return "Aujourd'hui";
  if (jour === jourPrecedent(aujourdhui)) return "Hier";
  const [a, m, j] = jour.split("-").map(Number);
  const date = new Date(Date.UTC(a, m - 1, j, 12));
  const memeAnnee = jour.slice(0, 4) === aujourdhui.slice(0, 4);
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(memeAnnee ? {} : { year: "numeric" }),
  }).format(date);
}

/**
 * Range les notifications par jour (le plus récent d'abord), puis, dans
 * chaque jour, empile celles d'un même module. Les piles se suivent dans
 * l'ordre de leur notification la plus récente.
 */
export function regrouper<N extends NotificationAffichee>(liste: readonly N[], maintenant: Date, fuseau: string): Jour<N>[] {
  const triees = [...liste].sort((a, b) => b.le.localeCompare(a.le));
  const jours: Jour<N>[] = [];
  const parJour = new Map<string, { jour: Jour<N>; piles: Map<string, Pile<N>> }>();
  for (const n of triees) {
    const cleJour = jourCivil(new Date(n.le), fuseau);
    let entree = parJour.get(cleJour);
    if (!entree) {
      entree = { jour: { cle: cleJour, libelle: libelleJour(cleJour, maintenant, fuseau), piles: [] }, piles: new Map() };
      parJour.set(cleJour, entree);
      jours.push(entree.jour);
    }
    let pile = entree.piles.get(n.categorie);
    if (!pile) {
      pile = { cle: `${cleJour}:${n.categorie}`, categorie: n.categorie, famille: familleDe(n.categorie), notifications: [], nonLues: 0 };
      entree.piles.set(n.categorie, pile);
      entree.jour.piles.push(pile);
    }
    pile.notifications.push(n);
    if (!n.lue) pile.nonLues += 1;
  }
  return jours;
}

/** « à l'instant », « il y a 5 min », « il y a 3 h », puis l'heure ou la date. */
export function heureRelative(instant: Date, maintenant: Date, fuseau: string): string {
  const secondes = Math.floor((maintenant.getTime() - instant.getTime()) / 1000);
  if (secondes < 60) return "à l'instant";
  const minutes = Math.floor(secondes / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  const heures = Math.floor(minutes / 60);
  if (heures < 6) return `il y a ${heures} h`;
  const heure = new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, hour: "2-digit", minute: "2-digit" }).format(instant);
  const jour = jourCivil(instant, fuseau);
  const aujourdhui = jourCivil(maintenant, fuseau);
  if (jour === aujourdhui) return heure;
  if (jour === jourPrecedent(aujourdhui)) return `hier, ${heure}`;
  return new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(instant);
}

/**
 * Les notifications à annoncer par un toast : non lues, jamais vues par cet
 * onglet. Au premier relevé (`connues` nul) rien ne s'annonce — ce qui
 * attendait déjà n'est pas « nouveau ».
 */
export function nouvellesAnnoncees<N extends NotificationAffichee>(liste: readonly N[], connues: ReadonlySet<string> | null): N[] {
  if (connues === null) return [];
  return liste.filter((n) => !n.lue && !connues.has(n.id));
}

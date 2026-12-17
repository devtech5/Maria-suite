/**
 * Rapport journalier des tâches : règles sans base, importables depuis le
 * navigateur.
 *
 * Chaque collaborateur qui a un compte dit, en fin de journée, ce qu'il a fait
 * sur ses tâches (avancement, temps passé, un mot), ce qui bloque et ce qu'il
 * prévoit demain. Son supérieur dans l'organigramme le valide ou le renvoie ;
 * qui suit les rapports (`taches.rapport.suivre`) voit tout, service par
 * service, et imprime le récap de la semaine et celui du semestre.
 *
 * Le temps se compte en MINUTES entières, l'avancement en % ENTIER. Un jour
 * est un jour ISO (`AAAA-MM-JJ`) du fuseau de l'entreprise, comparé en UTC.
 */

export type StatutRapport = "brouillon" | "soumis" | "valide" | "a_reprendre";
export type StatutLigne = "en_cours" | "terminee" | "bloquee";

export const LIBELLE_STATUT_RAPPORT: Record<StatutRapport, string> = {
  brouillon: "Brouillon",
  soumis: "Soumis",
  valide: "Validé",
  a_reprendre: "À reprendre",
};

export const LIBELLE_STATUT_LIGNE: Record<StatutLigne, string> = {
  en_cours: "En cours",
  terminee: "Terminée",
  bloquee: "Bloquée",
};

/** Une ligne du rapport : une tâche du module, ou une activité hors tâche (`tacheId` nul). */
export interface LigneRapport {
  tacheId: string | null;
  /** Numéro de la tâche au moment du rapport (TCH-2026-00042), nul hors tâche. */
  numero: string | null;
  libelle: string;
  statut: StatutLigne;
  /** Avancement de la tâche au soir, 0 à 100. Nul : non dit. */
  avancement: number | null;
  /** Temps passé dans la journée, en minutes entières. */
  minutes: number;
  commentaire: string;
}

export const LIGNES_MAX = 30;
export const MINUTES_JOUR_MAX = 24 * 60;
/** Un rapport se rédige pour aujourd'hui ou l'un des 7 jours passés, jamais à l'avance. */
export const JOURS_RATTRAPAGE = 7;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOUR_ISO = /^\d{4}-\d{2}-\d{2}$/;
const STATUTS_LIGNE = new Set<string>(["en_cours", "terminee", "bloquee"]);

export function estJour(v: unknown): v is string {
  return typeof v === "string" && JOUR_ISO.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
}

const entier = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isInteger(v)) return v;
  if (typeof v === "string" && /^\d{1,5}$/.test(v.trim())) return Number(v.trim());
  return null;
};

/**
 * Relit les lignes envoyées par l'écran (JSON) et refuse ce qui ne va pas, en
 * le disant. Une ligne sans libellé ni temps ni commentaire est ignorée : ce
 * sont les tâches proposées que le collaborateur n'a pas touchées.
 */
export function lireLignes(brut: unknown): { ok: true; lignes: LigneRapport[] } | { ok: false; message: string } {
  if (!Array.isArray(brut)) return { ok: false, message: "Lignes du rapport illisibles." };
  const lignes: LigneRapport[] = [];
  for (const l of brut as Record<string, unknown>[]) {
    if (!l || typeof l !== "object") return { ok: false, message: "Lignes du rapport illisibles." };
    const libelle = typeof l.libelle === "string" ? l.libelle.trim() : "";
    const commentaire = typeof l.commentaire === "string" ? l.commentaire.trim() : "";
    const minutes = entier(l.minutes ?? 0);
    const tacheId = typeof l.tacheId === "string" && UUID.test(l.tacheId) ? l.tacheId : null;
    if (minutes === null || minutes < 0 || minutes > MINUTES_JOUR_MAX) return { ok: false, message: `Temps passé invalide pour « ${libelle || "une ligne"} ».` };
    if (minutes === 0 && !commentaire && (tacheId || !libelle)) continue;
    if (libelle.length < 2) return { ok: false, message: "Chaque activité porte un libellé." };
    if (libelle.length > 200) return { ok: false, message: "Libellé trop long : 200 caractères au plus." };
    if (commentaire.length > 1000) return { ok: false, message: "Commentaire trop long : 1 000 caractères au plus." };
    const statut = typeof l.statut === "string" && STATUTS_LIGNE.has(l.statut) ? (l.statut as StatutLigne) : null;
    if (!statut) return { ok: false, message: `Statut manquant pour « ${libelle} ».` };
    let avancement: number | null = null;
    if (l.avancement !== null && l.avancement !== undefined && l.avancement !== "") {
      avancement = entier(l.avancement);
      if (avancement === null || avancement > 100) return { ok: false, message: `Avancement invalide pour « ${libelle} » : de 0 à 100 %.` };
    }
    if (statut === "terminee") avancement = 100;
    const numero = tacheId && typeof l.numero === "string" ? l.numero.slice(0, 40) : null;
    lignes.push({ tacheId, numero, libelle, statut, avancement, minutes, commentaire });
  }
  if (lignes.length > LIGNES_MAX) return { ok: false, message: `Trop de lignes : ${LIGNES_MAX} au plus.` };
  const ids = lignes.flatMap((l) => (l.tacheId ? [l.tacheId] : []));
  if (new Set(ids).size !== ids.length) return { ok: false, message: "Une même tâche figure deux fois." };
  if (totalMinutes(lignes) > MINUTES_JOUR_MAX) return { ok: false, message: "Plus de 24 heures déclarées sur la journée." };
  return { ok: true, lignes };
}

export function totalMinutes(lignes: readonly Pick<LigneRapport, "minutes">[]): number {
  return lignes.reduce((s, l) => s + l.minutes, 0);
}

/** 465 → « 7 h 45 », 60 → « 1 h », 30 → « 30 min ». */
export function formatDuree(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

/** Heures entières (les minutes sont arrondies à l'heure la plus proche) : « 1 412 h ». */
export function heuresArrondies(minutes: number): number {
  return Math.floor((minutes + 30) / 60);
}

const JOUR_MS = 24 * 3600 * 1000;
const t = (jour: string) => Date.parse(`${jour}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function ajouterJours(jour: string, n: number): string {
  return iso(t(jour) + n * JOUR_MS);
}

/** 0 dimanche … 6 samedi. */
export function jourSemaine(jour: string): number {
  return new Date(t(jour)).getUTCDay();
}

/** Du lundi au samedi : les jours où un rapport est attendu. */
export function estJourOuvre(jour: string): boolean {
  return jourSemaine(jour) !== 0;
}

/** Pourquoi on ne peut pas rédiger le rapport de `jour` aujourd'hui ; null si on peut. */
export function refusJour(jour: string, aujourdhui: string): string | null {
  if (!estJour(jour)) return "Jour invalide.";
  if (jour > aujourdhui) return "Un rapport ne se rédige pas à l'avance.";
  if (t(aujourdhui) - t(jour) > JOURS_RATTRAPAGE * JOUR_MS) return `Un rapport se rattrape dans les ${JOURS_RATTRAPAGE} jours, pas au-delà.`;
  return null;
}

/** L'auteur reprend son rapport tant qu'il n'est pas validé. */
export function modifiable(statut: StatutRapport): boolean {
  return statut !== "valide";
}

/** Soumis après le jour qu'il couvre, passé 10 h le lendemain : en retard. */
export function soumisEnRetard(jour: string, soumisLeJour: string, soumisLeHeure: number): boolean {
  const lendemain = ajouterJours(jour, 1);
  return soumisLeJour > lendemain || (soumisLeJour === lendemain && soumisLeHeure >= 10);
}

/**
 * Qui valide ou renvoie un rapport : son supérieur dans l'organigramme, ou
 * qui suit les rapports. Jamais son auteur, même s'il suit les rapports.
 */
export function peutExaminer(rapport: { userId: string; statut: StatutRapport }, acteur: { userId: string; suivre: boolean; subordonnes: ReadonlySet<string> }): boolean {
  if (rapport.userId === acteur.userId) return false;
  if (rapport.statut !== "soumis") return false;
  return acteur.suivre || acteur.subordonnes.has(rapport.userId);
}

export interface Periode {
  genre: "jour" | "semaine" | "semestre";
  du: string;
  au: string;
  libelle: string;
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export function jourLisible(jour: string): string {
  const [a, m, j] = jour.split("-").map(Number);
  const nom = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"][jourSemaine(jour)];
  return `${nom} ${j}${j === 1 ? "er" : ""} ${MOIS[m - 1]} ${a}`;
}

const court = (jour: string) => jour.split("-").reverse().join("/");

/** Numéro de semaine ISO 8601. */
export function semaineIso(jour: string): number {
  const d = new Date(t(jour));
  const jeudi = t(jour) + (3 - ((d.getUTCDay() + 6) % 7)) * JOUR_MS;
  const debutAnnee = Date.UTC(new Date(jeudi).getUTCFullYear(), 0, 1);
  return 1 + Math.floor((jeudi - debutAnnee) / (7 * JOUR_MS));
}

/** La semaine de travail qui contient `jour` : du lundi au samedi. Un dimanche tombe dans la semaine qui s'achève. */
export function semaineDe(jour: string): Periode {
  const decalage = (jourSemaine(jour) + 6) % 7;
  const du = ajouterJours(jour, -decalage);
  const au = ajouterJours(du, 5);
  return { genre: "semaine", du, au, libelle: `Semaine ${semaineIso(du)} · du ${court(du)} au ${court(au)}` };
}

/** Le semestre civil qui contient `jour` : janvier à juin, ou juillet à décembre. */
export function semestreDe(jour: string): Periode {
  const annee = jour.slice(0, 4);
  const premier = Number(jour.slice(5, 7)) <= 6;
  return premier
    ? { genre: "semestre", du: `${annee}-01-01`, au: `${annee}-06-30`, libelle: `1er semestre ${annee} · janvier à juin` }
    : { genre: "semestre", du: `${annee}-07-01`, au: `${annee}-12-31`, libelle: `2e semestre ${annee} · juillet à décembre` };
}

export function jourSeul(jour: string): Periode {
  return { genre: "jour", du: jour, au: jour, libelle: jourLisible(jour) };
}

/** Jours ouvrés (lundi à samedi) de la période, sans dépasser `jusqua` (aujourd'hui). */
export function joursOuvres(du: string, au: string, jusqua: string): number {
  const fin = au < jusqua ? au : jusqua;
  let n = 0;
  for (let j = du; j <= fin; j = ajouterJours(j, 1)) if (estJourOuvre(j)) n++;
  return n;
}

/** Les mois (`AAAA-MM`) de la période, dans l'ordre. */
export function moisDe(du: string, au: string): string[] {
  const mois: string[] = [];
  let [a, m] = du.slice(0, 7).split("-").map(Number);
  const fin = au.slice(0, 7);
  for (;;) {
    const cle = `${a}-${String(m).padStart(2, "0")}`;
    if (cle > fin) break;
    mois.push(cle);
    m++;
    if (m > 12) {
      m = 1;
      a++;
    }
  }
  return mois;
}

export function moisLisible(cle: string): string {
  const [a, m] = cle.split("-").map(Number);
  const nom = MOIS[m - 1];
  return `${nom.charAt(0).toUpperCase()}${nom.slice(1)} ${a}`;
}

// ------------------------------------------------------------------ récap

export interface RapportResume {
  id: string;
  userId: string;
  nom: string;
  service: string | null;
  jour: string;
  statut: StatutRapport;
  lignes: LigneRapport[];
}

export interface Attendu {
  userId: string;
  nom: string;
  service: string | null;
}

export interface LigneService {
  service: string;
  attendus: number;
  rendus: number;
  valides: number;
  terminees: number;
  bloquees: number;
  minutes: number;
}

export const SANS_SERVICE = "Sans service";

/**
 * Le récap par service d'une période : rapports attendus (collaborateurs ×
 * jours ouvrés écoulés), rendus (soumis ou validés), validés, lignes
 * terminées, lignes bloquées, temps déclaré. Un brouillon ne compte pas : il
 * n'est pas rendu. Les services sont triés par nom, « Sans service » en
 * dernier, et la ligne `total` les additionne.
 */
export function recapParService(rapports: readonly RapportResume[], attendus: readonly Attendu[], jours: number): { services: LigneService[]; total: LigneService } {
  const parService = new Map<string, LigneService>();
  const ligne = (service: string | null) => {
    const cle = service?.trim() || SANS_SERVICE;
    let l = parService.get(cle);
    if (!l) {
      l = { service: cle, attendus: 0, rendus: 0, valides: 0, terminees: 0, bloquees: 0, minutes: 0 };
      parService.set(cle, l);
    }
    return l;
  };
  for (const a of attendus) ligne(a.service).attendus += jours;
  for (const r of rapports) {
    if (r.statut === "brouillon") continue;
    const l = ligne(r.service);
    l.rendus++;
    if (r.statut === "valide") l.valides++;
    for (const x of r.lignes) {
      if (x.statut === "terminee") l.terminees++;
      if (x.statut === "bloquee") l.bloquees++;
      l.minutes += x.minutes;
    }
  }
  const services = [...parService.values()].sort((a, b) => (a.service === SANS_SERVICE ? 1 : b.service === SANS_SERVICE ? -1 : a.service.localeCompare(b.service, "fr")));
  const total = services.reduce<LigneService>(
    (s, l) => ({ service: "Total", attendus: s.attendus + l.attendus, rendus: s.rendus + l.rendus, valides: s.valides + l.valides, terminees: s.terminees + l.terminees, bloquees: s.bloquees + l.bloquees, minutes: s.minutes + l.minutes }),
    { service: "Total", attendus: 0, rendus: 0, valides: 0, terminees: 0, bloquees: 0, minutes: 0 },
  );
  return { services, total };
}

/** Pourcentage entier, arrondi au plus proche ; 0 sans dénominateur. */
export function pourcent(n: number, sur: number): number {
  return sur <= 0 ? 0 : Math.floor((n * 200 + sur) / (sur * 2));
}

/** Qui n'a rien rendu un jour donné, parmi les attendus. */
export function manquants(attendus: readonly Attendu[], rapports: readonly Pick<RapportResume, "userId" | "jour" | "statut">[], jour: string): Attendu[] {
  const rendus = new Set(rapports.filter((r) => r.jour === jour && r.statut !== "brouillon").map((r) => r.userId));
  return attendus.filter((a) => !rendus.has(a.userId));
}

export interface ActiviteNotee {
  jour: string;
  nom: string;
  service: string;
  numero: string | null;
  libelle: string;
  commentaire: string;
}

/**
 * Les lignes d'un statut donné sur la période, la plus récente d'abord. Une
 * tâche bloquée plusieurs jours ne figure qu'une fois, à son dernier jour.
 */
export function lignesDeStatut(rapports: readonly RapportResume[], statut: StatutLigne, limite = 40): ActiviteNotee[] {
  const vues = new Set<string>();
  const res: ActiviteNotee[] = [];
  const tries = [...rapports].filter((r) => r.statut !== "brouillon").sort((a, b) => (a.jour < b.jour ? 1 : a.jour > b.jour ? -1 : 0));
  for (const r of tries) {
    for (const l of r.lignes) {
      if (l.statut !== statut) continue;
      const cle = l.tacheId ?? `${r.userId}:${l.libelle.toLowerCase()}`;
      if (vues.has(cle)) continue;
      vues.add(cle);
      res.push({ jour: r.jour, nom: r.nom, service: r.service?.trim() || SANS_SERVICE, numero: l.numero, libelle: l.libelle, commentaire: l.commentaire });
    }
  }
  return res.slice(0, limite);
}

/** Récap mois par mois (semestre) : rendus, lignes terminées, temps. */
export function recapParMois(rapports: readonly RapportResume[], mois: readonly string[]): { mois: string; rendus: number; terminees: number; minutes: number }[] {
  return mois.map((m) => {
    const du = rapports.filter((r) => r.statut !== "brouillon" && r.jour.startsWith(m));
    return {
      mois: m,
      rendus: du.length,
      terminees: du.reduce((s, r) => s + r.lignes.filter((l) => l.statut === "terminee").length, 0),
      minutes: du.reduce((s, r) => s + totalMinutes(r.lignes), 0),
    };
  });
}

/** Faut-il rappeler aujourd'hui ? Du lundi au samedi, à partir de 17 h 30. */
export function heureDuRappel(jour: string, heure: number, minute: number): boolean {
  return estJourOuvre(jour) && (heure > 17 || (heure === 17 && minute >= 30));
}

/** Le récap de la semaine se prépare le vendredi à partir de 18 h (et reste valable le samedi). */
export function heureDuRecapSemaine(jour: string, heure: number): boolean {
  const js = jourSemaine(jour);
  return (js === 5 && heure >= 18) || js === 6;
}

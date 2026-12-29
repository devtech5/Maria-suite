/**
 * Rapports de visite : règles pures, sans base ni React. Lues par le
 * serveur, par l'écran de saisie et par l'écran hors ligne.
 *
 * Une visite porte sur UN site ou un terrain, souvent avant qu'un projet
 * existe. Elle n'est ni un relevé, ni le suivi des travaux, ni le journal.
 */

export const MODELES_VISITE = ["court", "complet"] as const;
export type ModeleVisite = (typeof MODELES_VISITE)[number];
export const LIBELLE_MODELE: Record<ModeleVisite, string> = { court: "Visite courte", complet: "Visite complète" };

export const STATUTS_VISITE = ["brouillon", "transmis", "a_corriger", "valide"] as const;
export type StatutVisite = (typeof STATUTS_VISITE)[number];
export const LIBELLE_STATUT_VISITE: Record<StatutVisite, string> = { brouillon: "Brouillon", transmis: "À relire", a_corriger: "À corriger", valide: "Validé" };

export const OBJETS_VISITE = { expertise: "Expertise avant reprise", terrain: "Terrain à étudier", suivi: "Suivi d'un site", autre: "Autre visite" } as const;
export type ObjetVisite = keyof typeof OBJETS_VISITE;

export const AVIS_VISITE = { favorable: "Favorable", sous_reserve: "Sous réserve", defavorable: "Défavorable" } as const;
export type AvisVisite = keyof typeof AVIS_VISITE;

export const ETATS_CONSTAT = { conforme: "Conforme", en_cours: "En cours", a_reprendre: "À reprendre", non_commence: "Non commencé" } as const;
export type EtatConstat = keyof typeof ETATS_CONSTAT;

export const PRIORITES = { urgent: "Urgent", normal: "Normal" } as const;
export type Priorite = keyof typeof PRIORITES;

/** Corps d'état, et les ouvrages qu'on y regarde le plus souvent. */
export const CORPS_ETAT: Record<string, readonly string[]> = {
  "Gros œuvre": ["Fouilles", "Béton de propreté", "Semelles", "Ferraillage", "Coffrage", "Poteaux", "Murs en élévation", "Chaînage", "Dalle", "Crépissage"],
  "Toiture et charpente": ["Charpente", "Couverture"],
  Plomberie: ["Tuyaux d'alimentation (PPR)", "Évacuations (PVC)", "Fosse septique et puits perdu"],
  Électricité: ["Gaines", "Boîtes et coffrets", "Câblage"],
  VRD: ["Voies", "Caniveaux", "Remblai et nivellement", "Éclairage public"],
  Terrain: ["Bornage", "Accès", "Relief et nature du sol", "Eau et électricité à proximité", "Occupation"],
};

/** Les pièces que le pôle BTP demande après une visite. */
export const PIECES_USUELLES = [
  "Plans architecturaux (2D et 3D)",
  "Plans détaillés (coupes, façades)",
  "Plans de plomberie et d'électricité",
  "Plans béton et note de calcul",
  "Déboursé sec",
  "Devis quantitatif et estimatif (DQE)",
  "Cahier des charges ou descriptif sommaire",
  "Planning d'exécution des travaux",
  "ACD ou titre foncier",
  "État foncier",
  "Extrait topographique",
  "Permis de construire",
  "Agrément du promoteur",
] as const;

/** Une mesure porte toujours son unité, choisie dans la liste. */
export const UNITES_MESURE = ["m", "cm", "mm", "m²", "m³", "%", "unité"] as const;
export type UniteMesure = (typeof UNITES_MESURE)[number];

export const PHOTOS_VISITE_MAX = 40;

export interface Presence {
  nom: string;
  fonction: string;
}
export interface Mesure {
  libelle: string;
  /** Telle que saisie : « 0,55 ». */
  valeur: string;
  unite: UniteMesure;
}
export interface Constat {
  id: string;
  /** Vide dans le modèle court. */
  corps: string;
  ouvrage: string;
  etat: EtatConstat | null;
  note: string;
  mesures: Mesure[];
}
export interface Lot {
  id: string;
  /** « Villas basses ». */
  type: string;
  total: number;
  stades: { libelle: string; nombre: number }[];
}
export interface Travail {
  id: string;
  /** Le constat « À reprendre » d'où il vient. */
  constatId: string | null;
  libelle: string;
  priorite: Priorite;
  par: string;
  echeance: string;
}
export interface PhotoVisite {
  id: string;
  /** Nul : vue d'ensemble du site. */
  constatId: string | null;
  legende: string;
}

export interface DonneesVisite {
  modele: ModeleVisite;
  site: string;
  lieu: string;
  objet: ObjetVisite;
  jour: string;
  maitreOuvrage: string;
  contact: string;
  projetId: string | null;
  repereId: string | null;
  /** En millionièmes de degré, comme les relevés. */
  position: { latitudeMicro: number; longitudeMicro: number; precisionM: number | null } | null;
  presents: Presence[];
  constats: Constat[];
  lots: Lot[];
  travaux: Travail[];
  /** Noms des pièces à demander ; leur réception se suit à part. */
  pieces: string[];
  photos: PhotoVisite[];
  avis: AvisVisite | null;
  conclusion: string;
  recommandations: boolean;
}

export function visiteVide(jour: string, modele: ModeleVisite = "court"): DonneesVisite {
  return {
    modele,
    site: "",
    lieu: "",
    objet: "expertise",
    jour,
    maitreOuvrage: "",
    contact: "",
    projetId: null,
    repereId: null,
    position: null,
    presents: [],
    constats: [],
    lots: [],
    travaux: [],
    pieces: [],
    photos: [],
    avis: null,
    conclusion: "",
    recommandations: false,
  };
}

// ----------------------------------------------------------------- lecture

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const estIdentifiant = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export function estJour(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

type Brut = Record<string, unknown>;
const texte = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const liste = (v: unknown, max: number): Brut[] => (Array.isArray(v) ? v.slice(0, max).filter((x): x is Brut => Boolean(x) && typeof x === "object") : []);
const parmi = <T extends string>(v: unknown, cles: readonly T[]): T | null => (typeof v === "string" && (cles as readonly string[]).includes(v) ? (v as T) : null);
const cles = <T extends object>(o: T) => Object.keys(o) as (keyof T & string)[];
const entier = (v: unknown, max: number): number => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
const borne = (v: unknown, max: number): number | null => (typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= max ? v : null);

/** Relit ce qu'envoie un appareil : on n'en croit rien, forme comprise. `null` si ce n'est pas un rapport. */
export function lireVisite(brut: unknown): DonneesVisite | null {
  if (!brut || typeof brut !== "object") return null;
  const b = brut as Brut;
  const modele = parmi(b.modele, MODELES_VISITE);
  if (!modele || !estJour(b.jour)) return null;

  const constats = liste(b.constats, 80).flatMap((c): Constat[] =>
    estIdentifiant(c.id)
      ? [
          {
            id: c.id,
            corps: texte(c.corps, 80),
            ouvrage: texte(c.ouvrage, 120),
            etat: parmi(c.etat, cles(ETATS_CONSTAT)),
            note: texte(c.note, 2000),
            mesures: liste(c.mesures, 10).map((m) => ({ libelle: texte(m.libelle, 60), valeur: texte(m.valeur, 20), unite: parmi(m.unite, UNITES_MESURE) ?? "m" })),
          },
        ]
      : [],
  );
  const connus = new Set(constats.map((c) => c.id));
  const constatDe = (v: unknown) => (estIdentifiant(v) && connus.has(v) ? v : null);

  const p = b.position as Brut | null | undefined;
  const lat = borne(p?.latitudeMicro, 90_000_000);
  const lon = borne(p?.longitudeMicro, 180_000_000);

  const photos = new Map<string, PhotoVisite>();
  for (const f of liste(b.photos, PHOTOS_VISITE_MAX)) if (estIdentifiant(f.id)) photos.set(f.id, { id: f.id, constatId: constatDe(f.constatId), legende: texte(f.legende, 200) });

  return {
    modele,
    site: texte(b.site, 160),
    lieu: texte(b.lieu, 200),
    objet: parmi(b.objet, cles(OBJETS_VISITE)) ?? "autre",
    jour: b.jour,
    maitreOuvrage: texte(b.maitreOuvrage, 160),
    contact: texte(b.contact, 160),
    projetId: estIdentifiant(b.projetId) ? b.projetId : null,
    repereId: estIdentifiant(b.repereId) ? b.repereId : null,
    position: lat !== null && lon !== null && !(lat === 0 && lon === 0) ? { latitudeMicro: lat, longitudeMicro: lon, precisionM: borne(p?.precisionM, 100_000) } : null,
    presents: liste(b.presents, 20).flatMap((x) => (texte(x.nom, 120) ? [{ nom: texte(x.nom, 120), fonction: texte(x.fonction, 120) }] : [])),
    constats,
    lots: liste(b.lots, 20).flatMap((l) =>
      estIdentifiant(l.id)
        ? [{ id: l.id, type: texte(l.type, 120), total: entier(l.total, 100_000), stades: liste(l.stades, 12).map((s) => ({ libelle: texte(s.libelle, 80), nombre: entier(s.nombre, 100_000) })) }]
        : [],
    ),
    travaux: liste(b.travaux, 60).flatMap((t) =>
      estIdentifiant(t.id)
        ? [{ id: t.id, constatId: constatDe(t.constatId), libelle: texte(t.libelle, 300), priorite: parmi(t.priorite, cles(PRIORITES)) ?? "normal", par: texte(t.par, 120), echeance: estJour(t.echeance) ? t.echeance : "" }]
        : [],
    ),
    pieces: Array.isArray(b.pieces) ? [...new Set(b.pieces.slice(0, 40).map((x) => texte(x, 160)).filter(Boolean))] : [],
    photos: [...photos.values()],
    avis: parmi(b.avis, cles(AVIS_VISITE)),
    conclusion: texte(b.conclusion, 4000),
    recommandations: b.recommandations === true,
  };
}

// ------------------------------------------------------------------ calculs

/**
 * Le numéro de chaque photo : vues d'ensemble d'abord, puis dans l'ordre des
 * constats. Un renvoi (« photo 3 ») se calcule, il ne se tape jamais.
 */
export function numerosPhotos(d: Pick<DonneesVisite, "photos" | "constats">): Map<string, number> {
  const rang = new Map(d.constats.map((c, i) => [c.id, i + 1]));
  const de = (f: PhotoVisite) => (f.constatId ? (rang.get(f.constatId) ?? 0) : 0);
  const ordre = d.photos.map((f, i) => ({ f, i })).sort((a, b) => de(a.f) - de(b.f) || a.i - b.i);
  return new Map(ordre.map(({ f }, i) => [f.id, i + 1]));
}

/** Les photos dans l'ordre de leur numéro. */
export function photosEnOrdre(d: Pick<DonneesVisite, "photos" | "constats">): (PhotoVisite & { numero: number })[] {
  const n = numerosPhotos(d);
  return d.photos.map((f) => ({ ...f, numero: n.get(f.id)! })).sort((a, b) => a.numero - b.numero);
}

/** « 1, 2 » : les photos d'un constat. */
export const photosDuConstat = (d: Pick<DonneesVisite, "photos" | "constats">, constatId: string): string =>
  photosEnOrdre(d)
    .filter((f) => f.constatId === constatId)
    .map((f) => f.numero)
    .join(", ");

/** Part d'un stade en pourcentage entier, ou `null` sans total. */
export const part = (nombre: number, total: number): number | null => (total > 0 ? Math.round((nombre * 100) / total) : null);

/** Ce qui manque (positif) ou dépasse (négatif) pour que les stades fassent le total. */
export const ecartLot = (l: Pick<Lot, "total" | "stades">): number => l.total - l.stades.reduce((s, x) => s + x.nombre, 0);

const nomConstat = (c: Constat) => c.ouvrage || c.note.split("\n")[0].slice(0, 120) || c.corps;

/**
 * Chaque constat « À reprendre » a sa ligne de travail à faire ; celle d'un
 * constat qui ne l'est plus disparaît. Les lignes ajoutées à la main restent,
 * comme ce qu'on a écrit sur les autres.
 */
export function completerTravaux(d: Pick<DonneesVisite, "constats" | "travaux">, nouvelId: () => string): Travail[] {
  const aReprendre = d.constats.filter((c) => c.etat === "a_reprendre");
  const vises = new Set(aReprendre.map((c) => c.id));
  const gardes = d.travaux.filter((t) => t.constatId === null || vises.has(t.constatId));
  const couverts = new Set(gardes.map((t) => t.constatId));
  const nouveaux = aReprendre.filter((c) => !couverts.has(c.id)).map((c): Travail => ({ id: nouvelId(), constatId: c.id, libelle: `Reprendre : ${nomConstat(c)}`, priorite: "normal", par: "", echeance: "" }));
  return [...gardes, ...nouveaux];
}

/** Une mesure se lit comme un nombre décimal : « 0,55 ». */
export const mesureLisible = (m: Mesure): boolean => /^\d{1,7}([.,]\d{1,3})?$/.test(m.valeur.replace(/\s/g, ""));

/** Ce qui manque pour transmettre, dans l'ordre des étapes. Vide : le rapport est prêt. */
export function manques(d: DonneesVisite, aujourdhui: string): string[] {
  const m: string[] = [];
  if (d.site.length < 3) m.push("Nommez le site visité.");
  if (d.jour > aujourdhui) m.push("La date de la visite est à venir.");
  if (d.presents.length === 0) m.push("Indiquez qui était présent.");
  if (!d.constats.some((c) => c.note || (c.ouvrage && c.etat))) m.push("Notez au moins un constat.");
  if (d.constats.some((c) => c.mesures.some((x) => !x.libelle || !mesureLisible(x)))) m.push("Une mesure est incomplète : il lui faut un nom et un nombre.");
  if (d.photos.length === 0) m.push("Ajoutez au moins une photo.");
  if (d.travaux.some((t) => !t.libelle)) m.push("Un travail à faire n'a pas de description.");
  if (!d.avis) m.push("Donnez votre avis.");
  if (d.conclusion.length < 10) m.push("Rédigez la conclusion.");
  return m;
}

// ------------------------------------------------------------------- droits

export interface ActeurVisite {
  userId: string;
  /** `projet.gerer`. */
  relecteur: boolean;
}

/** L'auteur tient son rapport tant qu'il n'est pas transmis ; le relecteur le corrige pendant la relecture. Validé, il ne bouge plus. */
export function peutModifierVisite(a: ActeurVisite, v: { statut: StatutVisite; redigeParUserId: string | null }): boolean {
  if (v.statut === "brouillon" || v.statut === "a_corriger") return v.redigeParUserId === a.userId;
  return v.statut === "transmis" && a.relecteur;
}

/** Un brouillon ne se lit que par son auteur. */
export const peutLireVisite = (a: ActeurVisite, v: { statut: StatutVisite; redigeParUserId: string | null }): boolean => v.statut !== "brouillon" || v.redigeParUserId === a.userId;

/** Un brouillon jamais transmis se supprime par son auteur ; un rapport numéroté reste. */
export const peutSupprimerVisite = (a: ActeurVisite, v: { statut: StatutVisite; redigeParUserId: string | null }): boolean => v.statut === "brouillon" && v.redigeParUserId === a.userId;

/** Suivi d'une pièce demandée. */
export interface PieceSuivie {
  nom: string;
  demandeeLe: string;
  recueLe: string | null;
}

/** La liste suivie après une correction : on garde ce qui est déjà reçu, on retire ce qui n'est plus demandé. */
export function suivrePieces(noms: readonly string[], suivies: readonly PieceSuivie[], jour: string): PieceSuivie[] {
  return noms.map((nom) => suivies.find((p) => p.nom === nom) ?? { nom, demandeeLe: jour, recueLe: null });
}

/** Le JPEG se reconnaît à ses trois premiers octets, pas à ce qu'annonce l'appareil. */
export const estJpeg = (o: Uint8Array): boolean => o.length > 3 && o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff;

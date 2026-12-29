import { CADRE_SIGNATURE, verifierTrace } from "@/modules/pv/regles";

import type { ModeSignature, StatutSignature } from "../schema";

/**
 * Règles pures de la signature : qui signe quand, ce que vaut une saisie, où
 * une zone tombe sur la page. Sans base, sans navigateur : l'éditeur, l'écran
 * de signature, le serveur et le PDF partagent les mêmes.
 */

// ------------------------------------------------------------------- zones

export const TYPES_ZONE = ["signature", "paraphe", "date", "nom", "mention"] as const;
export type TypeZone = (typeof TYPES_ZONE)[number];

/** Les positions sont en dix-millièmes de la page affichée. */
export const ECHELLE = 10_000;

export const ZONES: Record<TypeZone, { libelle: string; aide: string; largeur: number; hauteur: number }> = {
  signature: { libelle: "Signature", aide: "Dessinée au doigt ou tapée", largeur: 3000, hauteur: 800 },
  paraphe: { libelle: "Paraphe", aide: "Les initiales, en bas de page", largeur: 1000, hauteur: 450 },
  date: { libelle: "Date", aide: "Remplie toute seule à la signature", largeur: 1700, hauteur: 300 },
  nom: { libelle: "Nom et qualité", aide: "Rempli tout seul", largeur: 3000, hauteur: 300 },
  mention: { libelle: "Mention", aide: "« Lu et approuvé », écrite par le signataire", largeur: 3000, hauteur: 350 },
};

/** En deçà, une zone ne se touche plus du doigt et rien n'y tient. */
export const COTE_MIN = 150;

export interface Zone {
  id: string;
  signataireId: string;
  type: TypeZone;
  page: number;
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

const borner = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(v)));

/** Ramène une zone dans la page, en entiers : la déplacer hors du bord la cale au bord. */
export function calerZone<Z extends Pick<Zone, "x" | "y" | "largeur" | "hauteur">>(z: Z): Z {
  const largeur = borner(z.largeur, COTE_MIN, ECHELLE);
  const hauteur = borner(z.hauteur, COTE_MIN, ECHELLE);
  return { ...z, largeur, hauteur, x: borner(z.x, 0, ECHELLE - largeur), y: borner(z.y, 0, ECHELLE - hauteur) };
}

/** Un paraphe par signataire au bas de chaque page, côte à côte depuis la droite. */
export function paraphesPartout(signataires: readonly string[], pages: number, nouvelId: () => string): Zone[] {
  const { largeur, hauteur } = ZONES.paraphe;
  const parLigne = Math.floor((ECHELLE - 600) / (largeur + 100));
  return Array.from({ length: pages }, (_, i) => i + 1).flatMap((page) =>
    signataires.map((signataireId, rang) =>
      calerZone({
        id: nouvelId(),
        signataireId,
        type: "paraphe" as const,
        page,
        x: ECHELLE - 300 - largeur - (rang % parLigne) * (largeur + 100),
        y: ECHELLE - 250 - hauteur - Math.floor(rang / parLigne) * (hauteur + 50),
        largeur,
        hauteur,
      }),
    ),
  );
}

export interface CadrePage {
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
  /** Rotation d'affichage de la page, en degrés, sens horaire. */
  rotation: number;
}

export type Matrice = [number, number, number, number, number, number];

/**
 * Page telle qu'elle s'affiche : ses dimensions, et la matrice qui mène de ce
 * repère (origine en bas à gauche) à celui du PDF. Un document scanné de
 * travers porte une rotation : sans elle, la signature tomberait couchée,
 * dans un autre coin que celui choisi à l'écran.
 */
export function repereAffiche(c: CadrePage): { largeur: number; hauteur: number; matrice: Matrice } {
  const r = ((c.rotation % 360) + 360) % 360;
  if (r === 90) return { largeur: c.hauteur, hauteur: c.largeur, matrice: [0, 1, -1, 0, c.x + c.largeur, c.y] };
  if (r === 180) return { largeur: c.largeur, hauteur: c.hauteur, matrice: [-1, 0, 0, -1, c.x + c.largeur, c.y + c.hauteur] };
  if (r === 270) return { largeur: c.hauteur, hauteur: c.largeur, matrice: [0, -1, 1, 0, c.x, c.y + c.hauteur] };
  return { largeur: c.largeur, hauteur: c.hauteur, matrice: [1, 0, 0, 1, c.x, c.y] };
}

/** Rectangle d'une zone dans le repère affiché, origine en bas à gauche. */
export function rectangleZone(z: Pick<Zone, "x" | "y" | "largeur" | "hauteur">, page: { largeur: number; hauteur: number }) {
  return {
    x: (z.x / ECHELLE) * page.largeur,
    y: page.hauteur - ((z.y + z.hauteur) / ECHELLE) * page.hauteur,
    largeur: (z.largeur / ECHELLE) * page.largeur,
    hauteur: (z.hauteur / ECHELLE) * page.hauteur,
  };
}

/** Ce que le tracé occupe vraiment du cadre, pour qu'il remplisse sa zone sans se déformer. */
export function boiteTrace(trace: string): { x: number; y: number; largeur: number; hauteur: number } {
  const points = [...trace.matchAll(/(\d{1,4}) (\d{1,3})/g)].map((m) => [Number(m[1]), Number(m[2])]);
  if (points.length === 0) return { x: 0, y: 0, ...CADRE_SIGNATURE };
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, largeur: Math.max(1, Math.max(...xs) - x), hauteur: Math.max(1, Math.max(...ys) - y) };
}

// ------------------------------------------------------------- déroulement

export interface EtapeSignataire {
  id: string;
  ordre: number;
  inviteLe: Date | null;
  signeLe: Date | null;
  refuseLe: Date | null;
}

/** Statuts où l'on peut encore signer. */
export const enCours = (statut: StatutSignature) => statut === "envoyee" || statut === "partielle";

/** Le statut se DÉDUIT des signataires ; il ne se saisit pas. */
export function statutDeduit(signataires: readonly EtapeSignataire[]): "envoyee" | "partielle" | "signee" | "refusee" {
  if (signataires.some((s) => s.refuseLe)) return "refusee";
  const signes = signataires.filter((s) => s.signeLe).length;
  if (signes > 0 && signes === signataires.length) return "signee";
  return signes > 0 ? "partielle" : "envoyee";
}

/** Qui inviter maintenant : tous d'un coup, ou seulement celui dont c'est le tour. */
export function aInviter(mode: ModeSignature, signataires: readonly EtapeSignataire[]): string[] {
  if (signataires.some((s) => s.refuseLe)) return [];
  const restants = [...signataires].filter((s) => !s.signeLe).sort((a, b) => a.ordre - b.ordre);
  const vises = mode === "parallele" ? restants : restants.slice(0, 1);
  return vises.filter((s) => !s.inviteLe).map((s) => s.id);
}

export type EtatSignataire = "signe" | "refuse" | "consulte" | "invite" | "attente";

export function etatSignataire(s: EtapeSignataire & { consulteLe: Date | null }): EtatSignataire {
  if (s.signeLe) return "signe";
  if (s.refuseLe) return "refuse";
  if (s.consulteLe) return "consulte";
  return s.inviteLe ? "invite" : "attente";
}

export const LIBELLE_ETAT: Record<EtatSignataire, string> = {
  signe: "A signé",
  refuse: "A refusé",
  consulte: "A ouvert le document",
  invite: "Invité, pas encore ouvert",
  attente: "Attend son tour",
};

export const LIBELLE_STATUT: Record<StatutSignature, string> = {
  brouillon: "Brouillon",
  envoyee: "En attente",
  partielle: "Partiellement signée",
  signee: "Signée",
  expiree: "Expirée",
  annulee: "Annulée",
  refusee: "Refusée",
};

export const TON_STATUT: Record<StatutSignature, "neutre" | "marque" | "valide" | "alerte" | "danger"> = {
  brouillon: "neutre",
  envoyee: "marque",
  partielle: "alerte",
  signee: "valide",
  expiree: "danger",
  annulee: "neutre",
  refusee: "danger",
};

// -------------------------------------------------------------- préparation

export const SIGNATAIRES_MAX = 20;
export const ZONES_MAX = 2000;
export const PAGES_MAX = 300;

export interface SignatairePrepare {
  id: string;
  nom: string;
  fonction: string | null;
  userId: string | null;
  email: string | null;
  telephone: string | null;
}

/** Ce qui empêche l'envoi, ou `null`. */
export function refusEnvoi(signataires: readonly SignatairePrepare[], zones: readonly Zone[], echeance: Date, maintenant = new Date()): string | null {
  if (signataires.length === 0) return "Ajoutez au moins un signataire.";
  if (echeance <= maintenant) return "La date limite est déjà passée.";
  const comptes = signataires.flatMap((s) => (s.userId ? [s.userId] : []));
  if (new Set(comptes).size !== comptes.length) return "Le même collaborateur figure deux fois parmi les signataires.";
  for (const s of signataires) {
    if (s.nom.trim().length < 2) return "Chaque signataire a besoin d'un nom.";
    if (!zones.some((z) => z.signataireId === s.id && z.type === "signature")) return `Posez une zone de signature pour ${s.nom} sur le document.`;
  }
  return null;
}

// ----------------------------------------------------------------- signature

export const MODES_TRACE = ["dessinee", "tapee"] as const;
export type ModeTrace = (typeof MODES_TRACE)[number];

export interface SaisieSignature {
  mode: ModeTrace;
  signature: string;
  paraphe: string | null;
  /** Texte des zones « mention », par identifiant de zone. */
  mentions: Record<string, string>;
}

/** Nom ou initiales tapés : lettres et ponctuation des noms, rien d'autre. */
const TAPE = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u;

function verifierMarque(mode: ModeTrace, valeur: unknown, quoi: "signature" | "paraphe"): { ok: true; valeur: string } | { ok: false; message: string } {
  if (mode === "dessinee") return verifierTrace(valeur);
  const propre = typeof valeur === "string" ? valeur.trim().replace(/\s+/g, " ") : "";
  if (propre.length < (quoi === "signature" ? 2 : 1) || propre.length > 60 || !TAPE.test(propre)) {
    return { ok: false, message: quoi === "signature" ? "Tapez votre nom en toutes lettres." : "Tapez vos initiales." };
  }
  return { ok: true, valeur: propre };
}

/** Vérifie la saisie contre les zones du signataire ; ne garde que ce qu'elles demandent. */
export function verifierSaisie(saisie: SaisieSignature, zones: readonly Pick<Zone, "id" | "type">[]): { ok: true; valeur: SaisieSignature } | { ok: false; message: string } {
  if (!MODES_TRACE.includes(saisie.mode)) return { ok: false, message: "Signature invalide." };
  const signature = verifierMarque(saisie.mode, saisie.signature, "signature");
  if (!signature.ok) return signature;
  let paraphe: string | null = null;
  if (zones.some((z) => z.type === "paraphe")) {
    const p = verifierMarque(saisie.mode, saisie.paraphe, "paraphe");
    if (!p.ok) return { ok: false, message: `Paraphe : ${p.message.charAt(0).toLowerCase()}${p.message.slice(1)}` };
    paraphe = p.valeur;
  }
  const mentions: Record<string, string> = {};
  for (const z of zones) {
    if (z.type !== "mention") continue;
    const texte = String(saisie.mentions[z.id] ?? "").trim().replace(/\s+/g, " ");
    if (!texte) return { ok: false, message: "Écrivez la mention demandée." };
    if (texte.length > 120) return { ok: false, message: "La mention est trop longue (120 caractères au plus)." };
    mentions[z.id] = texte;
  }
  return { ok: true, valeur: { mode: saisie.mode, signature: signature.valeur, paraphe, mentions } };
}

/** « Awa Marie Koné » → « AMK ». */
export const initiales = (nom: string) =>
  nom
    .split(/[\s-]+/)
    .filter((m) => /^\p{L}/u.test(m))
    .map((m) => m[0].toUpperCase())
    .slice(0, 4)
    .join("");

export const CODE_ESSAIS_MAX = 5;

/** Un motif de refus se lit : ni vide, ni un roman. */
export function motifValide(motif: unknown): string | null {
  const propre = typeof motif === "string" ? motif.trim() : "";
  return propre.length >= 3 && propre.length <= 500 ? propre : null;
}

// -------------------------------------------------------------- piste d'audit

export const EVENEMENTS = {
  creation: "Demande préparée",
  envoi: "Demande envoyée",
  invitation: "Invitation à signer",
  relance: "Relance",
  consultation: "Document ouvert",
  code_errone: "Code de sécurité erroné",
  signature: "Document signé",
  refus: "Signature refusée",
  coordonnees: "Coordonnées corrigées",
  code: "Nouveau code de sécurité",
  prolongation: "Date limite reportée",
  expiration: "Demande expirée",
  annulation: "Demande annulée",
  achevement: "Tous ont signé",
} as const;
export type TypeEvenement = keyof typeof EVENEMENTS;

/** Navigateur et système, lisibles : « Chrome sur Android ». */
export function appareilLisible(ua: string | null | undefined): string {
  if (!ua) return "Appareil inconnu";
  const systeme = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : null;
  const navigateur = /Edg/.test(ua) ? "Edge" : /OPR|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : null;
  return [navigateur, systeme].filter(Boolean).join(" sur ") || "Appareil inconnu";
}

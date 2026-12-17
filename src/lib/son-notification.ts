/**
 * Son des notifications : un court signal joué quand une notification ou un
 * message arrive pendant que l'onglet est ouvert.
 *
 * Le son est synthétisé avec Web Audio : aucun fichier à servir, rien à
 * télécharger, et il suit le volume choisi.
 *
 * Les navigateurs refusent tout son tant que la personne n'a pas cliqué ou
 * tapé une touche sur la page : `debloquerSon()` s'abonne au premier geste
 * pour ouvrir le contexte audio. Avant ce geste, `jouerSon()` ne fait rien.
 */

export type ChoixSon = "cristal" | "carillon" | "goutte" | "discret";
export type GenreSon = "notification" | "message";

export interface PreferencesSon {
  actif: boolean;
  son: ChoixSon;
  /** De 0 à 1. */
  volume: number;
}

export const CHOIX_SONS: { cle: ChoixSon; libelle: string }[] = [
  { cle: "cristal", libelle: "Cristal" },
  { cle: "carillon", libelle: "Carillon" },
  { cle: "goutte", libelle: "Goutte" },
  { cle: "discret", libelle: "Discret" },
];

export const PREFERENCES_PAR_DEFAUT: PreferencesSon = { actif: true, son: "cristal", volume: 0.6 };

const CLE = "maria-son";

/** Deux sons à moins de 2 secondes d'écart n'en font qu'un (rafale de notifications). */
export const ECART_MIN_MS = 2_000;

/** Lit les préférences enregistrées ; une valeur absente ou abîmée retombe sur le défaut. */
export function lirePreferences(brut: string | null): PreferencesSon {
  if (!brut) return PREFERENCES_PAR_DEFAUT;
  try {
    const p = JSON.parse(brut) as Partial<PreferencesSon>;
    const son = CHOIX_SONS.some((c) => c.cle === p.son) ? (p.son as ChoixSon) : PREFERENCES_PAR_DEFAUT.son;
    const volume =
      typeof p.volume === "number" && Number.isFinite(p.volume) ? Math.min(1, Math.max(0, p.volume)) : PREFERENCES_PAR_DEFAUT.volume;
    return { actif: p.actif !== false, son, volume };
  } catch {
    return PREFERENCES_PAR_DEFAUT;
  }
}

export function preferencesSon(): PreferencesSon {
  try {
    return lirePreferences(localStorage.getItem(CLE));
  } catch {
    return PREFERENCES_PAR_DEFAUT;
  }
}

export function enregistrerPreferencesSon(p: PreferencesSon): void {
  try {
    localStorage.setItem(CLE, JSON.stringify(p));
    window.dispatchEvent(new Event("maria-son"));
  } catch {
    // Stockage refusé (navigation privée) : le choix vaut pour la session.
  }
}

/** Faut-il jouer maintenant, vu le dernier son joué ? Règle pure, testée. */
export function sonAutorise(maintenant: number, dernier: number | null, p: PreferencesSon): boolean {
  if (!p.actif || p.volume <= 0) return false;
  return dernier === null || maintenant - dernier >= ECART_MIN_MS;
}

/** Une note : fréquence en Hz, départ et durée en secondes. */
export interface Note {
  f: number;
  a: number;
  d: number;
  /** Fréquence d'arrivée pour un glissé. */
  vers?: number;
  type?: OscillatorType;
  /** Partiels ajoutés : rapport à la fondamentale et gain relatif. Ils donnent le timbre de verre. */
  partiels?: [number, number][];
}

/** Les notes de chaque son. Un message sonne plus bref qu'une notification. */
export function partition(son: ChoixSon, genre: GenreSon): Note[] {
  if (genre === "message") return [{ f: 880, a: 0, d: 0.12, vers: 1320 }];
  switch (son) {
    case "cristal":
      // Deux notes claires qui montent d'une quarte, avec un partiel aigu
      // inharmonique qui s'éteint vite : un tintement de verre, court et doux.
      return [
        { f: 1174.7, a: 0, d: 0.42, partiels: [[2.76, 0.18], [5.4, 0.05]] },
        { f: 1568, a: 0.11, d: 0.6, partiels: [[2.76, 0.15], [5.4, 0.04]] },
      ];
    case "goutte":
      return [{ f: 1400, a: 0, d: 0.18, vers: 600 }];
    case "discret":
      return [{ f: 1046.5, a: 0, d: 0.15 }];
    case "carillon":
    default:
      return [
        { f: 1318.5, a: 0, d: 0.35 },
        { f: 1760, a: 0.13, d: 0.5 },
      ];
  }
}

let contexte: AudioContext | null = null;
let dernierSon: number | null = null;

function contexteAudio(): AudioContext | null {
  if (contexte) return contexte;
  const Ctor =
    typeof window === "undefined"
      ? undefined
      : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!Ctor) return null;
  try {
    contexte = new Ctor();
  } catch {
    return null;
  }
  return contexte;
}

/** Ouvre le contexte audio au premier clic ou à la première touche. Renvoie de quoi se désabonner. */
export function debloquerSon(): () => void {
  const geste = () => {
    const ctx = contexteAudio();
    if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    retirer();
  };
  const retirer = () => {
    window.removeEventListener("pointerdown", geste, true);
    window.removeEventListener("keydown", geste, true);
  };
  window.addEventListener("pointerdown", geste, true);
  window.addEventListener("keydown", geste, true);
  return retirer;
}

/**
 * Joue le son choisi. `essai` (bouton « Écouter ») passe outre le réglage
 * coupé et l'écart minimal.
 */
export function jouerSon(genre: GenreSon = "notification", options: { essai?: boolean; preferences?: PreferencesSon } = {}): void {
  const p = options.preferences ?? preferencesSon();
  const maintenant = Date.now();
  if (!options.essai && !sonAutorise(maintenant, dernierSon, p)) return;
  const ctx = contexteAudio();
  if (!ctx || ctx.state !== "running") {
    // Pas encore de geste sur la page : on tente, le navigateur refusera en silence.
    if (ctx && options.essai) void ctx.resume().then(() => jouerSon(genre, options)).catch(() => undefined);
    return;
  }
  dernierSon = maintenant;
  const volume = Math.max(0.02, p.volume) * 0.25;
  const t0 = ctx.currentTime + 0.01;
  for (const n of partition(p.son, genre)) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = n.type ?? "sine";
    osc.frequency.setValueAtTime(n.f, t0 + n.a);
    if (n.vers) osc.frequency.exponentialRampToValueAtTime(n.vers, t0 + n.a + n.d);
    gain.gain.setValueAtTime(0.0001, t0 + n.a);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + n.a + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.a + n.d);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0 + n.a);
    osc.stop(t0 + n.a + n.d + 0.05);
    for (const [rapport, part] of n.partiels ?? []) {
      // Le partiel s'éteint trois fois plus vite que la note : l'attaque brille, la queue reste ronde.
      const o2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      const fin = t0 + n.a + n.d / 3;
      o2.frequency.setValueAtTime(n.f * rapport, t0 + n.a);
      g2.gain.setValueAtTime(0.0001, t0 + n.a);
      g2.gain.exponentialRampToValueAtTime(volume * part, t0 + n.a + 0.005);
      g2.gain.exponentialRampToValueAtTime(0.0001, fin);
      o2.connect(g2).connect(ctx.destination);
      o2.start(t0 + n.a);
      o2.stop(fin + 0.05);
    }
  }
}

/**
 * Quel son annonce ce relevé de la cloche ? Une notification d'un module
 * l'emporte sur un message ; rien de neuf, aucun son. Au premier relevé
 * (`messagesAvant` nul), les messages déjà non lus ne sonnent pas.
 */
export function sonDuReleve(
  categoriesNouvelles: readonly string[],
  messagesAvant: number | null,
  messagesApres: number | null,
): GenreSon | null {
  if (categoriesNouvelles.some((c) => c !== "message")) return "notification";
  if (categoriesNouvelles.length > 0) return "message";
  if (messagesAvant !== null && messagesApres !== null && messagesApres > messagesAvant) return "message";
  return null;
}

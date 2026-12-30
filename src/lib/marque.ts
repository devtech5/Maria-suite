import { reglages } from "./reglages";

/**
 * Images de marque de l'entreprise.
 *
 * MARIA GROUP garde ses fichiers (`public/marque/`). Toute autre entreprise a
 * le logo qu'elle a déposé dans « Entreprise » ; tant qu'elle n'en a pas, ses
 * initiales sur sa couleur : jamais le logo d'une autre.
 */
const FICHIERS_MARIA = {
  /** Papier à en-tête. */
  logo: "/marque/logo-maria-group.svg",
  /** Fond des feuilles imprimées. */
  filigrane: "/marque/filigrane-maria-group.svg",
  /** Emblème sur fond clair. */
  clair: "/marque/icone-couleur-detouree.png",
  /** Emblème sur fond sombre. */
  sombre: "/marque/icone-blanc-or-detouree.png",
  /** Grand logo du panneau de connexion. */
  panneau: "/marque/logo-blanc-or.png",
  /** Pastille des écrans d'accès, sur téléphone. */
  pastille: "/marque/icone-blanc-or.png",
} as const;

export type ImageMarque = keyof typeof FICHIERS_MARIA;

/** « SOCIÉTÉ KORHOGO BÂTIMENT » → « SK » ; « Nordika » → « NO ». */
export function initiales(nom: string): string {
  const mots = nom.split(/[\s'’.-]+/).filter((m) => /^[\p{L}\p{N}]/u.test(m));
  const lettres = mots.length > 1 ? [...mots[0]][0] + [...mots[1]][0] : [...(mots[0] ?? "?")].slice(0, 2).join("");
  return lettres.toUpperCase();
}

const echapper = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** Les initiales, en SVG dans l'adresse même : ni fichier, ni requête, net à toute taille. */
export function emblemeInitiales(nom: string, fond: string, filet: string, encre = "#fff"): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="240" height="240">` +
    `<rect x="4" y="4" width="112" height="112" rx="26" fill="${fond}" stroke="${filet}" stroke-width="5"/>` +
    `<text x="60" y="63" text-anchor="middle" dominant-baseline="central" font-family="system-ui,Arial,sans-serif" font-weight="700" font-size="52" fill="${encre}">${echapper(initiales(nom))}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function imageMarque(image: ImageMarque): string {
  const r = reglages();
  if (r.marque === "maria") return FICHIERS_MARIA[image];
  // En fond de page, un carré plein gênerait la lecture : les initiales seules.
  if (image === "filigrane" && !r.logo) return emblemeInitiales(r.nomCourt, "none", "none", r.couleur);
  return r.logo ?? emblemeInitiales(r.nomCourt, r.couleur, r.couleurSecondaire);
}

/** Contraste d'une couleur #RRGGBB avec le blanc (WCAG). */
export function contrasteAvecBlanc(hex: string): number {
  const canal = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 1.05 / (0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5) + 0.05);
}

/** Mélange vers le noir (`part` > 0) ou vers le blanc (`part` < 0). */
function nuance(hex: string, part: number): string {
  const vers = part > 0 ? 0 : 255;
  const p = Math.abs(part);
  return `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - p) + vers * p).toString(16).padStart(2, "0")).join("")}`;
}

/** La couleur de l'entreprise, assombrie juste assez pour porter du texte blanc. */
export function couleurPorteuse(hex: string): string {
  let c = hex;
  for (let i = 0; i < 12 && contrasteAvecBlanc(c) < 7; i++) c = nuance(c, 0.12);
  return c;
}

/**
 * Couleurs de l'interface tirées de celles de l'entreprise. Vide pour MARIA
 * GROUP, dont la charte est écrite dans `globals.css`. Le thème sombre garde
 * ses tons communs, réglés pour la lecture ; seule la barre latérale change.
 */
export function stylesMarque(): string {
  const r = reglages();
  if (r.marque === "maria" || ![r.couleur, r.couleurSecondaire].every((c) => /^#[0-9a-fA-F]{6}$/.test(c))) return "";
  const c = couleurPorteuse(r.couleur);
  const profond = nuance(c, 0.28);
  return (
    `:root{--color-nuit:${c};--color-nuit-profond:${profond};--barre-haut:${nuance(c, -0.1)};--color-or:${r.couleurSecondaire}}` +
    `:root:not([data-theme="dark"]){--color-marque-50:${nuance(c, -0.93)};--color-marque-400:${nuance(c, -0.4)};--color-marque-500:${nuance(c, -0.12)};--color-marque-600:${c};--color-marque-700:${profond}}` +
    `.nav-sombre{--fond:${profond};--surface:${c};--surface-creuse:${nuance(c, -0.12)};--filet:${nuance(c, -0.2)};--color-marque-50:${nuance(c, -0.1)}}`
  );
}

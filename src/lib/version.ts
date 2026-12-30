/**
 * La version de l'application, telle que ce code a été construit.
 *
 * Inscrite dans le code au build (`next.config.ts`) : lue dans le navigateur,
 * c'est la version de l'ONGLET ; lue au serveur, celle qui est EN SERVICE. Les
 * comparer dit si l'onglet est en retard. Vide en développement.
 */
export const VERSION_APPLICATION: string = process.env.NEXT_PUBLIC_VERSION_APPLICATION ?? "";

/**
 * Ce que fait l'application quand une version est mise en service.
 *
 *   · proposee    — un message et un bouton « Mettre à jour », puis la confirmation ;
 *   · automatique — rien avant ; à la connexion ou à l'écran suivant, « Mise à jour effectuée » ;
 *   · silencieuse — la même chose, sans aucun message.
 *
 * Dans les trois cas, changer d'écran suffit à charger la nouvelle version :
 * l'ancienne n'est plus au serveur, personne ne peut y rester.
 */
export const MODES_MISE_A_JOUR = {
  proposee: { libelle: "Proposée avec un bouton", precision: "Un message annonce la mise à jour. Chacun l'installe avec « Mettre à jour », ou la reçoit en changeant d'écran." },
  automatique: { libelle: "Automatique, avec un message", precision: "Elle s'installe seule. À la connexion suivante, un message dit qu'elle a été faite." },
  silencieuse: { libelle: "Automatique, sans message", precision: "Elle s'installe seule. Personne n'est prévenu." },
} as const;
export type ModeMiseAJour = keyof typeof MODES_MISE_A_JOUR;

export const modeValide = (v: unknown): v is ModeMiseAJour => typeof v === "string" && Object.hasOwn(MODES_MISE_A_JOUR, v);

/** L'heure de construction portée par une version AAAAMMJJHHMMSS (UTC) ; nulle pour un autre identifiant. */
export function dateDeVersion(version: string | null | undefined): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(version ?? "");
  if (!m) return null;
  const [, a, mo, j, h, mi, s] = m.map(Number);
  const d = new Date(Date.UTC(a, mo - 1, j, h, mi, s));
  return d.getUTCMonth() === mo - 1 && d.getUTCDate() === j ? d : null;
}

/** Vrai si `autre` a été construite après `mienne`. Deux identifiants sans date ne se comparent pas. */
export function versionPlusRecente(autre: string | null | undefined, mienne: string): boolean {
  const [a, m] = [dateDeVersion(autre), dateDeVersion(mienne)];
  return a !== null && m !== null && a.getTime() > m.getTime();
}

/** L'onglet est-il en retard sur le serveur ? Sans version d'un côté (développement), on ne dit rien. */
export const ongletEnRetard = (onglet: string, serveur: unknown): boolean => typeof serveur === "string" && serveur !== "" && onglet !== "" && serveur !== onglet;

/** Faut-il annoncer « mise à jour effectuée » à ce compte ? Jamais à sa toute première connexion. */
export const annoncerMiseAJour = (mode: ModeMiseAJour, vue: string | null, enService: string): boolean => mode !== "silencieuse" && vue !== null && enService !== "" && vue !== enService;

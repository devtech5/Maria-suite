/**
 * Plafonds des fichiers soumis, pour toute l'application.
 *
 * 15 Mo PAR FICHIER, partout où l'on joint une pièce : une photo de chantier,
 * un plan PDF, un contrat scanné. Le plafond vaut pour chaque fichier, pas
 * pour la somme : six fichiers de 8 Mo passent ensemble.
 *
 * Plusieurs fichiers partent pourtant dans une seule requête, que Next garde
 * en mémoire en entier : d'où un plafond d'envoi, bien au-dessus du fichier.
 * `next.config.ts` (actions serveur et proxy) et le `Caddyfile` règlent le
 * plafond des requêtes juste au-dessus, enveloppe multipart comprise ;
 * `tests/taille-fichiers.test.ts` vérifie qu'ils suivent.
 *
 * Sans dépendance : importable depuis le navigateur, qui refuse avant
 * l'envoi au lieu de laisser partir 50 Mo pour rien.
 */

const MO = 1024 * 1024;

export const TAILLE_MAX_FICHIER = 15 * MO;
export const TAILLE_MAX_ENVOI = 100 * MO;

/**
 * Le dépôt dans un dossier partagé des archives (« Dossiers ») : 50 Mo par
 * fichier, à la demande du propriétaire — on y range des plans, des dossiers
 * scannés entiers et les vidéos de la communication. Deux tiennent dans un
 * envoi (`TAILLE_MAX_ENVOI`).
 */
export const TAILLE_MAX_FICHIER_DOSSIER = 50 * MO;

/**
 * Ce qu'accepte l'envoi préalable (`/api/televersements`) : le plus grand des
 * plafonds. L'action qui reprend le fichier applique ensuite le sien.
 */
export const TAILLE_MAX_TELEVERSEMENT = Math.max(TAILLE_MAX_FICHIER, TAILLE_MAX_FICHIER_DOSSIER);

/**
 * Un e-mail envoyé depuis la boîte connectée : 15 Mo EN TOUT, pièces
 * comprises. Encodées en base64, elles grossissent d'un tiers, et la plupart
 * des serveurs de messagerie refusent un message de plus de 25 Mo.
 */
export const TAILLE_MAX_PIECES_COURRIEL = TAILLE_MAX_FICHIER;

/** « 15 Mo », « 50 Mo » : un plafond entier, pour les libellés. */
export function libellePlafond(octets: number): string {
  return `${Math.floor(octets / MO)} Mo`;
}

export const LIBELLE_TAILLE_MAX_FICHIER = libellePlafond(TAILLE_MAX_FICHIER);
export const LIBELLE_TAILLE_MAX_ENVOI = `${TAILLE_MAX_ENVOI / MO} Mo`;

/** « 16,2 Mo » : une décimale, arrondie au-dessus pour ne jamais afficher 15 Mo d'un fichier refusé. */
export function enMo(octets: number): string {
  const dixiemes = Math.ceil((octets * 10) / MO);
  return `${Math.floor(dixiemes / 10)}${dixiemes % 10 ? `,${dixiemes % 10}` : ""} Mo`;
}

/** Motif du refus d'un fichier trop lourd, ou `null` s'il passe. */
export function refusTailleFichier(nom: string, taille: number, max: number = TAILLE_MAX_FICHIER): string | null {
  if (taille <= max) return null;
  return `« ${nom} » pèse ${enMo(taille)} : ${libellePlafond(max)} au plus par fichier.`;
}

/**
 * Contrôle d'un envoi de plusieurs fichiers : chacun sous le plafond du
 * fichier, l'ensemble sous celui de l'envoi. Rend le premier motif de refus.
 */
export function refusTailleEnvoi(fichiers: readonly { nom: string; taille: number }[], max: number = TAILLE_MAX_FICHIER): string | null {
  for (const f of fichiers) {
    const refus = refusTailleFichier(f.nom, f.taille, max);
    if (refus) return refus;
  }
  const total = fichiers.reduce((s, f) => s + f.taille, 0);
  if (total > TAILLE_MAX_ENVOI) {
    return `Envoi trop lourd : ${enMo(total)} pour ${LIBELLE_TAILLE_MAX_ENVOI} au plus. Envoyez en plusieurs fois.`;
  }
  return null;
}

/** Même contrôle, sur les `File` d'un formulaire. */
export function refusTailleFichiers(fichiers: readonly { name: string; size: number }[], max: number = TAILLE_MAX_FICHIER): string | null {
  return refusTailleEnvoi(
    fichiers.map((f) => ({ nom: f.name, taille: f.size })),
    max,
  );
}

/**
 * En-tête posé par `proxy.ts` sur chaque requête : le chemin demandé.
 *
 * Une page ou une action serveur ne connaît pas son adresse ; `exigerEntreprise`
 * la lit ici pour fermer les écrans masqués au compte (`cheminMasque`). Le proxy
 * l'écrase à chaque requête : un navigateur qui l'enverrait lui-même ne décide
 * de rien.
 */
export const EN_TETE_CHEMIN = "x-maria-chemin";

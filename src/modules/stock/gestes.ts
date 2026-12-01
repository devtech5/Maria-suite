/**
 * Ce qu'on peut faire d'un mouvement de stock. Seule une saisie manuelle
 * (sans pièce source) se corrige ici, par qui administre les mouvements : un
 * mouvement né d'une réception ou d'une facture se corrige par sa pièce, et
 * un contre-mouvement d'annulation ne se corrige pas.
 */
export function gestesMouvement(
  m: { origineType: string | null; annule: boolean },
  droits: { administrer: boolean },
): { modifier: boolean; annuler: boolean; supprimer: boolean } {
  if (!droits.administrer || m.origineType) return { modifier: false, annuler: false, supprimer: false };
  return { modifier: !m.annule, annuler: !m.annule, supprimer: true };
}

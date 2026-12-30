import Image from "next/image";
import { imageMarque } from "@/lib/marque";
import { nomApplication, reglages } from "@/lib/reglages";

/** Le texte de la signature : un seul endroit, pour qu'elle soit la même partout. */
export const texteSignature = () => [nomApplication(), reglages().mention].filter(Boolean).join(" — ");

/**
 * Signature de la plateforme : le nom de l'application, puis la mention
 * réglée dans Entreprise › Application.
 * Volontairement effacée : l'écran appartient à l'entreprise, dont le nom est
 * en tête ; la plateforme signe en pied, comme un imprimeur au bas d'une page.
 *
 * Elle se pose au pied des ÉCRANS de la plateforme — jamais sur un document
 * qui sort de l'entreprise : courrier papier à en-tête, facture, bulletin,
 * bordereau, badge. Ceux-là portent l'identité de l'entreprise, et d'elle
 * seule. D'où `print:hidden` : même un écran imprimé ne la reprend pas.
 * Un test garde les documents imprimés exempts de toute signature.
 */
export function SignatureMaria({
  className = "",
  surSombre = false,
  bandeau = false,
}: {
  className?: string;
  surSombre?: boolean;
  /** Dans le bandeau bleu nuit du pied des écrans de gestion : en blanc et en gras. */
  bandeau?: boolean;
}) {
  const teinte = bandeau ? "font-bold text-white" : surSombre ? "text-white/50" : "text-[var(--encre-faible)] opacity-70";
  return (
    <p className={`select-none text-center text-[11px] tracking-wide print:hidden ${teinte} ${className}`}>
      {texteSignature()}
    </p>
  );
}

/**
 * Emblème de MARIA GROUP, détouré, accordé au thème : bleu nuit et or sur
 * fond clair, blanc et or sur fond sombre.
 */
export function EmblemeMaria({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-block ${className}`}>
      <Image src={imageMarque("clair")} alt={reglages().nomCourt} width={230} height={237} unoptimized className="seulement-clair size-full object-contain" />
      <Image src={imageMarque("sombre")} alt={reglages().nomCourt} width={230} height={237} unoptimized className="seulement-sombre size-full object-contain" />
    </span>
  );
}

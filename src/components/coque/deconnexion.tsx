"use client";

import type { ReactNode } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { seDeconnecter } from "@/lib/auth/actions";
import { compteursFile, effacerTout } from "@/lib/hors-ligne/base-locale";

/**
 * « Se déconnecter » : efface d'abord TOUT ce que le compte a laissé sur
 * l'appareil pour le hors ligne (données et saisies, décision de la
 * direction), puis ferme la session. Des saisies pas encore envoyées seraient
 * perdues : on le dit avant.
 */
export function FormulaireDeconnexion({
  className,
  boutonClassName,
  avant,
  children = "Se déconnecter",
}: {
  className?: string;
  boutonClassName?: string;
  avant?: () => void;
  children?: ReactNode;
}) {
  async function deconnecter() {
    const { aEnvoyer, aRevoir } = await compteursFile().catch(() => ({ aEnvoyer: 0, aRevoir: 0 }));
    const restantes = aEnvoyer + aRevoir;
    if (restantes > 0) {
      const ok = await confirmer(
        `Se déconnecter et perdre ${restantes > 1 ? `${restantes} saisies faites hors ligne` : "1 saisie faite hors ligne"} ? Elles ne sont pas encore enregistrées au serveur. Synchronisez d'abord si vous avez du réseau.`,
        { action: "Se déconnecter", danger: true },
      );
      if (!ok) return;
    }
    avant?.();
    await effacerTout().catch(() => {});
    await seDeconnecter();
  }

  return (
    <form action={deconnecter} className={className}>
      <button type="submit" className={boutonClassName}>
        {children}
      </button>
    </form>
  );
}

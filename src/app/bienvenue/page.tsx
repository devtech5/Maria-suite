import type { Metadata } from "next";
import Image from "next/image";

import { SynchroTheme } from "@/components/coque/bascule-theme";
import { imageMarque } from "@/lib/marque";
import { SignatureMaria } from "@/components/coque/signature";
import { exigerEntreprise } from "@/lib/auth/dal";
import { connexionPrecedente } from "@/lib/auth/session";
import { momentConnexion, motDeBienvenue } from "@/lib/bienvenue";
import { droitsActifs } from "@/lib/droits/garde";
import { categorieDuRole } from "@/lib/droits/rubriques";
import { moduleOuvert } from "@/lib/modules/garde";
import { ACCUEIL, destinationApresConnexion, TABLEAU_DE_BORD } from "@/lib/navigation";
import { composer, tableauVide } from "@/modules/tableaux/composition";

import { Passage } from "./passage";
import { reglages } from "@/lib/reglages";

export const metadata: Metadata = { title: "Bienvenue" };

/**
 * Mot d'accueil, entre la connexion et l'écran de travail.
 *
 * `exigerEntreprise` passe d'abord : mot de passe provisoire et règlement à
 * accepter se règlent avant, puis ramènent ici. Ensuite la page demandée
 * avant la connexion, sinon le tableau de bord ; un compte dont le tableau de
 * bord n'aurait rien à montrer va sur l'accueil.
 */
export default async function PageBienvenue({ searchParams }: PageProps<"/bienvenue">) {
  const session = await exigerEntreprise();
  const [droits, precedente, { suite }] = await Promise.all([
    droitsActifs(),
    connexionPrecedente(session.userId, session.sessionId),
    searchParams,
  ]);

  let destination = destinationApresConnexion(suite);
  if (destination === TABLEAU_DE_BORD) {
    const tableau = composer(categorieDuRole(session.roleCle), { droits, moduleOuvert, masquees: session.entreesMasquees });
    if (tableauVide(tableau)) destination = ACCUEIL;
  }

  const maintenant = new Date();
  const { titre, message } = motDeBienvenue(session.nom, momentConnexion(precedente, maintenant), maintenant);

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-nuit px-6 py-10 text-center text-white">
      <span aria-hidden className="pointer-events-none absolute -right-40 -top-40 size-[30rem] rounded-full border border-or/25" />
      <span aria-hidden className="pointer-events-none absolute -bottom-48 -left-48 size-[34rem] rounded-full border-2 border-or/20" />
      <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-nuit-profond to-transparent" />

      <div className="bienvenue-entree relative flex w-full max-w-2xl flex-1 flex-col items-center justify-center">
        <Image src={imageMarque("sombre")} alt={reglages().nomCourt} width={230} height={237} loading="eager" unoptimized className="size-20 object-contain sm:size-24" />
        <h1 className="mt-8 text-balance break-words text-3xl font-bold tracking-tight sm:text-5xl">{titre}</h1>
        <p className="mt-4 text-balance text-base text-white/85 sm:text-lg">{message}</p>
        <Passage destination={destination} />
      </div>

      <SignatureMaria surSombre className="relative" />
      <SynchroTheme theme={session.theme} />
    </main>
  );
}
